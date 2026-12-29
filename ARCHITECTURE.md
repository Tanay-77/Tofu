# Tofu architecture proposal

Stage 02 runs a local simulation in browser memory. Stage 03 adds optional server-side reasoning. Stage 04 adds discovery and server-owned review. Stage 06 adds a private one-call pilot with a persistent attempt record.

## One application, replaceable providers

Use a Next.js App Router application with strict TypeScript. Server Components read task snapshots. Client Components handle brief edits, selection, confirmation and progress. Route Handlers validate commands, authorize access and stream updates. Keep provider SDKs and credentials inside server-only modules.

Start with one deployable application. A single orchestrator owns task transitions. Add a durable worker before expanding beyond the single-attempt pilot so a disconnected browser or timed-out request cannot cause a second dial.

| Boundary | Responsibility | Demo → live |
| --- | --- | --- |
| Reasoning | Turn a request into constraints, preferences, missing details and a question plan. Validate extracted answers against a schema. | Scripted printer scenario → Sarvam AI chat |
| Discovery | Search by category and area, deduplicate and return candidates with source references. | Fictional fixtures → Google Places API (New) or another directory |
| Telephony | Accept an authorized attempt, report status and normalize outcomes. Keep provider-specific identifiers internal. | Scripted events → Sarvam Voice Agents after verification |
| Comparison | Apply hard constraints, sort comparable offers by user priorities and explain exclusions. | Same deterministic TypeScript rules in both modes |
| Repository | Save task state, approvals, attempts, observations and ordered events. | Session-scoped memory → Supabase PostgreSQL |

Provider outputs are untrusted data. Only the orchestrator can authorize side effects. Keep model output separate from executable commands.

## Proposed folder structure

```text
src/
  app/
    layout.tsx
    page.tsx
    tasks/[taskId]/page.tsx
    api/tasks/                   # Tofu command and event Route Handlers
  components/
    ui/                          # selected shadcn/ui primitives
    tasks/                       # brief, shortlist, timeline, comparison
  domain/                        # schemas, state transitions, ranking rules
  server/
    config/                      # validated server environment and provider selection
    services/                    # orchestration, consent checks, comparison
    providers/
      reasoning/
      discovery/
      telephony/
    repositories/                # memory and Postgres implementations
    events/                      # ordered event log and SSE delivery
    workers/                     # later, durable dispatch and reconciliation
  demo/                          # fictional fixtures and deterministic scenarios
supabase/migrations/             # schema, constraints and RLS policies
tests/
  unit/
  integration/
  e2e/
```

These are proposed internal paths. External API contracts must come from current provider documentation.

## Stage 02 implementation

The shared contracts and pure transition function live in `src/domain/task.ts`. The task status describes the overall journey. Attempts have independent statuses. Invalid commands return the same state. Each task receives an ID scoped to the current browser session, and approval IDs include the revision. Attempt and offer IDs are derived from the approval and recipient. A future durable adapter must allocate globally unique task IDs.

`src/demo/scenarios.ts` matches supported requests and provides fictional recipients, questions and structured outcomes. The React controller schedules one local timer at a time. Cleanup stops pending timers and the reducer rejects stale attempt IDs, including after reset. Only demo approvals are accepted. Live authorization and trusted provider events belong on the server in a later stage.

A run stays running while work remains. All complete replies produce completed, any replies with gaps or unanswered attempts produce partial, and zero replies produce failed. Cancellation preserves collected evidence. Editing returns to clarification and removes prior approval and attempts.

## Stage 03 planning

Typed requests go to the stateless `POST /api/plan` handler. Zod checks each command, the complete extraction and the resulting enquiry. Only the browser retains a validated draft. There are no shared records, action tools, discovery requests or dispatch paths. The server recomputes questions and missing fields on edits. A failed extraction keeps the last valid draft and opens manual editing.

The default fixture handles common English, Hindi, Marathi and mixed phrases with limited patterns. Dates use the supplied IANA zone. A weekday means its next occurrence, including seven days ahead when today matches. Ambiguous slot times require clarification. The initial contact limit is three, editable from one to ten. A response language is a preference. The review interface remains English.

