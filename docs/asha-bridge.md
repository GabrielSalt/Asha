# Nokia SMS cheat sheet

The WhatsApp session stays on the computer. This phone only sends and receives SMS. Confirmed from the [Nokia Asha 201 specifications](https://www.gsmarena.com/nokia_asha_201-4280.php).

## What the phone can do

- **Radio:** 2G only. GSM 900/1800 (RM-799) or GSM 850/1900 (RM-800), plus GPRS Class 12 and EDGE Class 12. The spec has no 3G. **WLAN: No.** The phone cannot use Wi-Fi, and it cannot open a server on this computer.
- **Keyboard:** QWERTY, with predictive text. Commands below are still kept short so they fit in one SMS and on the small screen.
- **Screen:** 2.4 inch TFT, 320 x 240, 256K colors. Each note is one short SMS. Names are clipped.
- **SMS size:** 160 characters of plain Latin text (GSM-7). Emoji or letters outside that set drop the limit to 70 (UCS-2). The commands use plain GSM-7 characters so a normal reply gets the 160 limit.
- **WhatsApp:** This is a feature phone (32 MB RAM, about 10 MB of internal storage, Java MIDP 2.1). The current WhatsApp app cannot run on it. Log WhatsApp in on the computer. The phone never holds that session.

Keep each reply to **one SMS**. If you type emoji, stay under 70 characters.

## Messages you receive

A person:

```
W12 Ana: hello
```

`W` means a direct chat. `12` is the chat number. `Ana` is the name.

A group:

```
G4 Family/Luis: hello
```

`G` means a group. `4` is the chat number. `Family` is the group. `Luis` is who wrote it.

A picture, video, voice note, sticker, file, location, or contact card arrives as a word in brackets, such as `[image]`. Nothing is downloaded to the phone.

A WhatsApp call arrives as:

```
W12 Ana: [call]
```

The computer already declines the call and texts that person on WhatsApp, asking them to call your normal phone number. You do not have to reply unless you want to.

A long note arrives as several SMS, in order:

```
W12 Ana 1/2: first part
W12 Ana 2/2: second part
```

## What you can send

`list` or `l` — recent chats. `W` is a person, `G` is a group.

```
1 W Ana
2 G Family
```

`r 12 hello` — send `hello` to chat 12.

`12 hello` — same thing.

`r hello` — send `hello` to the newest chat. Use the number when you can, so it does not go to the wrong person.

`n 15557654321 hello` — start a new direct chat. Use the country code and the number, with no spaces or plus sign.

`help` or `h` — one-line reminder of these commands.

Only the Nokia's own number is accepted. Other senders are ignored.

## A reply that needs two SMS

The safe habit is one SMS. If you must split it yourself, number the parts. The first part carries the command. Start the next part with a space if a new word starts there.

```
1/2 r 12 hello this is long
2/2  and it continues
```

The computer glues `1/2` and `2/2` into one WhatsApp message. If a part never arrives, it sends what it has and ends that text with `>>`.

## Blocked chats

Some chats are blocked on the computer. Those messages are not delivered either way, and the phone gets no copy. Do not keep retrying them.
