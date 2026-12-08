import assert from "node:assert/strict";
import test from "node:test";
import { fits, measure } from "../src/gsm.js";
import {
  HELP,
  formatForward,
  formatList,
  parseCommand,
  pieceText,
  renderBody,
} from "../src/protocol.js";
import { createReassembly } from "../src/reassembly.js";

test("parse commands a short keypad message can send", () => {
  assert.deepEqual(parseCommand("list"), { type: "list" });
  assert.deepEqual(parseCommand("L"), { type: "list" });
  assert.deepEqual(parseCommand("help"), { type: "help" });
  assert.equal(parseCommand("r 12 hello there").type, "reply");
  assert.equal(parseCommand("r 12 hello there").id, "12");
  assert.equal(parseCommand("r 12 hello there").text, "hello there");
  assert.deepEqual(parseCommand("r hello"), { type: "reply-last", text: "hello" });
  assert.deepEqual(parseCommand("7 ping"), { type: "reply", id: "7", text: "ping" });
  assert.deepEqual(parseCommand("n +15557654321 hi"), {
    type: "new",
    number: "15557654321",
    text: "hi",
  });
  assert.equal(parseCommand("wat").type, "unknown");
  assert.ok(fits(HELP));
  assert.equal(measure(HELP).enc, "gsm7");
});

test("format shows who sent it and whether it is a group", () => {
  const dm = formatForward({ kind: "dm", shortId: "3", name: "Ana", body: "hola" });
  const group = formatForward({
    kind: "group",
    shortId: "4",
    name: "Family",
    sender: "Luis",
    body: "hey",
  });
  assert.deepEqual(dm, ["W3 Ana: hola"]);
  assert.deepEqual(group, ["G4 Family/Luis: hey"]);
  assert.equal(measure(dm[0]).enc, "gsm7");
  assert.equal(measure(group[0]).enc, "gsm7");
});

test("list stays inside one segment", () => {
  const lines = formatList([
    { shortId: "1", kind: "dm", name: "Ana" },
    { shortId: "2", kind: "group", name: "Family" },
  ]);
  assert.deepEqual(lines, ["1 W Ana\n2 G Family"]);
  assert.ok(lines.every((line) => fits(line)));
});

test("media is a short placeholder", () => {
  assert.equal(renderBody({ type: "image", hasMedia: true, body: "" }), "[image]");
  assert.equal(renderBody({ type: "video", hasMedia: true, body: "clip" }), "[video] clip");
  assert.equal(renderBody({ type: "chat", body: "hi" }), "hi");
});

test("over-length GSM-7 text splits with a continuation marker", () => {
  const body = "a".repeat(200);
  const parts = formatForward({ kind: "dm", shortId: "1", name: "Ana", body });
  assert.ok(parts.length >= 2);
  assert.match(parts[0], /^W1 Ana 1\/\d+: /);
  assert.match(parts[1], /^W1 Ana 2\/\d+: /);
  for (const part of parts) {
    assert.ok(fits(part), part);
    assert.equal(measure(part).enc, "gsm7");
  }
  assert.equal(parts.map(pieceText).join(""), body);
});

test("text past the part cap is truncated with >>", () => {
  const body = "b".repeat(900);
  const parts = formatForward({ kind: "group", shortId: "8", name: "Family", sender: "Luis", body });
  assert.equal(parts.length, 5);
  assert.ok(parts.every((part) => fits(part)));
  assert.match(parts[4], />>$/);
  const joined = parts.map(pieceText).join("");
  assert.ok(joined.endsWith(">>"));
  assert.ok(joined.length < body.length);
});

test("emoji uses the 70-character UCS-2 segment", () => {
  const body = "😀".repeat(40);
  const parts = formatForward({ kind: "dm", shortId: "1", name: "Ana", body });
  assert.ok(parts.length >= 2);
  for (const part of parts) {
    assert.ok(fits(part));
    assert.equal(measure(part).enc, "ucs2");
  }
  assert.equal(parts.map(pieceText).join(""), body);
});

test("numbered inbound parts reassemble, and a missing part truncates", () => {
  let now = 0;
  const box = createReassembly({ waitMs: 1000, now: () => now });
  const first = box.push({ from: "1555", body: "1/2 r 1 hello" });
  assert.equal(first.complete, false);
  const done = box.push({ from: "1555", body: "2/2  there" });
  assert.equal(done.body, "r 1 hello there");

  box.push({ from: "1555", body: "1/2 r 1 partial" });
  now = 1000;
  const expired = box.flushExpired();
  assert.equal(expired.length, 1);
  assert.equal(expired[0].body, "r 1 partial>>");
});
