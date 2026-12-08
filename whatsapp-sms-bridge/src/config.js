import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function appRoot() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

export function loadDotEnv(file) {
  let raw = "";
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const line of raw.split(/\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export function configFromEnv(env, root) {
  const resolvePath = (value, fallback) => path.resolve(root, value || fallback);
  return {
    root,
    forwardTo: env.FORWARD_TO || "",
    blacklistPath: resolvePath(env.BLACKLIST_PATH, "blacklist.json"),
    smsTransport: env.SMS_TRANSPORT === "twilio" ? "twilio" : "console",
    twilio: {
      accountSid: env.TWILIO_ACCOUNT_SID || "",
      authToken: env.TWILIO_AUTH_TOKEN || "",
      from: env.TWILIO_FROM || "",
      webhookEnabled: env.TWILIO_WEBHOOK_ENABLED === "1",
      webhookUrl: env.TWILIO_WEBHOOK_URL || "",
    },
    port: Number(env.PORT || 8787),
    host: env.HOST || "127.0.0.1",
    waMock: env.WA_MOCK === "1",
    chatMapPath: resolvePath(env.CHAT_MAP_PATH, "data/chats.json"),
    waAuthDir: resolvePath(env.WA_AUTH_DIR, "data/wa-auth"),
  };
}

export function loadConfig() {
  const root = appRoot();
  loadDotEnv(path.join(root, ".env"));
  return configFromEnv(process.env, root);
}
