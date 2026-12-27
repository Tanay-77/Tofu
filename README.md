# Tofu

You ask. Tofu calls.

For up to 10 individually approved test calls per IST day on Vercel, use the [Supabase and Bolna pilot guide](VERCEL.md). For your own verified phone on a private SQLite host, follow [Test Call Setup](BOLNA.md#test-call-setup) after configuring the Bolna agent prompt. The private pilot uses the existing review screen, default Bolna caller number, owner-only execution lookup and a single durable attempt budget. No live calling during development or testing.

Stage 06 adds an opt-in [private one-call pilot](PILOT.md) with SQLite and the Sarvam Instant Outbound API. Calling defaults off. The operator must verify outcomes independently because Sarvam does not document signed delivery for the instant endpoint. Simulations continue without credentials.

Stage 05 adds optional microphone input and summary playback. See [speech setup and manual checks](SPEECH.md) for a no-key microphone walkthrough, supported formats, limits and private production configuration. Voice input and listening never authorize outreach.

Stage 04 adds **Review contacts** to completed typed plans. Try typing “Epson L3250 in Jalgaon”. Check the exact questions and disclosures, remove a contact or change the search area, then choose **Run simulation**. Demo coverage includes Jalgaon, Pune, Mumbai, Delhi, Koramangala and Bengaluru. Visitors cannot approve test calls. Public requests cannot dispatch calls. See [discovery and review](ARCHITECTURE.md#stage-04-discovery-and-review) for private pilot configuration.

Stage 03 turns typed requests into editable enquiry plans. Try “Kal subah slot hai kya, check kar do.” Answer “Dr Mehta”, then “Actually Friday, after six in the evening”. Check the date and local time and add the area. Use **Edit details** for anything the demo rules missed. Drafts stay in page memory. Opening a review creates a temporary server snapshot.

The Stage 02 simulations run separately in browser memory. Choose a sample, confirm its requirements, inspect the questions and select fictional businesses. Press **Run simulation** to run the plan. Only the selected businesses take part. Cancel pending work to keep collected replies, edit the requirements to clear approval and results, or reset to start over. Reloading clears the task.

| Sample | Requirement to clarify | Incomplete reply |
| --- | --- | --- |
| Epson L3250 in Jalgaon | Pickup day | Total including tax |
| Badminton tomorrow at 7 PM | Court duration | Racket inclusion |
| Early-opening gym | Membership term | Pause policy |

Each sample has a complete response, an incomplete response and an unanswered attempt, in that order. Try selecting only the first or last business to see completed or failed outcomes. The default selection produces partial results. Language is a recorded preference and simulated replies are written in English. Locations and businesses are illustrative. No provider credentials, location access, calling services, audio recording or bookings are involved.

## Windows PowerShell

Use Node.js 24 LTS, npm 11 and Microsoft Edge for the smoke test. From the project root, run the following commands. Using npm.cmd works even when PowerShell blocks npm.ps1.

```powershell
node --version
npm.cmd --version
$env:NEXT_TELEMETRY_DISABLED = '1'
npm.cmd ci --no-audit --no-fund
npm.cmd run dev
```

Open [localhost on port 3000](http://localhost:3000). Stop the development server with Ctrl+C before running the checks. Use npm ci to install the versions in package-lock.json. Installation needs registry access unless the packages are already cached.

## Checks and local production preview

```powershell
$env:NEXT_TELEMETRY_DISABLED = '1'
npm.cmd run lint
npm.cmd run type-check
npm.cmd test
npm.cmd run build
npm.cmd start
```

The suite tests the state machine and starts its own Next.js server at 127.0.0.1 on port 3197. It exercises desktop and mobile viewports, checks corrections and manual recovery, compares simulated results, edits and cancels a run, restarts with another sample and verifies that refreshing clears the task. It blocks off-origin page requests and fails if it sees one. On Windows it uses installed Edge. To use installed Chrome, set `$env:TOFU_BROWSER = 'chrome'` before running the test.

## Configuration

No environment file or credentials are required. The optional .env.example lists blank settings. Local .env files are ignored. In development use only empty or demo TOFU_MODE and empty or false TOFU_LIVE_CALLS_ENABLED. Leave TOFU_PLANNER blank or set it to fixture for local use. See [planning configuration](ARCHITECTURE.md#stage-03-planning) for optional production reasoning. Keep future clients in src/server/providers and never expose keys in browser code.

See [product](PRODUCT.md), [architecture](ARCHITECTURE.md), [roadmap](TASKS.md) and [engineering conventions](AGENTS.md).
