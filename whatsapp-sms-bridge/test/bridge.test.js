import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { compileBlacklist, loadBlacklist } from "../src/blacklist.js";
import { createBridge } from "../src/bridge.js";
import { openChatStore } from "../src/chats.js";
import { createReassembly } from "../src/reassembly.js";
import { createHttpServer } from "../src/server.js";

async function harness(list, { reassembly } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "asha-"));
  const chats = await openChatStore(path.join(dir, "chats.json"));
  const sms = [];
  const waSent = [];
  const logs = [];
  const bridge = createBridge({
    config: { forwardTo: "+15551212001" },
    chats,
    blacklist: compileBlacklist(list || { contacts: [], groups: [] }),
    sms: {
      async send(message) {
        sms.push(message);
      },
    },
    wa: {
      async sendMessage(to, body) {
        waSent.push({ to, body });
      },
    },
    logger(line) {
      logs.push(line);
    },
    reassembly,
  });
  return { bridge, sms, waSent, logs };
}

test("blacklist drops both directions and does not log the body", async () => {
  const secret = "SECRETWORD";
  const { bridge, sms, waSent, logs } = await harness({
    contacts: ["+15557654321", "346999@c.us"],
    groups: ["Spam Room", "120363@g.us"],
  });

  const dm = await bridge.onWhatsApp({
    from: "15557654321@c.us",
    fromMe: false,
    isGroup: false,
    name: "Spy",
    body: secret,
    type: "chat",
  });
  const named = await bridge.onWhatsApp({
    from: "120363@g.us",
    fromMe: false,
    isGroup: true,
    name: "spam room",
    senderId: "346111@c.us",
    senderName: "Ada",
    body: secret,
    type: "chat",
  });
  const sender = await bridge.onWhatsApp({
    from: "777@g.us",
    fromMe: false,
    isGroup: true,
    name: "Friendly",
    senderId: "346999@c.us",
    senderName: "Nope",
    body: secret,
    type: "chat",
  });
  const inbound = await bridge.onSms({
    from: "+15551212001",
    body: `n 15557654321 ${secret}`,
  });

  assert.equal(dm.reason, "blacklist");
  assert.equal(named.reason, "blacklist");
  assert.equal(sender.reason, "blacklist");
  assert.equal(inbound.dropped, "blacklist");
  assert.equal(sms.length, 0);
  assert.equal(waSent.length, 0);
  assert.equal(JSON.stringify({ dm, named, sender, inbound, logs }).includes(secret), false);
});

test("a missing blacklist denies every forward", () => {
  const list = loadBlacklist("/tmp/asha-blacklist-missing.json");
  assert.equal(list.denyAll, true);
  assert.equal(list.blocks({ ids: ["346111@c.us"] }), true);
});

test("own messages and echoes are not forwarded", async () => {
  const { bridge, sms, waSent } = await harness();
  const own = await bridge.onWhatsApp({
    from: "346111@c.us",
    fromMe: true,
    body: "SECRETWORD",
    type: "chat",
  });
  assert.equal(own.reason, "loop");
  assert.equal(sms.length, 0);

  await bridge.onWhatsApp({
    from: "346111@c.us",
    name: "Ana",
    body: "hi",
    type: "chat",
  });
  const afterForward = sms.length;
  await bridge.onSms({ from: "+15551212001", body: "r 1 echo me" });
  assert.equal(waSent.at(-1).body, "echo me");
  const echo = await bridge.onWhatsApp({
    from: "346111@c.us",
    name: "Ana",
    fromMe: false,
    body: "echo me",
    type: "chat",
  });
  assert.equal(echo.reason, "loop");
  assert.equal(sms.length, afterForward);
  assert.equal(sms.join(" ").includes("SECRETWORD"), false);
});

