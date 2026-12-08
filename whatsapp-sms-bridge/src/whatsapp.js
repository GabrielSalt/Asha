import fs from "node:fs";

function libExports(mod) {
  return mod?.Client ? mod : mod?.default;
}

function browserPath() {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidates.find((file) => {
    try {
      return fs.existsSync(file);
    } catch {
      return false;
    }
  });
}

export function createMockWhatsApp(log = console.log) {
  const sent = [];
  return {
    kind: "mock",
    sent,
    async sendMessage(to, body) {
      const record = { to, body };
      sent.push(record);
      log(`WA mock send -> ${to}: ${body}`);
      return record;
    },
    async start() {
      log("WA mock ready. No browser and no phone.");
    },
    async stop() {},
  };
}

async function mapMessage(msg) {
  let name = msg.notifyName || "";
  let isGroup = String(msg.from || "").endsWith("@g.us");
  let senderName = "";
  try {
    const chat = await msg.getChat();
    isGroup = Boolean(chat.isGroup || isGroup);
    name = chat.name || name;
    if (isGroup && typeof msg.getContact === "function") {
      const contact = await msg.getContact();
      senderName = contact.pushname || contact.name || "";
    }
  } catch {
    name = name || msg.from;
  }
  return {
    id: msg.id?._serialized || "",
    from: msg.from,
    fromMe: Boolean(msg.fromMe),
    isGroup,
    name: name || msg.from,
    senderId: isGroup ? msg.author : msg.from,
    senderName,
    type: msg.type,
    hasMedia: Boolean(msg.hasMedia),
    body: msg.body || "",
  };
}

export async function createRealWhatsApp({ authDir, onMessage, onCall }) {
  const imported = await import("whatsapp-web.js");
  const lib = libExports(imported);
  if (!lib?.Client || !lib?.LocalAuth) {
    throw new Error("whatsapp-web.js did not load. Run npm install in this folder.");
  }
  let qrcode = null;
  try {
    const qrMod = await import("qrcode-terminal");
    qrcode = qrMod.default || qrMod;
  } catch {
    qrcode = null;
  }

  const executablePath = browserPath();
  const client = new lib.Client({
    authStrategy: new lib.LocalAuth({ dataPath: authDir }),
    puppeteer: {
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      ...(executablePath ? { executablePath } : {}),
    },
  });

  client.on("qr", (qr) => {
    console.log("Scan this QR in WhatsApp (Linked devices) on the phone that owns the session:");
    console.log("WHATSAPP_QR " + qr);
    if (qrcode?.generate) qrcode.generate(qr, { small: true });
  });
  client.on("ready", () => console.log("WhatsApp ready"));
  client.on("auth_failure", () => console.log("WhatsApp auth failed"));
  client.on("disconnected", () => console.log("WhatsApp disconnected"));
  client.on("message", async (msg) => {
    try {
      await onMessage(await mapMessage(msg));
    } catch {
      console.log("WhatsApp handler error");
    }
  });
  client.on("call", async (call) => {
    try {
      if (typeof call.reject === "function") await call.reject();
      let name = "";
      if (typeof call.getContact === "function") {
        const contact = await call.getContact();
        name = contact?.pushname || contact?.name || "";
      }
      if (onCall) {
        await onCall({
          from: call.from,
          isGroup: Boolean(call.isGroup),
          isVideo: Boolean(call.isVideo),
          name,
        });
      }
    } catch {
      console.log("WhatsApp call handler error");
    }
  });

  return {
    kind: "web",
    async sendMessage(to, body) {
      await client.sendMessage(to, body);
    },
    async start() {
      await client.initialize();
    },
    async stop() {
      await client.destroy();
    },
  };
}
