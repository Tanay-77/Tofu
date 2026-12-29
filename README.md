# Tofu

**You ask. Tofu calls.**

Tofu is a voice assistant that helps you check prices, opening hours and availability. You can speak or type in English, Hindi or Marathi.

## What problem does it solve, and for whom?

Calling several businesses, asking the same questions and comparing answers can take hours. Tofu is for anyone who wants to save time on those everyday calls.

## How it works today

Tell Tofu what you need. It asks for any essential details you missed, then repeats what it understood. Say yes to review who Tofu will contact, what it will ask and what it will share.

The public demo simulates calls. For now, Tofu can only make real calls to my own verified test number. Each call needs separate approval.

## What’s next?

I plan to let Tofu find and call participating businesses, compare their offers and make bookings on your behalf. Each booking will need your approval.

The goal is simple. You tell Tofu what you need, and it gets things done for you.

## How Tofu uses Sarvam

| Model | What it does |
| --- | --- |
| Saaras v4 | Turns your speech into text. |
| Sarvam 105B | Turns typed requests into an editable plan. |
| Sarvam 105B Conversations | Handles spoken follow-ups, corrections and questions for businesses. |
| Bulbul v3 | Reads replies and summaries aloud. |

LiveKit connects your microphone to the voice agent. Bolna handles outbound calls in the hosted test setup.

## Run the demo

Use Node.js 24 and npm 11. The local demo works without API keys.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000), choose **Explore gyms**, review the questions and select **Run simulation**.

## Setup guides

- [Two-way voice with LiveKit](LIVEKIT.md)
- [Microphone input and spoken summaries](SPEECH.md)
- [Hosted test calls with Vercel, Supabase and Bolna](VERCEL.md)
- [Private Bolna setup](BOLNA.md) and [Sarvam outbound pilot](PILOT.md)

Keep API keys on the server. See [.env.example](.env.example) for the available settings.
