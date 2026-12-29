# Hands-free Tofu on LiveKit Cloud

The website stays on Vercel. LiveKit Cloud runs the Python voice worker in [agent](agent/) while your computer is off. The worker uses Sarvam directly for speech. The existing Tofu planner handles intent, follow-ups and corrections. The worker has no telephony tools, Supabase access or approval credentials. Bolna still handles separately approved test calls.

## One-time setup

1. Use a dedicated [LiveKit Cloud project](https://cloud.livekit.io/) with a free agent deployment slot. Avoid sharing a project with a different automatically dispatched agent. Get the project WebSocket URL and create an API key pair under project settings. Store the secret privately.
2. Open PowerShell in the Tofu repository. The [LiveKit CLI](https://docs.livekit.io/reference/developer-tools/livekit-cli/) is already installed on the original Windows workstation. Use the browser sign-in and select the Tofu project. If you have multiple projects, check the active one with `lk project list`.
   
   ```powershell
   Set-Location .\agent
   lk cloud auth
   notepad .env.local
   ```

3. Save **only** the following line in `agent/.env.local`, replacing the placeholder with your Sarvam key. Ensure the filename has no .txt suffix. Don't use Tofu's root .env for this upload. Keep all secrets out of Git, screenshots and support messages.

   ```dotenv
   SARVAM_API_KEY=replace_with_your_key
   ```

4. Run these commands from the same agent directory. Choose a nearby available region when prompted. LiveKit provides its own connection credentials to the worker. Keep the generated livekit.toml locally for future deployments.

   ```powershell
   lk agent create --secrets-file=.env.local
   lk agent status
   ```

   Wait until the deployment is running. On later code changes use `lk agent deploy`. To rotate the speech secret use `lk agent update-secrets --secrets-file=.env.local`. The secret file can be removed securely after upload. See [deployment](https://docs.livekit.io/deploy/agents/start/) and [secrets](https://docs.livekit.io/deploy/agents/secrets/).

5. In Vercel → Tofu → Settings → Environment Variables, set these for **Production only**. Keep existing Supabase, pilot and Bolna settings. Use the same LiveKit project as the worker. Use the wss URL without a trailing slash. Do not prefix anything with NEXT_PUBLIC_.

   ```dotenv
   TOFU_VOICE_AGENT=livekit
   LIVEKIT_URL=wss://your-project.livekit.cloud
   LIVEKIT_API_KEY=replace_with_project_key
   LIVEKIT_API_SECRET=replace_with_project_secret
   TOFU_PLANNER=sarvam
   SARVAM_API_KEY=replace_with_your_key
   TOFU_SPEECH=sarvam
   ```

   TOFU_SPEECH controls the separate tap-to-record microphone and summary playback. TOFU_PLANNER=sarvam enables [Sarvam structured planning](https://docs.sarvam.ai/api/token-factory/chat-completions). Without it the default is labelled demo planning. Deploy the updated Tofu code to Vercel Production after saving. Leave TOFU_LIVE_CALLS_ENABLED=false for a speech-only test. Signing in is sufficient for voice. No phone consent or call budget is needed to talk.

## Verify without calling

Deploy the website and run `lk agent deploy` from the agent directory. Keep the project and existing secrets. Reconnect after both deployments.

### Check the opening conversation

Try “मला gym पाहिजे” followed by “Ganesh Colony जळगावमध्ये Ganesh Colony.” Check that the readback includes “Ganesh Colony, जळगाव” once and saying “हो” opens review. The demo can show city-wide simulated results. Live recipient eligibility remains separate.

Say “मुझे एक Epson का printer लेना है।” Answer the next question with the missing detail. Try giving “L5321” and “जलगांव” in separate turns, then check that all three details survive the readback. The conversational model proposes a follow-up or signals readiness. In either case a separate extraction request uses the same conversation and shares the 20-second deadline. Once Tofu has a gym request and city, expect a readback without prompts for a branch, neighbourhood, budget or membership period. Only a validated plan can open review. Say “हाँ” after the readback and stop at review.

Try “Find someone who can repair an old sewing machine in Jalgaon and check inspection fees.” After the readback, say yes and check that the business questions cover repairs and inspection fees in the selected business language. Stop at review. This verifies the general enquiry path even if the directory has no matching business.

In English, try “Find a gym in Jalgaon under ₹1,000.” Listen for “one thousand rupees” and check the caption and review still show the amount in digits. A number alone keeps the previous reply language.

Try “Check the price of an Epson L5321 in Jalgaon.” Expect a readback without a question about intended use or budget. Compare “Find badminton courts in Pune” with “Check a badminton court in Pune tomorrow at seven.” Only the specific slot needs time clarification. Duration matters if the business needs it to quote availability. For a custom quote, Tofu may ask for a necessary measurement or quantity.

Only the application's readback of a validated plan enables **Review enquiry**. Say “हाँ” or tap the button while it is visible. Both paths close the room and open review without dialing. A yes given earlier helps complete the enquiry and cannot approve it. If the model starts confirming an enquiry during collection, the server can request facts only within the same 20-second deadline. Delivery times and availability are requests to check with a business.

Start a fresh session. Say “मुझे gym join करना है।” Expect one question asking where. Answer “Jalgaon” and check that the readback mentions both the gym and Jalgaon. Try a second session with “I need a custom banner in Pune” and supply dimensions if asked. Saying yes should open review. End the test without approving a call.

Try answering the city question once with “Jalgaon”. Tofu should advance to the next missing detail or read back the plan. A duplicate transcript within 1.5 seconds or an exact echo of the last spoken prompt is ignored. If the same prompt would recur, Tofu gives one recovery cue and keeps listening for new information. Check that correcting the city changes the readback before saying yes.

The agent uses Simran for the opening and explicitly retains the speaker when changing languages. Test with the same browser session throughout. Say “Jalgaon”, then “मुझे membership लेनी है”, then “gym”. The only missing detail after the second turn is which service the membership is for. Expect Jalgaon in the final readback. Try correcting it to Pune before agreeing. A single Latin-script name during an enquiry keeps the current reply language.

1. Sign in and choose Talk to Tofu. Allow the mic and use Enable speaker if prompted. Wait for Tofu to introduce itself and ask what you need. The agent uses [LiveKit RPC](https://docs.livekit.io/transport/data/rpc/) `tofu.ready` to wait for speaker attachment and mic publication. The greeting caption waits for the remote speaking signal and active playback. Brief mic noise can delay the greeting by up to two seconds. Speaking first skips the greeting. Check one session with a brief background sound during startup and another where you start talking immediately.
2. Say “Hello Tofu, what can you do?” Listen for examples. Then ask “Give me another example.” Common introductions work locally. Other conversational turns use [Sarvam chat](https://docs.sarvam.ai/api/token-factory/chat-completions) with `sarvam-105b-conversations` in production.
3. Say “Mujhe gym join karni hai.” When asked for the area, ask what Tofu can do, then say “Jalgaon.” Check that the gym request survives the aside. Interrupt a reply with a correction and check the final readback. Saying yes opens review only. End the test there.

[Saaras auto detection](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming) follows each turn. [Bulbul v3](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul) can answer in Indian English, Hindi, Marathi, Gujarati, Bengali, Kannada, Malayalam, Odia, Punjabi, Tamil and Telugu. Say "Kya hum Hindi mein baat kar sakte hain?" to keep replies in Hindi for the rest of the session. Ask for another language to switch again. Tofu carries the current enquiry forward and keeps the business and summary languages separate. Clear English request phrases can override a conflicting speech language label. Explicitly requested languages stay active until changed. Short replies and names can be ambiguous. An unsupported detection falls back to the last supported language or the greeting language. This setting leaves business calls and summary language independent. To check switching, ask “Aap kaun ho?” and then ask a price question in a different supported language.

1. Open the production HTTPS site. Sign in via Test Call Setup. Under the globe choose Hindi for Greeting & dictation and Marathi for Tofu calls in. Leave the text box empty and press **Talk to Tofu**. Grant mic permission. If audio is blocked press Enable speaker.
2. Ask “Epson L3251 ka price pata karo”. Answer “Jalgaon” when asked for the city. Interrupt the spoken reply with “Actually in Pune”. Verify that playback stops, the next readback says Pune and the model stays intact. No second mic tap should be needed. Check English and Marathi separately. Headphones help if your speakers feed back into the mic.
3. Say “हाँ” only when the facts are correct. Verify the room closes and the mic indicator clears. Inspect the questions, language and masked recipient. Stop at review. Do not press the real call button.
4. Repeat and press End conversation, switch tabs or deny the microphone. Confirm capture stops and typing remains available. If the button is missing check the production settings and deployment. For connection timeouts check that the agent is running in the same project, the Sarvam balance and streaming access, and the operator login. Use `lk agent status` from agent/. The deployment must have dispatch name `tofu`.
5. To disable new sessions set TOFU_VOICE_AGENT=off and redeploy. End any existing room separately. The browser and agent each cap sessions at five minutes. Speech and model usage may incur fees.

## Contract and boundaries

- Same-origin POST /api/voice-room accepts just a language (en-IN, hi-IN, mr-IN) from an authenticated production pilot. [Room tokens](https://docs.livekit.io/frontends/authentication/tokens/) expire for joining after 90 seconds. They grant a random room and identity, microphone publishing, subscription and data for RPC. [Explicit dispatch](https://docs.livekit.io/agents/server/agent-dispatch/) carries only that identity and language. The issuance throttle is four per minute per server process, not a distributed spending cap.
- The [Sarvam LiveKit plugin](https://docs.sarvam.ai/api/integration/build-voice-agent-with-live-kit) uses Saaras v4 streaming in codemix mode with automatic language detection and Bulbul v3 with Simran at 22050 Hz. The worker uses [LiveKit interruption handling](https://docs.livekit.io/agents/logic/turns/) with resume_false_interruption enabled and a two-second false_interruption_timeout. Test a brief noise during playback and then interrupt with a spoken correction. The former should allow speech to resume and the latter should replace the pending response. If the browser pauses playback, tap Enable speaker. The browser sends mic audio continuously during the session. The worker disables session recording and keeps no application transcript store. Check provider retention and billing settings before handling sensitive material.
- Each final utterance invokes [LiveKit RPC](https://docs.livekit.io/transport/data/rpc/) `tofu.turn.v2` on the original browser with the detected language and text. The browser returns the chosen speech language alongside the prompt. Older deployments use `tofu.turn`. Only the agent participant may submit turns. The current utterance is limited to 500 characters. During collection the browser passes up to eight prior user messages and their follow-up questions to Sarvam. It drops this in-memory history when a plan is built or the session ends. Small talk stays out of the enquiry history. The browser returns at most 300 characters of speech. Spoken agreement can only open review. When a planning turn fails, the agent asks the user to repeat it and stays in the room. A failed correction blocks confirmation until a new plan is validated. The saved draft is available through Open draft after ending the conversation. No fallback to simulated results occurs.
- Choose Type instead to use the separate dictation microphone and edit a transcript before submitting. If two-way voice is unavailable, check the LiveKit variables and redeploy the production website. Hands-free mode plans automatically after pauses. Use it only when comfortable sending speech to the providers. The approved contact review is still required for dialing.
- Offline checks use `python agent/test_agent.py` with agent/requirements.txt installed, the Node speech tests and Playwright voice tests. Only development Playwright runs use the simulated room adapter. Never supply real credentials for tests.

## If Tofu hears you but planning fails

Check the short message below the spoken response. The website uses the Vercel Production SARVAM_API_KEY for chat separately from the agent speech key. Check TOFU_PLANNER=sarvam and the chat permission and balance for that key. Redeploy Vercel after changes. For a rate limit wait before trying again. A timeout can also indicate a connection problem. No approval or phone attempt is created by these failures.
