# Stage 05 speech verification

## Try the microphone locally without credentials

Use Node.js 24 LTS, npm and a current Edge or Chrome browser. From the repository root in PowerShell, run these commands. Skip the install if dependencies are already installed.

```powershell
npm.cmd ci --no-audit --no-fund
$env:TOFU_SPEECH = 'mock'
$env:TOFU_PLANNER = 'fixture'
npm.cmd run dev
```

1. Open [localhost](http://localhost:3000). Use localhost on the same device or HTTPS. An ordinary HTTP LAN address cannot normally access the microphone. Verify **Demo**, **Samples are simulated** and **Mock transcription**.
2. Open the globe menu. Set **I speak** to Hindi and **Tofu calls in** to Marathi. Choose **Done**. Tap the microphone to start recording. Allow microphone access. Speak and pause. The timer should advance and the meter should move with the sound.
3. Click **×** to cancel. Check that the microphone indicator clears, the previous typed draft remains and no speech POST appears in the browser Network panel. Repeat with permission blocked. Type a request and verify you can continue. Restore the permission through the browser’s site settings.
4. Record again and tap the square to **Stop and transcribe**. The local server validates the recording and returns the fixed text “Epson L3250 in Jalgaon” regardless of what you said. The microphone must turn off. No planning, review or approval request should occur. The local mock has no playback provider.
5. Change Jalgaon to Pune, then click the arrow to continue. Verify that Marathi is still the business language. Choose **Review contacts**, then **Run simulation**. Change **Summary language** to English, Hindi or Marathi. Verify that the text changes without changing the business language.
6. Try a recording longer than 30 seconds. The capture should stop automatically. Use only fictional details. Stop the server with Ctrl+C and clear the setting with `Remove-Item Env:TOFU_SPEECH`. Restart with no speech settings to verify typed input and readable results still work.

## Live speech in a private production deployment

Do not add live credentials to development, tests or previews. Use an access-controlled HTTPS deployment with one server process and no telephony credentials. Keep the application in demo calling mode. Use your deployment’s server-side secret settings. Do not paste secrets into chat, the browser, a public environment variable or a tracked file.

| Variable | Value |
| --- | --- |
| TOFU_MODE | `demo` |
| TOFU_LIVE_CALLS_ENABLED | `false` |
| TOFU_PLANNER | `fixture` to keep planning local to the app |
| TOFU_SPEECH | Empty disables speech. `mock` is development only. `sarvam` enables production speech. |
| SARVAM_API_KEY | Private key from the [Sarvam dashboard](https://dashboard.sarvam.ai/) with speech access. Also used for chat only if separately selected. |
| SARVAM_STT_MODEL | `saaras:v4` or blank for this default |
| SARVAM_TTS_MODEL | `bulbul:v3` or blank for this default |

Production requires `NODE_ENV=production`, no truthy `CI` and, on Vercel, `VERCEL_ENV=production`. The server disables each unsupported model independently. Keep application secrets absent from preview deployments even if the hosting platform uses production builds there.

1. Restart or redeploy after configuring the environment. Inspect the page’s GET to `/api/speech`. The response has only `transcription`, `synthesis` and `simulatedTranscript` booleans. Expect true, true and false respectively. This is a configuration check. It cannot verify account credit, API access or network availability.
2. Check **Sarvam transcribes on stop** separately from **Samples are simulated**. Repeat the microphone test using a fictional phrase such as “कल Epson L3250 का price check करो”. Check the words, script, model number and digits. Correct any errors before continuing. The transcript is appended to an existing draft. Shorten drafts over 500 characters manually.
3. Run a simulation. Select a summary language and read the exact summary. The **Listen to summary** button is disabled until you consent to sending only that text for speech. Change languages and confirm consent resets. Approve the displayed summary and listen. Try **Stop playback** and leaving results during playback. Both should stop the audio.
4. Simulate a provider error with browser request blocking. The previous draft and written results must remain usable. No part of speech authorizes a phone call, reservation or payment.

## Voice conversations

On a private production site with calls switched off, enable Sarvam transcription and synthesis. Choose **I speak** under the globe for English, Hindi or Marathi. **Tofu calls in** follows that choice until set separately. Confirm the agent supports the chosen call language and use the [Bolna prompt](BOLNA.md#1-prepare-the-agent-in-bolna). Summary playback stays independent.

1. Record “Epson L3251 price”, stop, check the editable transcript and press the arrow. The live transcript label explains that sending enables spoken Sarvam replies for this enquiry. A typed request or fixed mock transcript keeps the text planner.
2. Tofu should speak the understood details and ask which area. Tap the speaker to stop or replay. If playback is blocked, read the same prompt and tap the speaker to retry.
3. Tap the reply mic, say “Jalgaon”, then stop. Check the transcription and tap the arrow. Say “no” to request a correction or speak a change directly. Verify that only one updated enquiry is read back. The microphone is never reopened automatically.
4. Say “yes”, “हाँ” or “हो” to a complete plan. Only the review should open. No recording, transcript or answer may send a call request. Use simulation for testing. On a separately enabled Bolna pilot, an unchanged voice review shows a single explicit approval button with the masked phone. Editing recipients or area restores the extra confirmation checkbox.

Only the localized prompt and selected language are sent to synthesis. If a readback exceeds 300 characters, Tofu displays it in full and speaks the question with a reminder to review the details. The above flow uses the same bounded speech route and session budget as transcription. The browser can cancel playback or switch to typing.

## Interfaces and limits

Checked against Sarvam’s [synchronous STT guide](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api), [transcription API](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe), [synthesis API](https://docs.sarvam.ai/api-reference/text-to-speech/convert) and [language guide](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/how-to/set-the-language). Both use the `api-subscription-key` request header and a 15-second server timeout. The supported language codes in Tofu are `en-IN`, `hi-IN` and `mr-IN`.

- **Recording.** POST to `/api/speech` with `audio/wav`, `X-Spoken-Language` and `X-Transcription` set to `mock` or `live`. Only canonical RIFF WAV with a 44-byte header, 16 kHz, mono, signed little-endian 16-bit PCM is accepted. Maximum 30 seconds, 480,000 samples or 960,044 bytes including header. Empty, silent, truncated and mismatched input is rejected. Other formats such as WebM and MP3 are rejected even though Sarvam can accept them. The application byte cap is derived from PCM length. The synchronous guide specifies 30 seconds and does not give a separate byte ceiling.
- **Recognition.** The server sends multipart `file`, `model`, `mode=codemix` and `language_code` to `https://api.sarvam.ai/speech-to-text`. It returns the provider’s transcript without translation or number rewriting. The provider response is bounded to 64,000 bytes and 4,000 transcript characters.
- **Synthesis.** POST approved JSON to the same app route, capped at 2,048 bytes. The body contains only `text` (1–300 characters), `language` and `approved: true`. Sarvam REST supports 2,500 characters. Tofu sends only the summary or voice prompt, language code, model, speaker `simran`, WAV codec and 16 kHz sample rate to `https://api.sarvam.ai/text-to-speech`. Exactly one base64 audio item is accepted, with the same decoded PCM format, byte and duration limits as capture.
- **Access and retention.** A same-origin capability request establishes an anonymous, speech-only HttpOnly SameSite session. POST checks the session, Origin and Fetch Metadata. Limits are 20 submissions per 30-minute session and 60 per minute per process. Reload after expiry. These checks do not authenticate a named account. Keep the production deployment behind access controls. Tofu uses memory only, no-store responses and no recording logs. Cancellation after upload aborts waiting but cannot recall data already sent. Check the provider’s retention settings before enabling speech.

## Automated verification

Run `npm.cmd test` with no keys. Node tests mock the provider transport. Playwright uses a synthetic media stream and mocked speech responses. Neither uses the physical microphone or places calls.
