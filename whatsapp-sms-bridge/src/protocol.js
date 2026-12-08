import { fits, flatten, label } from "./gsm.js";
import { digits } from "./phone.js";

const MAX_PARTS = 5;
const PLACEHOLDERS = {
  image: "[image]",
  video: "[video]",
  audio: "[audio]",
  ptt: "[audio]",
  sticker: "[sticker]",
  document: "[file]",
  location: "[location]",
  vcard: "[contact]",
  contact: "[contact]",
};

export const HELP = "list / r id text / r text / n num text";

export function callReply(phone) {
  const raw = String(phone || "").trim();
  const number = digits(raw);
  if (!number) return "Please call my phone. I cannot take WhatsApp calls.";
  return `Please call my phone on +${number}. I cannot take WhatsApp calls.`;
}

export function renderBody(msg) {
  const type = msg?.type || "chat";
  const placeholder = PLACEHOLDERS[type];
  const raw = flatten(msg?.body);
  if (msg?.hasMedia || placeholder) {
    const token = placeholder || "[media]";
    if (!raw || raw === token) return token;
    return `${token} ${raw}`;
  }
  return raw;
}

export function chatLabel({ kind, shortId, name, sender }) {
  if (kind === "group") {
    return `G${shortId} ${label(name, 10)}/${label(sender, 8)}`;
  }
  return `W${shortId} ${label(name, 12)}`;
}

function takeFitting(prefix, text, suffix) {
  const chars = Array.from(text);
  let lo = 0;
  let hi = chars.length;
  let best = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const slice = chars.slice(0, mid).join("");
    if (fits(prefix + slice + suffix)) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return {
    taken: chars.slice(0, best).join(""),
    rest: chars.slice(best).join(""),
  };
}

function pack(head, body, parts, truncate) {
  let rest = body;
  const messages = [];
  for (let i = 1; i <= parts; i += 1) {
    if (!rest) return null;
    const prefix = `${head} ${i}/${parts}: `;
    const last = i === parts;
    const reserve = truncate && last && !fits(prefix + rest) ? ">>" : "";
    const cut = takeFitting(prefix, rest, reserve);
    if (!cut.taken && rest) return null;
    if (reserve && cut.rest) {
      const message = `${prefix}${cut.taken}>>`;
      if (!fits(message)) return null;
      messages.push(message);
      return messages;
    }
    messages.push(`${prefix}${cut.taken}`);
    rest = cut.rest;
  }
  if (rest) return null;
  if (!truncate && messages.length !== parts) return null;
  return messages;
}

export function formatForward({ kind, shortId, name, sender, body }) {
  const head = chatLabel({ kind, shortId, name, sender });
  const text = flatten(body);
  const single = `${head}: ${text}`;
  if (fits(single)) return [single];

  for (let parts = 2; parts <= MAX_PARTS; parts += 1) {
    const messages = pack(head, text, parts, false);
    if (messages) return messages;
  }

  return pack(head, text, MAX_PARTS, true) || [`${head}: >>`];
}

export function formatList(rows) {
  const list = (rows || []).slice(0, 8);
  if (!list.length) return ["no chats"];
  const lines = list.map((row) => {
    const flag = row.kind === "group" ? "G" : "W";
    return `${row.shortId} ${flag} ${label(row.name, 18)}`;
  });
  const parts = [];
  let current = "";
  for (const line of lines) {
    const next = current ? `${current}\n${line}` : line;
    if (fits(next)) {
      current = next;
      continue;
    }
    if (current) parts.push(current);
    current = fits(line) ? line : Array.from(line).slice(0, 160).join("");
  }
  if (current) parts.push(current);
  return parts;
}

export function parseCommand(body) {
  const text = flatten(body);
  if (!text) return { type: "empty" };
  const lower = text.toLowerCase();
  if (lower === "list" || lower === "l") return { type: "list" };
  if (lower === "help" || lower === "h" || lower === "?") return { type: "help" };

  let match = /^r\s+(\d{1,6})\s+(\S[\s\S]*)$/i.exec(text);
  if (match) return { type: "reply", id: String(Number(match[1])), text: match[2].trim() };

  match = /^r\s+(\S[\s\S]*)$/i.exec(text);
  if (match) return { type: "reply-last", text: match[1].trim() };

  match = /^n\s+\+?(\d{6,15})\s+(\S[\s\S]*)$/i.exec(text);
  if (match) return { type: "new", number: match[1], text: match[2].trim() };

  match = /^(\d{1,6})\s+(\S[\s\S]*)$/.exec(text);
  if (match) return { type: "reply", id: String(Number(match[1])), text: match[2].trim() };

  return { type: "unknown" };
}

export function pieceText(part) {
  const multi = /^[WG]\d+ \S+ \d+\/\d+: ([\s\S]*)$/.exec(part);
  if (multi) return multi[1];
  const one = /^[WG]\d+ \S+: ([\s\S]*)$/.exec(part);
  if (one) return one[1];
  return part;
}
