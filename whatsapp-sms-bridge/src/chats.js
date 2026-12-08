import fs from "node:fs/promises";
import path from "node:path";

const EMPTY = { version: 1, seq: 0, lastId: null, byShort: {}, byWa: {} };

export async function openChatStore(file) {
  let state = structuredClone(EMPTY);
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed?.byShort && parsed?.byWa) state = { ...EMPTY, ...parsed };
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  async function save() {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(state, null, 2));
    await fs.rename(tmp, file);
  }

  return {
    getByShort(id) {
      if (!id) return null;
      return state.byShort[String(id)] || null;
    },
    last() {
      return state.lastId ? state.byShort[state.lastId] || null : null;
    },
    recent(limit = 8) {
      return Object.values(state.byShort)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, limit);
    },
    async upsert({ waId, name, kind }) {
      let shortId = state.byWa[waId];
      if (!shortId) {
        state.seq += 1;
        shortId = String(state.seq);
        state.byShort[shortId] = {
          shortId,
          waId,
          name: name || waId,
          kind,
          updatedAt: Date.now(),
        };
        state.byWa[waId] = shortId;
      } else {
        const row = state.byShort[shortId];
        if (name) row.name = name;
        if (kind) row.kind = kind;
        row.updatedAt = Date.now();
      }
      state.lastId = shortId;
      await save();
      return state.byShort[shortId];
    },
  };
}
