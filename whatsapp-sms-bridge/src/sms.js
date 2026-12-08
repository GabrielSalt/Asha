export function createSmsTransport(config, log = console.log) {
  if (config.smsTransport === "twilio") {
    return {
      async send({ to, body }) {
        const { accountSid, authToken, from } = config.twilio;
        if (!accountSid || !authToken || !from) {
          throw new Error("Twilio is selected but account SID, auth token, or TWILIO_FROM is empty");
        }
        const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
        const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
        const res = await fetch(url, {
          method: "POST",
          headers: {
            authorization: `Basic ${auth}`,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ To: to, From: from, Body: body }),
        });
        if (!res.ok) throw new Error(`Twilio send failed (${res.status})`);
        log(`sms twilio -> ${to} (${body.length} chars)`);
      },
    };
  }

  return {
    async send({ to, body }) {
      log(`SMS -> ${to}: ${body}`);
    },
  };
}
