const BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
);
const EXT = new Set("^{}\\[~]|€");

export const GSM7_SEGMENT = 160;
export const UCS2_SEGMENT = 70;

export function measure(str) {
  const text = String(str ?? "");
  let septets = 0;
  for (const ch of text) {
    if (BASIC.has(ch)) septets += 1;
    else if (EXT.has(ch)) septets += 2;
    else return { enc: "ucs2", len: text.length };
  }
  return { enc: "gsm7", len: septets };
}

export function segmentLimit(str) {
  return measure(str).enc === "gsm7" ? GSM7_SEGMENT : UCS2_SEGMENT;
}

export function fits(str) {
  const measured = measure(str);
  const limit = measured.enc === "gsm7" ? GSM7_SEGMENT : UCS2_SEGMENT;
  return measured.len <= limit;
}

export function label(input, max) {
  let out = "";
  for (const ch of String(input ?? "")) {
    if (ch === ":" || ch === "/" || ch === "\n" || ch === "\r") continue;
    const measured = measure(ch);
    if (measured.enc === "gsm7" && measured.len === 1) out += ch;
  }
  out = out.replace(/\s+/g, " ").trim();
  if (!out) out = "chat";
  const chars = Array.from(out);
  if (chars.length > max) out = chars.slice(0, max).join("");
  return out;
}

export function flatten(input) {
  return String(input ?? "").replace(/\s+/g, " ").trim();
}
