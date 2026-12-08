import { HELP, callReply, formatForward, formatList, parseCommand, renderBody } from "./protocol.js";
import { createReassembly } from "./reassembly.js";
import { digits, digitsFromWa, sameNumber } from "./phone.js";

const ECHO_MS = 120000;
const MAX_INBOUND = 1600;

function defaultLogger(line) {
  console.log(line);
}

function boundInbound(text) {
  const chars = Array.from(text);
  if (chars.length <= MAX_INBOUND) return text;
  return `${chars.slice(0, MAX_INBOUND - 2).join("")}>>`;
}

export function createBridge({
  config,
  chats,
  blacklist,
  sms,
  wa,
  logger = defaultLogger,
  reassembly,
}) {
  const echoes = new Map();
  const parts = reassembly || createReassembly();

  function remember(waId, text) {
    echoes.set(`${waId}\n${text}`, Date.now());
  }

  function isEcho(waId, text) {
    const key = `${waId}\n${text}`;
    const seen = echoes.get(key);
    if (!seen) return false;
    if (Date.now() - seen > ECHO_MS) {
      echoes.delete(key);
      return false;
    }
    return true;
  }

  async function sendSms(body) {
    if (!config.forwardTo) return;
    await sms.send({ to: config.forwardTo, body });
  }

  async function reply(lines) {
    for (const line of lines) await sendSms(line);
  }

  async function dispatch(body) {
    const cmd = parseCommand(boundInbound(body));
    if (cmd.type === "list") {
      const replies = formatList(chats.recent());
      await reply(replies);
      return { ok: true, replies, whatsapp: null };
    }
    if (cmd.type === "help" || cmd.type === "empty" || cmd.type === "unknown") {
      await reply([HELP]);
      return { ok: true, replies: [HELP], whatsapp: null };
    }

    let target = null;
    let text = "";
    if (cmd.type === "reply" || cmd.type === "reply-last") {
      target = cmd.type === "reply" ? chats.getByShort(cmd.id) : chats.last();
      if (!target) {
        const line = cmd.type === "reply" ? `? no id ${cmd.id}` : "? no chat";
        await reply([line]);
        return { ok: true, replies: [line], whatsapp: null };
      }
      text = cmd.text;
    } else if (cmd.type === "new") {
      const waId = `${cmd.number}@c.us`;
      if (blacklist.blocks({ ids: [waId], numbers: [cmd.number], names: [] })) {
        logger("blacklist drop sms-to-wa");
        return { ok: true, dropped: "blacklist", replies: [], whatsapp: null };
      }
      target = await chats.upsert({ waId, name: cmd.number, kind: "dm" });
      text = cmd.text;
    }

    const number = digitsFromWa(target.waId);
    if (blacklist.blocks({
      ids: [target.waId],
      names: [target.name],
      numbers: number ? [number] : [],
    })) {
      logger("blacklist drop sms-to-wa");
      return { ok: true, dropped: "blacklist", replies: [], whatsapp: null };
    }

    text = boundInbound(text);
    try {
      await wa.sendMessage(target.waId, text);
      remember(target.waId, text);
      await chats.upsert({ waId: target.waId, name: target.name, kind: target.kind });
      return {
        ok: true,
        replies: [],
        whatsapp: {
          action: "send",
          to: target.waId,
          kind: target.kind,
          shortId: target.shortId,
          body: text,
        },
      };
    } catch {
      logger("wa send failed");
      await reply(["? send failed"]);
      return { ok: false, error: "send", replies: ["? send failed"], whatsapp: null };
    }
  }

  return {
    async onWhatsApp(msg) {
      if (!msg || msg.fromMe) {
        logger("loop skip own message");
        return { forwarded: false, reason: "loop" };
      }
      const from = String(msg.from || "");
      if (!from || from.includes("status@broadcast")) {
        return { forwarded: false, reason: "status" };
      }

      const kind = msg.isGroup ? "group" : "dm";
      const senderId = msg.senderId || from;
      const numbers = [digitsFromWa(from), digitsFromWa(senderId)].filter(Boolean);
      const names = [msg.name, msg.senderName].filter(Boolean);
      if (blacklist.blocks({ ids: [from, senderId], names, numbers })) {
        logger(`blacklist drop wa-to-sms ${kind}`);
        return { forwarded: false, reason: "blacklist" };
      }

      const body = renderBody(msg);
      if (!body) return { forwarded: false, reason: "empty" };
      if (isEcho(from, body)) {
        logger("loop skip echo");
        return { forwarded: false, reason: "loop" };
      }

      const row = await chats.upsert({
        waId: from,
        name: msg.name || (kind === "group" ? "group" : digitsFromWa(from) || "chat"),
        kind,
      });
      const smsParts = formatForward({
        kind,
        shortId: row.shortId,
        name: row.name,
        sender: msg.senderName || digitsFromWa(senderId).slice(-4) || "user",
        body,
      });
      for (const part of smsParts) await sendSms(part);
      return { forwarded: true, shortId: row.shortId, parts: smsParts };
    },

    async onCall(call) {
      const from = String(call?.from || "");
      if (!from || from.includes("status@broadcast")) {
        return { forwarded: false, reason: "status" };
      }
      const kind = call.isGroup ? "group" : "dm";
      const senderId = call.senderId || from;
      const numbers = [digitsFromWa(from), digitsFromWa(senderId)].filter(Boolean);
      const names = [call.name, call.senderName].filter(Boolean);
      if (blacklist.blocks({ ids: [from, senderId], names, numbers })) {
        logger("blacklist drop call");
        return { forwarded: false, reason: "blacklist" };
      }

      const row = await chats.upsert({
        waId: from,
        name: call.name || (kind === "group" ? "group" : digitsFromWa(from) || "chat"),
        kind,
      });
      const smsParts = formatForward({
        kind,
        shortId: row.shortId,
        name: row.name,
        sender: call.senderName || digitsFromWa(senderId).slice(-4) || "user",
        body: "[call]",
      });
      for (const part of smsParts) await sendSms(part);

      const note = callReply(config.forwardTo);
      let whatsapp = null;
      try {
        await wa.sendMessage(from, note);
        remember(from, note);
        whatsapp = { action: "send", to: from, kind, shortId: row.shortId, body: note };
      } catch {
        logger("wa send failed");
      }
      return { forwarded: true, shortId: row.shortId, parts: smsParts, whatsapp };
    },

    async onSms(input) {
      if (!sameNumber(input?.from, config.forwardTo)) {
        return { ok: false, error: "from", replies: [], whatsapp: null };
      }
      const step = parts.push({
        from: digits(input.from),
        body: input.body || "",
        part: input.part,
        total: input.total,
        ref: input.ref,
      });
      if (!step.complete) {
        return { ok: true, pending: true, replies: [], whatsapp: null };
      }
      return dispatch(step.body);
    },

    async flushReassembly() {
      const expired = parts.flushExpired();
      const results = [];
      for (const item of expired) results.push(await dispatch(item.body));
      return results;
    },
  };
}