test("group and direct replies go to the chat in the id", async () => {
  const { bridge, sms, waSent } = await harness();
  const dm = await bridge.onWhatsApp({
    from: "346111@c.us",
    name: "Ana",
    body: "hola",
    type: "chat",
  });
  const group = await bridge.onWhatsApp({
    from: "1203@g.us",
    isGroup: true,
    name: "Family",
    senderId: "346222@c.us",
    senderName: "Luis",
    body: "hey",
    type: "chat",
  });
  assert.match(dm.parts[0], /^W1 Ana: hola$/);
  assert.match(group.parts[0], /^G2 Family\/Luis: hey$/);
  assert.equal(sms[0].body, dm.parts[0]);
  assert.equal(sms[1].body, group.parts[0]);

  const toAna = await bridge.onSms({ from: "+15551212001", body: "r 1 ping" });
  const toFamily = await bridge.onSms({ from: "+15551212001", body: "2 pong" });
  const last = await bridge.onSms({ from: "+15551212001", body: "r again" });

  assert.equal(toAna.whatsapp.to, "346111@c.us");
  assert.equal(toAna.whatsapp.kind, "dm");
  assert.equal(toFamily.whatsapp.to, "1203@g.us");
  assert.equal(toFamily.whatsapp.kind, "group");
  assert.equal(toFamily.whatsapp.body, "pong");
  assert.equal(last.whatsapp.to, "1203@g.us");
  assert.deepEqual(waSent.map((row) => row.to), ["346111@c.us", "1203@g.us", "1203@g.us"]);
});

test("long replies reassemble before they are sent", async () => {
  let now = 0;
  const { bridge, waSent } = await harness(null, {
    reassembly: createReassembly({ waitMs: 1000, now: () => now }),
  });
  await bridge.onWhatsApp({
    from: "346111@c.us",
    name: "Ana",
    body: "hi",
    type: "chat",
  });
  const pending = await bridge.onSms({ from: "+15551212001", body: "1/2 r 1 hello" });
  assert.equal(pending.pending, true);
  assert.equal(waSent.length, 0);
  const sent = await bridge.onSms({ from: "+15551212001", body: "2/2  there" });
  assert.equal(sent.whatsapp.body, "hello there");

  await bridge.onSms({ from: "+15551212001", body: "1/2 r 1 partial" });
  now = 1000;
  const flushed = await bridge.flushReassembly();
  assert.equal(flushed[0].whatsapp.body, "partial>>");
});

test("twilio webhook is disabled unless the flag is on", async () => {
  const { bridge } = await harness();
  const server = createHttpServer({
    bridge,
    config: { waMock: true, twilio: { webhookEnabled: false } },
    onMockWa: (msg) => bridge.onWhatsApp(msg),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const blocked = await fetch(`http://127.0.0.1:${port}/twilio/sms`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "From=%2B15551212001&Body=list",
    });
    assert.equal(blocked.status, 404);

    const local = await fetch(`http://127.0.0.1:${port}/sms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: "+15551212001", body: "n 15550001111 hello from asha" }),
    });
    const payload = await local.json();
    assert.equal(local.status, 200);
    assert.equal(payload.whatsapp.action, "send");
    assert.equal(payload.whatsapp.to, "15550001111@c.us");
    assert.equal(payload.whatsapp.body, "hello from asha");
  } finally {
    server.close();
  }
});

test("a WhatsApp call alerts the phone and tells the caller to use a normal call", async () => {
  const { bridge, sms, waSent } = await harness();
  const result = await bridge.onCall({
    from: "346111@c.us",
    name: "Ana",
    isGroup: false,
  });
  assert.equal(result.forwarded, true);
  assert.match(sms[0].body, /^W1 Ana: \[call\]$/);
  assert.equal(waSent[0].to, "346111@c.us");
  assert.match(waSent[0].body, /Please call my phone on \+15551212001/);
  const echo = await bridge.onWhatsApp({
    from: "346111@c.us",
    name: "Ana",
    body: waSent[0].body,
    type: "chat",
  });
  assert.equal(echo.reason, "loop");
  assert.equal(sms.length, 1);
});

test("a blacklisted caller gets no call alert and no reply", async () => {
  const secret = "SECRETWORD";
  const { bridge, sms, waSent, logs } = await harness({
    contacts: ["+346111"],
    groups: [],
  });
  const result = await bridge.onCall({
    from: "346111@c.us",
    name: secret,
    isGroup: false,
  });
  assert.equal(result.reason, "blacklist");
  assert.equal(sms.length, 0);
  assert.equal(waSent.length, 0);
  assert.equal(logs.join("\n").includes(secret), false);
});

test("messages from any other number are ignored", async () => {
  const { bridge, waSent } = await harness();
  const result = await bridge.onSms({ from: "+19998887777", body: "n 15550001111 hi" });
  assert.equal(result.ok, false);
  assert.equal(waSent.length, 0);
});
