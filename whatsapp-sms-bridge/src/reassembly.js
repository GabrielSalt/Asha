const TAG = /^(\d+)\/(\d+) ([\s\S]*)$/;

export function createReassembly({ waitMs = 20000, now = () => Date.now() } = {}) {
  const pending = new Map();

  function slotKey(from, total, ref) {
    return `${from}|${ref || "tag"}|${total}`;
  }

  return {
    push({ from, body, part, total, ref }) {
      const raw = String(body ?? "");
      const trimmed = raw.trim();
      let index = part ? Number(part) : 0;
      let count = total ? Number(total) : 0;
      let text = raw;
      if (!index || !count) {
        const tagged = TAG.exec(trimmed);
        if (tagged) {
          index = Number(tagged[1]);
          count = Number(tagged[2]);
          text = tagged[3];
        }
      }
      if (!index || !count || count <= 1 || index < 1 || index > count || count > 9) {
        return { complete: true, body: trimmed };
      }

      const key = slotKey(from, count, ref);
      let slot = pending.get(key);
      if (!slot || (index === 1 && slot.parts[0] != null)) {
        slot = { parts: new Array(count), got: 0, started: now() };
        pending.set(key, slot);
      }
      if (slot.parts[index - 1] == null) {
        slot.parts[index - 1] = text;
        slot.got += 1;
      }
      if (slot.got === count && slot.parts.every((piece) => piece != null)) {
        pending.delete(key);
        return { complete: true, body: slot.parts.join("").trim() };
      }
      return { complete: false };
    },

    flushExpired() {
      const ready = [];
      for (const [key, slot] of pending) {
        if (now() - slot.started < waitMs) continue;
        pending.delete(key);
        const joined = slot.parts.filter((piece) => piece != null).join("").trim();
        if (!joined) continue;
        ready.push({ key, body: joined.endsWith(">>") ? joined : `${joined}>>` });
      }
      return ready;
    },
  };
}