Verified 2026-12-26 against [Sarvam chat](https://docs.sarvam.ai/api/token-factory/chat-completions), the [V2 contract](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2) and [authentication](https://docs.sarvam.ai/api-reference/authentication). V2 supports `sarvam-105b` and `sarvam-105b-conversations` among other models. The optional adapter uses `sarvam-105b` for typed planning and `sarvam-105b-conversations` for live voice. During live collection Sarvam returns a short reply, a question marked essential or optional, or a readiness signal. Readiness or any proposed question triggers a separate structured extraction within the same request deadline. The server checks for required missing facts before speaking. For any category, a custom question requires both an essential proposal and an independent extraction indicating that a specification is indispensable. The model drafts one to three short business questions in the selected business language. Zod checks their format, count and disallowed content before planning and again at review. Treat them as untrusted text. Exact item, timing and requirements remain in the separately reviewed disclosures. Corrections replace the list. Manual edits discard it and use the deterministic templates, as do fixtures. Approval still binds the reviewed questions and disclosures. Unknown fields may be null. If validation finds a missing required detail, the browser keeps the conversation for the next answer. The server validates each alternative with Zod. Until extraction the browser includes up to eight prior enquiry exchanges with the new utterance. Only user utterances supply evidence for copied details. Only an extraction can update a plan. Both models run with strict JSON Schema output and reasoning disabled at `POST https://api.sarvam.ai/v2/chat/completions`. Generate a dashboard API key with chat access and supply it via the server secret `SARVAM_API_KEY` for the `api-subscription-key` header. Every live business enquiry uses the same conversational planner. After extraction the current utterance and pending field are accompanied by the subject, intent, category facts, timing, constraints, preferences, any pending clarification, a flag for known area and the spoken locale when supplied. Once the plan is complete the browser discards the conversation history and the model no longer receives earlier transcripts or the resolved area field. Recipient records, operator credentials and approval data stay out of the model context. The server merges validated changes into the current plan and checks copied details against their evidence. A single short model question may clarify an essential detail after required fields are present. Confirmation, review and dispatch remain under application control. A single completed choice with JSON message content is required. Sarvam receives structural constraints. Zod checks the complete result including formats, lengths and evidence before use. An early affirmative during collection requests a structured extraction. If a model reply attempts confirmation, a separate extraction can replace that reply within the same deadline using the original inputs. Only HTTP 400 or 422 triggers one format retry with documented JSON object mode and the same utterance, schema and 20-second deadline. No retry occurs on credentials, credits, throttling, timeouts, invalid generated plans or dispatch. The client gets an allowlisted reason, never the upstream error body.

Keep credentials out of development, tests and previews. Use `TOFU_PLANNER=sarvam` only in a private production deployment with access controls and usage limits. This endpoint has no user accounts or billing controls. Keep demo mode enabled and live calls disabled. Missing credentials or unsupported configuration lead to manual review. Never enable external reasoning for sensitive input.

## Stage 04 discovery and review

The default discovery adapter uses fictional businesses without telephone numbers. Typed plans open a review via `POST /api/review`. The separate sample scenarios stay local. Third-party search is off. The optional lead adapter accepts display metadata only and assigns lead-only status. Its records never enter the participating directory.

**Private pilot setup**

A trusted deployment must provide HTTPS, a single server process and an out-of-band operator session. Leave all pilot settings blank for development, CI and previews. No telephony credentials are needed. For an isolated production rehearsal only, provision a random 32-byte session as 64 lowercase hex characters in a Secure, HttpOnly, SameSite=Strict, Path=/ cookie named `__Host-tofu-pilot`. Configure the SHA-256 hex digest of that cookie value as `TOFU_PILOT_SESSION_SHA256`, an offset-bearing ISO expiration as `TOFU_PILOT_EXPIRES_AT` and the absolute private JSON path as `TOFU_DIRECTORY_FILE`. Rotate the digest to revoke the operator session. This single-operator model does not implement sign-in or session issuance. Set `TOFU_TEST_PROVIDER=rehearsal` to enable the no-dial provider. It receives an opaque contact ID, approved text and a limit of one. The rehearsal provider has no telephone transport.

The directory is a server-readable JSON array outside the repository and web root. Provision it independently of search and user input. Each entry must match [the participant schema](src/domain/discovery.ts). It includes an opaque ID, business name, category, area, language, update timestamp, canonical international phone number, verification and opt-out flags, plus a nullable consent record. Each grant is scoped to automated enquiries for that entry and destination, with an evidence reference, grant and expiry timestamps and withdrawal flag. Maintain these records from a trusted consent process and replace the file atomically. [Zod E.164 validation](https://zod.dev/api#phone-numbers) checks syntax only. Identical entries collapse. Conflicting IDs or destinations are suppressed across all areas. Only the last four digits leave the server. Source and eligibility are derived on the server. Missing or unreadable data never triggers fallback to fictional records.

**Approval checks**

A browser has one active ten-minute review in process memory, scoped to an HttpOnly SameSite cookie and the current operator identity. A new review replaces the prior one. Entries expire logically after ten minutes and are purged on subsequent requests or restart. Changing the area or selection rotates the review ticket and advances the revision. Returning to the editor closes the review. The server builds the question list and disclosure list from validated fields and checks the selected IDs against its own shortlist. Visitor actions are limited to review and simulation.

The server binds a single-use approval to the full snapshot, including owner, operator, task, revision, selection, questions, disclosures, contact limit, destination and consent record. It expires within 30 seconds. The synchronous rehearsal verifies the current operator, provider, directory and consent again and consumes the approval before handoff. There is no dispatch route. This follows [OWASP transaction authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html). A review ticket establishes that the server issued a specific review, not proof that a human read it. The Stage 06 pilot adds a persistent atomic claim and uses the pre-provisioned operator session. General rollout still requires durable user accounts and access control.

## Stage 05 speech

The optional [hands-free operator flow](LIVEKIT.md) streams audio to a named LiveKit Cloud worker using Sarvam STT and TTS. The worker sends completed turns by RPC to the joined browser. The browser uses the validated planner and returns only the next prompt. The worker never gets a pilot cookie, call credential or approval. A confirmed plan goes directly to review. The separate manual recording flow follows below.

The speech capability and upload route is separate from planning, discovery and approval. Its short-lived browser session cannot authorize other actions. An AudioWorklet supplies mono PCM and level measurements. The composer displays the editable transcript before submission. Speech input, business conversation and summary language are independent. Sending a live transcript starts spoken planning in the chosen input language. Each prompt reads back validated facts and asks one question. Spoken agreement opens review only. An unchanged, eligible voice review requires a separate explicit call button press. Summary playback remains independently opt-in. Playback and outstanding requests stop on unmount or navigation. [Speech contracts and verification](SPEECH.md) lists the environment, official API references and bounds.

## Stage 06 instant outbound pilot

The [pilot runbook](PILOT.md) defines the external contracts, server settings, operator steps and limits. The server resolves the sole reviewed participant and uses a separate explicit live confirmation. Approval is in memory. A versioned SQLite singleton row persists across restarts, claims the dispatch key, enforces a one-attempt budget and defaults to reconciliation before the provider request. Nothing polls or retries. The webhook route writes only bounded, unverified observations to quarantine. No signed instant delivery mechanism was documented. See [offline fixtures](tests/fixtures/instant-outbound.json).

## Bolna verified-phone pilot

[Bolna setup and operating limits](BOLNA.md) describe this alternative to direct Sarvam outbound. The operator selects the provider through server configuration. The anonymous simulation path stays separate. Review and start handlers share the same single-process review tickets. Only the Bolna start route may consume a live Bolna approval. The agent receives reviewed business context, requirements and numbered questions. A verified directory entry must match the server-only test number.

The SQLite v2 migration keeps prior claims and records the task, provider and agent alongside the execution ID. The authenticated execution route matches the owner, operator, provider, agent and ID before requesting results. The browser polls until completion, a terminal failure or timeout. It never redials. Provider responses are reduced to status, timing, readable transcript, summary and extraction fields. They do not grant new permissions.

The optional [Test Call Setup](BOLNA.md#test-call-setup) replaces manual pilot sessions and directory rows for one self-test operator. The server issues an expiring HttpOnly cookie after code verification. A separate, revocable in-memory ownership and consent declaration binds the configured test phone, agent and database to that session. The private adapter presents this one recipient in the reviewed role. Reopening setup provisions SQLite once and checks the durable shared slot. Review and dispatch never initialize storage. No provider request occurs during setup.

## Vercel production pilot

[Hosted setup](VERCEL.md) uses a versioned Postgres function restricted to the server role. Anonymous Vercel reviews use only the fictional adapter in the browser. Authenticated reviews resume from Supabase across function instances. The active session digest binds the operator cookie, configuration and deployment. Each mutation checks the owner and previous ticket. Selection and area edits rotate the ticket. The server recomputes contacts, questions and disclosures before accepting the saved review.

One singleton row lock serializes edits, withdrawal, expiry and reservations. A second transaction rechecks the grant, session, database switch, deadline and dispatch key before moving to sending. The hosted budget permits ten reservations per Asia/Kolkata calendar day. The database clock sets the day. A unique day and ordinal pair and a unique task prevent overbooking and replay. A failure after reservation consumes one attempt. Midnight ends any outstanding grant. Each new call requires a fresh review and approval. Only the matching operator session and review owner can retrieve results. Postgres retains limited outcome metadata. Audio, transcripts and provider keys stay out of the store.

## Task lifecycle and evidence

1. Save the request, owner, immutable mode, local time zone and versioned brief. Move from draft to clarification if necessary, then discovery and review.
2. Review the recipients and question plan. Only an explicit action can move review to running. Store the approved revision. Edits invalidate approval.
3. Track each attempt independently as queued, in progress, answered, unanswered, declined, failed or cancelled. Stop cancels pending work. Report active attempts honestly until a terminal outcome is known.
4. Record observations with field, original answer or permitted evidence reference, normalized value, source, timestamp and certainty. Store money in integer paise. Keep unknown tax, stock or fees distinct from zero. Preserve conflicting answers for review.
5. Group confirmed matches, unresolved candidates and exclusions. Compare only equivalent terms. Return partial results when calls fail. Finish with a recommendation or a clear reason none qualifies.

Proposed tables are tasks, candidates, consent_records, approvals, call_attempts, observations and task_events. Use foreign keys, unique attempt identifiers and unique per-task event sequence numbers. Commit state changes and events together. Restrict user data by owner with Row Level Security (RLS). Reserve consent and dispatch writes for trusted server processes. Use separate demo and live stores. Memory resets on process restart.

Use Server-Sent Events (SSE) because progress flows from server to browser. Mutations use ordinary authenticated requests. Authorize each stream, replay from the last event ID and reload a snapshot on gaps. Opening or reconnecting a stream must never start work.

## Live calling boundary

- Default to demo with no external traffic. Reject invalid configuration. Development, previews and automated tests must never load a dial-capable adapter. Use separate deployment credentials and deny telephony egress there.
- Require a separately enabled production deployment, authenticated owner, explicit unexpired approval tied to the task revision, purpose and selected destinations, and independent evidence of current recipient consent and eligibility. A directory listing grants no permission.
- Recheck every gate immediately before dispatch, including revocations, suppression, allowed hours and limits. Skip on missing evidence. Bind the destination to the consent record. A changed number needs fresh review.
- Claim each attempt atomically. Deduplicate provider events and verify their authenticity using documented mechanisms. Reconcile ambiguous delivery before any further action. Never automatically redial. Honor opt-outs immediately.
- Minimize disclosed information. Keep raw audio and full transcripts out of application storage by default. Review provider retention and recording settings before live use. Redact sensitive logs.
- No booking or purchase tool in the MVP. A future transaction needs fresh explicit approval for the specific business, item or slot, final amount and terms.

## Configuration and dependencies

Names below are proposed server environment variables. Keep all keys out of browser bundles, responses, logs and source control. Demo requires no accounts or keys.

| Stage | Required configuration |
| --- | --- |
| Demo | TOFU_MODE defaults to demo. Live calling defaults off. |
| Supabase persistence | SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY used on the server with the user's session. SUPABASE_SECRET_KEY only for privileged backend jobs if needed. Keep migration credentials separate. |
| Live reasoning | SARVAM_API_KEY with chat access and a supported model selected at integration time. |
| Live discovery | GOOGLE_PLACES_API_KEY restricted to the enabled Places API (New) and applicable server restrictions, with billing and quotas configured. Substitute the selected provider's credentials if changed. |
| Live voice | Provisioned Sarvam Voice Agents access, configured agent, outbound-enabled phone connection and number. Verify required identifiers, authentication and event verification credentials for the chosen integration before naming settings. Require TOFU_MODE=live and TOFU_LIVE_CALLS_ENABLED=true in addition to all dispatch checks. |

**Dependency plan**

- Foundation — compatible Node.js LTS and npm, next, react, react-dom, typescript, @types/node, @types/react, @types/react-dom, eslint and eslint-config-next.
- Interface — tailwindcss, @tailwindcss/postcss, postcss, motion (import from motion/react), lucide-react and selected shadcn/ui components with their generated dependencies.
- Boundaries — zod for runtime validation and server-only for import protection. Use native fetch and EventSource for HTTP and SSE.
- Persistence — @supabase/supabase-js and @supabase/ssr for server sessions, plus Supabase CLI for migrations when needed.
- Verification — vitest, @testing-library/react, jsdom and @playwright/test. Select compatible versions and commit a lockfile during scaffolding. Defer provider SDK choices until contracts are verified.

## Official references and open checks

- [Sarvam authentication](https://docs.sarvam.ai/api-reference/authentication) covers chat access. [Voice Agents](https://docs.sarvam.ai/voice-agents/overview) and [telephony](https://docs.sarvam.ai/voice-agents/deploy/telephony) describe channels and phone provisioning. See [Stage 06](PILOT.md) for verified instant-call fields and the outstanding webhook authentication limitation.
- [Places quick reference](https://developers.google.com/maps/documentation/places/web-service/quick-reference) and [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) guide minimal field masks, display attribution and storage. Persist place IDs and independently collected evidence. Avoid caching restricted directory content.
- [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) explains key privileges. Elevated keys bypass RLS, so privileged jobs must enforce authorization independently.
