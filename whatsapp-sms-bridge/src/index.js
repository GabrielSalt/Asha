import { loadBlacklist } from "./blacklist.js";
import { createBridge } from "./bridge.js";
import { openChatStore } from "./chats.js";
import { loadConfig } from "./config.js";
import { createHttpServer } from "./server.js";
import { createSmsTransport } from "./sms.js";
import { createMockWhatsApp, createRealWhatsApp } from "./whatsapp.js";

const config = loadConfig();
if (!config.forwardTo) console.log("FORWARD_TO is empty. Set the Nokia number in .env.");
if (config.smsTransport === "twilio" && (!config.twilio.accountSid || !config.twilio.authToken || !config.twilio.from)) {
  console.log("SMS_TRANSPORT=twilio but Twilio credentials are empty. Sends will fail until they are set.");
}
if (config.twilio.webhookEnabled) {
  console.log("Twilio webhook is ON at POST /twilio/sms");
  if (!config.twilio.authToken || !config.twilio.webhookUrl) {
    console.log("Twilio signature check is off until TWILIO_AUTH_TOKEN and TWILIO_WEBHOOK_URL are both set.");
  }
} else {
  console.log("Twilio webhook is off. Local inbound SMS is POST /sms");
}

const blacklist = loadBlacklist(config.blacklistPath);
if (blacklist.denyAll) {
  console.log("Blacklist file missing or invalid. Every chat is blocked until it is fixed.");
}

const chats = await openChatStore(config.chatMapPath);
const sms = createSmsTransport(config);
let bridge;
const wa = config.waMock
  ? createMockWhatsApp()
  : await createRealWhatsApp({
      authDir: config.waAuthDir,
      onMessage: (msg) => bridge.onWhatsApp(msg),
      onCall: (call) => bridge.onCall(call),
    });

bridge = createBridge({ config, chats, blacklist, sms, wa });

function mockWa(msg) {
  return bridge.onWhatsApp({
    from: msg.from,
    fromMe: Boolean(msg.fromMe),
    isGroup: Boolean(msg.isGroup),
    name: msg.name || msg.from,
    senderId: msg.sender || msg.senderId || msg.from,
    senderName: msg.senderName || "",
    type: msg.type || "chat",
    hasMedia: Boolean(msg.hasMedia || (msg.type && msg.type !== "chat")),
    body: msg.body || "",
  });
}

function mockCall(msg) {
  return bridge.onCall({
    from: msg.from,
    isGroup: Boolean(msg.isGroup),
    isVideo: Boolean(msg.isVideo),
    name: msg.name || "",
    senderId: msg.sender || msg.senderId || "",
    senderName: msg.senderName || "",
  });
}

const server = createHttpServer({
  bridge,
  config,
  onMockWa: config.waMock ? mockWa : null,
  onMockCall: config.waMock ? mockCall : null,
});

await new Promise((resolve) => server.listen(config.port, config.host, resolve));
console.log(`Listening on http://${config.host}:${config.port}`);
console.log("Commands: list / r id text / r text / n num text");

const timer = setInterval(() => {
  bridge.flushReassembly().catch(() => {});
}, 5000);
timer.unref?.();

try {
  await wa.start();
} catch (err) {
  console.log("WhatsApp failed to start");
  console.log(err);
}
