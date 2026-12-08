import fs from "node:fs";
import { digits, digitsFromWa } from "./phone.js";

function normName(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function compileBlacklist(data, { denyAll = false } = {}) {
  const ids = new Set();
  const names = new Set();
  const numbers = new Set();
  const contacts = Array.isArray(data?.contacts) ? data.contacts : [];
  const groups = Array.isArray(data?.groups) ? data.groups : [];

  for (const entry of contacts) {
    const text = String(entry ?? "").trim();
    if (!text) continue;
    ids.add(text);
    const idDigits = digitsFromWa(text) || digits(text);
    if (idDigits) numbers.add(idDigits);
    else names.add(normName(text));
  }
  for (const entry of groups) {
    const text = String(entry ?? "").trim();
    if (!text) continue;
    if (text.includes("@") || digits(text) === text) ids.add(text);
    else names.add(normName(text));
    if (text.endsWith("@g.us")) ids.add(text);
  }

  return {
    denyAll,
    blocks({ ids: idList = [], names: nameList = [], numbers: numberList = [] } = {}) {
      if (denyAll) return true;
      for (const id of idList) {
        const text = String(id ?? "").trim();
        if (text && ids.has(text)) return true;
      }
      for (const name of nameList) {
        const text = normName(name);
        if (text && names.has(text)) return true;
      }
      for (const value of numberList) {
        const mine = digits(value);
        if (!mine) continue;
        for (const blocked of numbers) {
          if (mine === blocked) return true;
          if (mine.length >= 8 && blocked.length >= 8 && (mine.endsWith(blocked) || blocked.endsWith(mine))) {
            return true;
          }
        }
      }
      return false;
    },
  };
}

export function loadBlacklist(file) {
  try {
    const raw = fs.readFileSync(file, "utf8");
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return compileBlacklist(null, { denyAll: true });
    }
    return compileBlacklist(data);
  } catch {
    return compileBlacklist(null, { denyAll: true });
  }
}
