export function digits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

export function sameNumber(a, b) {
  const left = digits(a);
  const right = digits(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length < 8 || right.length < 8) return false;
  return left.endsWith(right) || right.endsWith(left);
}

export function digitsFromWa(id) {
  const raw = String(id ?? "");
  if (!raw || raw.endsWith("@g.us")) return "";
  return digits(raw.split("@")[0]);
}
