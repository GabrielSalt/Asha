# WhatsApp to SMS bridge

A localhost Node.js server that lets a Nokia Asha 201 send and receive WhatsApp chats over SMS. The handset never runs WhatsApp. The WhatsApp session stays on this computer.

WhatsApp is connected with [whatsapp-web.js](https://github.com/pedroslopez/whatsapp-web.js), an unofficial WhatsApp Web client. It is not provided by WhatsApp and it can break or get the linked account limited.

The phone protocol is in [docs/asha-bridge.md](../docs/asha-bridge.md).

## Asha 201 limits that shaped this

From the [GSMArena Asha 201 page](https://www.gsmarena.com/nokia_asha_201-4280.php) only:

- 2G GSM/GPRS/EDGE only. No 3G row. WLAN is No, so there is no Wi-Fi.
- QWERTY keyboard and predictive text. The screen is 2.4 inch, 320x240.
- Feature phone: 32 MB RAM, about 10 MB internal storage, Java MIDP 2.1. Modern WhatsApp cannot run, so the QR session stays on the server.
- SMS is the path that matches the radio. Plain GSM-7 SMS holds 160 characters. Text outside that set (emoji, many non-Latin letters) holds 70.

Commands are short (`list`, `r`, `n`) and chat ids are numbers. The phone cannot open `http://127.0.0.1`.

## Run on localhost

Requires Node.js 22 or newer (current LTS). Do not use Bun.

```bash
cd /cursor/stores/bc-428e5829-813e-423e-bb34-ed12a2e8c2e6/whatsapp-sms-bridge
npm install
cp .env.example .env
```

Edit `.env` and set `FORWARD_TO` to the Nokia number in E.164, for example `+15551212001`.

Mock mode (no browser, no phone, no Twilio account):

```bash
WA_MOCK=1 node src/index.js
```

The server listens on `127.0.0.1:8787`. SMS it would send are printed in the terminal. `POST /sms` accepts the same SMS body a carrier would deliver.

Real WhatsApp login (shows a QR in the terminal, saves the session under `data/wa-auth`). Puppeteer uses `PUPPETEER_EXECUTABLE_PATH` or Chrome/Chromium if it is already installed; otherwise `npm install` downloads a browser:

```bash
WA_MOCK=0 node src/index.js
```

Scan the QR from WhatsApp on a smartphone: Linked devices. Leave that process running.

## Simulate an inbound SMS

With the mock server running:

```bash
curl -s -X POST http://127.0.0.1:8787/sms \
  -H 'content-type: application/json' \
  -d '{"from":"+15551212001","body":"n 15557654321 hello from asha"}'
```

The JSON response includes the outbound WhatsApp action (`whatsapp.action`, `to`, `body`). The terminal also prints `WA mock send -> ...`.

`from` must be `FORWARD_TO`. Any other number is rejected.

Inject a fake incoming WhatsApp message (mock only) and read the SMS text in the response:

```bash
curl -s -X POST http://127.0.0.1:8787/mock/wa \
  -H 'content-type: application/json' \
  -d '{"from":"34600111222@c.us","name":"Ana","body":"hola","isGroup":false}'
```

Reply to the short id that came back:

```bash
curl -s -X POST http://127.0.0.1:8787/sms \
  -H 'content-type: application/json' \
  -d '{"from":"+15551212001","body":"r 1 pong"}'
```

A group uses `"isGroup": true` and a `from` ending in `@g.us`. The SMS starts with `G`. Replying to that id sends to the group.

## Protocol

Exact commands, the group marker, and the multi-part rules are in [`docs/asha-bridge.md`](../docs/asha-bridge.md).

Short form:

| You send | Effect |
| --- | --- |
| `list` or `l` | Recent chats. `W` person, `G` group. |
| `r 12 hello` or `12 hello` | Send to chat 12. |
| `r hello` | Send to the newest chat. |
| `n 15557654321 hello` | New direct chat. Country code, digits only. |
| `help` or `h` | Reminder. |

Outbound SMS look like `W12 Ana: hello` or `G4 Family/Luis: hello`. Longer WhatsApp messages are split as `W12 Ana 1/2: ...`. Inbound `1/2` and `2/2` parts are glued. If a numbered part never arrives, the text is sent with `>>` at the end. A single body that the provider already joined is sent whole, up to 1600 characters, then `>>`.

Media is not downloaded. It becomes `[image]`, `[video]`, `[audio]`, `[sticker]`, `[file]`, `[location]`, or `[contact]`.

A WhatsApp voice or video call is declined. The Nokia gets `W12 Ana: [call]`. The caller gets a WhatsApp message telling them to call `FORWARD_TO`, the Nokia's normal number. That reply is not texted back to the phone.

Messages this bridge sends are not forwarded back to the phone.

## Blacklist

`blacklist.json` is strict. A match on a contact id, phone number, group id, or group name drops the message in both directions. The body is not logged and an inbound attempt gets no reply.

The file must be JSON, so it cannot contain comments. This README is the commented example (the same data is in `blacklist.example.json`):

```json
{
  "contacts": [
    "34600111222@c.us",
    "+15551212000"
  ],
  "groups": [
    "120363012345678901@g.us",
    "Noisy Group"
  ]
}
```

- `contacts`: a WhatsApp id ending in `@c.us`, or a phone number. This blocks the direct chat and that person speaking inside a group.
- `groups`: a WhatsApp id ending in `@g.us`, or the group name. Names ignore case.
- One match is enough. The message is dropped.
- Do not put `#` or `//` comments in the file. JSON will fail to parse.
- If the file is missing or invalid, the bridge forwards nothing.

## Environment

See `.env.example`.

| Name | Role |
| --- | --- |
| `FORWARD_TO` | The only handset number, E.164. |
| `BLACKLIST_PATH` | Defaults to `./blacklist.json`. |
| `SMS_TRANSPORT` | `console` (default) or `twilio`. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Used only when transport is `twilio`. |
| `TWILIO_WEBHOOK_ENABLED` | `0` by default. `1` turns on `POST /twilio/sms`. |
| `TWILIO_WEBHOOK_URL` | Public URL used to check the Twilio signature. |
| `PORT` | Default `8787`. |
| `WA_MOCK` | `1` skips WhatsApp Web. |

Empty Twilio fields are fine. The process still starts. `console` transport never contacts Twilio.

`POST /sms` is the local inbound endpoint for development, when no carrier can deliver SMS to localhost. `POST /twilio/sms` is a separate adapter and answers 404 until `TWILIO_WEBHOOK_ENABLED=1`.

## Run in Docker

A container is enough for the program. It still has to run on a machine that stays awake (a small VPS, or a computer you leave on). Docker does not replace the Twilio number, and it does not give you a public address by itself.

The image is Node 22 plus Chromium. The WhatsApp login and chat numbers are stored in a volume, so a restart does not make you scan the QR again.

```bash
cp .env.example .env
# Set FORWARD_TO, SMS_TRANSPORT=twilio, and the Twilio fields.
docker compose up -d --build
docker compose logs -f
```

Scan the QR from those logs. Twilio's webhook must be an https address that reaches port 8787 on this host, path `/twilio/sms`. Put that full URL in `TWILIO_WEBHOOK_URL`.

## What a real handset still needs

The Asha cannot open localhost, and it has no Wi-Fi. Something on the public network has to carry SMS between the phone and this process:

1. An SMS provider (Twilio or similar) with a number that can text the Nokia.
2. A public HTTPS URL forwarding to this server (`ngrok`, a tunnel, or a small host). Point the provider at `POST /twilio/sms`.
3. `SMS_TRANSPORT=twilio`, `TWILIO_WEBHOOK_ENABLED=1`, and the Twilio credentials in `.env`.
4. `FORWARD_TO` set to the Nokia number.
5. `WA_MOCK=0`, a scanned QR, and the process left running. The session files live in `data/wa-auth`. Chat numbers live in `data/chats.json`.

Until that exists, use `WA_MOCK=1` and `curl` against `POST /sms`.

## Tests

```bash
npm test
```
