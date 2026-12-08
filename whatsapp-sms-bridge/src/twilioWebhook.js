import crypto from "node:crypto";

export function parseForm(raw) {
  const params = {};
  for (const [key, value] of new URLSearchParams(raw)) params[key] = value;
  return params;
}

export function verifyTwilioSignature({ url, params, token, signature }) {
  if (!token || !url || !signature) return false;
  const keys = Object.keys(params).sort();
  let data = url;
  for (const key of keys) data += key + params[key];
  const expected = crypto.createHmac("sha1", token).update(data).digest("base64");
  const left = Buffer.from(expected);
  const right = Buffer.from(String(signature));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function acceptTwilio(config, raw, signature) {
  if (!config.twilio.webhookEnabled) return { ok: false, status: 404, error: "disabled" };
  const params = parseForm(raw);
  if (config.twilio.authToken && config.twilio.webhookUrl) {
    const valid = verifyTwilioSignature({
      url: config.twilio.webhookUrl,
      params,
      token: config.twilio.authToken,
      signature,
    });
    if (!valid) return { ok: false, status: 403, error: "signature" };
  }
  return {
    ok: true,
    sms: {
      from: params.From || "",
      body: params.Body || "",
    },
  };
}
