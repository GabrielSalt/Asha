import http from "node:http";
import { acceptTwilio } from "./twilioWebhook.js";

const MAX_BODY = 64 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("too big"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function parseLocal(raw, contentType) {
  const type = String(contentType || "");
  if (type.includes("application/json") || raw.trim().startsWith("{")) {
    const data = JSON.parse(raw || "{}");
    return {
      from: data.from || data.From || "",
      body: data.body || data.Body || "",
      part: data.part ? Number(data.part) : undefined,
      total: data.total ? Number(data.total) : undefined,
      ref: data.ref || "",
    };
  }
  const params = new URLSearchParams(raw);
  return {
    from: params.get("from") || params.get("From") || "",
    body: params.get("body") || params.get("Body") || "",
    part: params.get("part") ? Number(params.get("part")) : undefined,
    total: params.get("total") ? Number(params.get("total")) : undefined,
    ref: params.get("ref") || "",
  };
}

export function createHttpServer({ bridge, config, onMockWa, onMockCall }) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (req.method === "GET" && url.pathname === "/health") {
        sendJson(res, 200, { ok: true, mock: Boolean(config.waMock) });
        return;
      }

      if (req.method === "POST" && url.pathname === "/sms") {
        const raw = await readBody(req);
        const result = await bridge.onSms(parseLocal(raw, req.headers["content-type"]));
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (req.method === "POST" && url.pathname === "/twilio/sms") {
        const raw = await readBody(req);
        const accepted = acceptTwilio(config, raw, req.headers["x-twilio-signature"]);
        if (!accepted.ok) {
          sendJson(res, accepted.status, { ok: false, error: accepted.error });
          return;
        }
        await bridge.onSms(accepted.sms);
        res.writeHead(200, { "content-type": "text/xml; charset=utf-8" });
        res.end("<Response></Response>");
        return;
      }

      if (req.method === "POST" && url.pathname === "/mock/call") {
        if (!config.waMock || !onMockCall) {
          sendJson(res, 404, { ok: false, error: "mock disabled" });
          return;
        }
        const raw = await readBody(req);
        const result = await onMockCall(JSON.parse(raw || "{}"));
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "POST" && url.pathname === "/mock/wa") {
        if (!config.waMock || !onMockWa) {
          sendJson(res, 404, { ok: false, error: "mock disabled" });
          return;
        }
        const raw = await readBody(req);
        const result = await onMockWa(JSON.parse(raw || "{}"));
        sendJson(res, 200, result);
        return;
      }

      sendJson(res, 404, { ok: false, error: "not found" });
    } catch (err) {
      sendJson(res, err.status || 400, { ok: false, error: "bad request" });
    }
  });
}
