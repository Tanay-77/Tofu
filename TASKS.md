# Tofu staged roadmap

Work one stage at a time. Wait for the user to request the next stage before proceeding.

## 0 · Planning

- [x] Inspect the workspace and document the product, boundaries, proposed folders, dependencies, credentials and engineering rules.

## 1 · Foundation

- [x] Scaffold Next.js App Router with strict TypeScript, Tailwind, linting and a lockfile. Establish the proposed module boundaries as needed.
- [x] Add a responsive shell, accessible primitives, reduced-motion support and a persistent demo indicator.
- [x] Validate server configuration. Enforce demo-only development and tests with no provider credentials or external traffic.
- [x] Verify lint, type checking, tests and production build from a clean install. Confirm no keys reach client output.

## 2 · Local simulation

- [x] Define typed contracts, state transitions, approval revisions and stable IDs.
- [x] Clarify and review printer, court and gym samples with editable requirements and recipients. Offer a sample picker for unsupported input.
- [x] Simulate progress, compare labelled replies, keep partial answers, cancel and reset.
- [x] Test duplicate commands, stale events, invalid transitions, restart, partial outcomes and desktop and mobile journeys.

## 3 · Enquiry planning

- [x] Use one contextual Sarvam planner across business categories. Verify custom clarification, partial answers, corrections and enquiry-only review with offline model responses.
- [x] Check that follow-ups serve the enquiry. Skip purpose and preference questions, preserve essential quote details and distinguish court searches from specific slots.
- [x] Separate live conversation from plan extraction. Test partial requests and exact multi-turn product evidence offline. [Verify the deployment](LIVEKIT.md#check-the-opening-conversation).

- [x] Validate enquiry-only plans and corrections with Zod, default to deterministic fixtures and document optional server-side Sarvam chat.
- [x] Review local dates, clarify missing details one at a time and allow manual editing after invalid output.
- [x] Verify mixed languages, conflicts, untrusted data and failure handling with synthetic responses and desktop and mobile journeys.

### Pending streaming and deeper comparison

- [ ] Move local events to a session-owned repository with SSE replay. Include multilingual follow-ups and preserve cancellation.
- [ ] Extend the comparison and evidence view. Cover tax ambiguity, mismatched models, unavailable stock, tied prices and no qualifying offers.
- [ ] Run a mobile browser walkthrough from request to recommendation. Verify refresh, duplicate start, stream reconnect and zero external calls. This is the hackathon demo milestone.

## 4 · Discovery and contact review

- [x] Add fictional discovery, a private participating directory, masked contact cards and lead-only search contracts.
- [x] Test model-drafted questions from voice through review for an unfamiliar service, corrections and invalid question lists with offline responses.
- [x] Test that the worker waits out short startup noise and skips the greeting if a real first turn arrives.
- [x] Verify offline that brief noise during planning preserves the reply, corrections suppress stale speech and repeated prompts still have spoken text.
- [x] Verify that English spoken amounts use words while captions and reviewed amounts retain the original digits.
- [x] Test rupee budget formatting through spoken confirmation and reject altered amounts and changed price limits.
- [x] Check clear English with conflicting Marathi detection, preserve questions about opening times and allow phone product enquiries while rejecting contact requests.
- [x] Check Marathi mixed with English when extraction omits the subject. Recover a service only from user evidence and verify spoken confirmation opens review.
- [x] Verify category and area are enough for gym discovery. Test unwanted venue questions and matching Jalgaon demo results in Latin and Devanagari scripts.
- [x] Test that a gym and city reach readback even when a model marks a narrower location or preference essential. Keep time checks for specific trials.
- [x] Verify multi-part areas against user utterances, including repeated neighbourhood names and Marathi city spellings. Keep city-wide matching limited to simulated results.
- [x] Review selected contacts, area, questions, permitted disclosures and limits. Separate public simulation from pilot-only test approval.
- [x] Bind short-lived approvals to server-owned reviews and revalidate before a single no-dial rehearsal.
- [x] Test duplicate, missing and ineligible recipients, expiry, forged and replayed requests, changed selections, consent withdrawal and browser journeys.

### Pending durable storage and access control

- [ ] Review Supabase docs. Add migrations, server-managed sessions, ownership policies and transactional event persistence in an isolated environment.
- [ ] Test cross-user denial, privileged write restrictions, restart recovery, duplicate events and retention rules.

## 5 · Speech input and summary playback

- [x] Verify one greeting, consistent speaker settings, city-first answers, corrections and concise spoken questions offline. [Check deployed audio separately](LIVEKIT.md#check-the-opening-conversation).
- [x] Verify offline that a spoken yes and the review button consume a validated readback only once. Reject generated delivery promises and stale corrections in regression tests.
- [x] Test conversational collection before planning with mixed-language replies, city-first requests, corrections and user-only evidence. Verify deployed audio separately.
- [x] Test duplicate voice transcripts, echoed questions and recovery from missing extractions without confirming stale plans.
- [x] Add automatic language changes and Simran speech for [LiveKit conversations](LIVEKIT.md). Verify 11 prompt languages and language switching offline.

- [x] Add the [LiveKit Cloud speech bridge](LIVEKIT.md). Verify interrupted replies offline and hands-free corrections, session cleanup and review in mocked browsers.
- [ ] Verify streaming, interruption latency and native-language readback on a deployed worker with outbound calling disabled.

- [x] Document Saaras and Bulbul contracts, limits, configuration and [manual verification](SPEECH.md).
- [x] Add bounded recording, a level meter, cancellation, editable transcripts and a session-protected speech route. Keep authorization separate.
- [x] Choose spoken, business and summary languages independently. Require explicit approval of the displayed text for playback.
- [x] Verify mocked speech responses, failures, audio validation, track cleanup and desktop and mobile journeys.
- [x] Add English, Hindi and Marathi readback and voice clarification. Test corrections and the boundary between spoken confirmation and live approval offline.
- [ ] Verify spoken planning in desktop and mobile browsers and check the configured agent’s language support.

### Pending live research with dialing disabled

- [ ] Recheck official Sarvam chat and discovery provider contracts. Record access requirements, costs, quotas, attribution and permitted storage.
- [ ] Add server adapters with schema validation, timeouts and explicit failure states. Keep research provenance visible. Never silently substitute fixtures.
- [ ] Test with recorded synthetic responses, including malformed answers and rate limits. Verify research cannot enqueue calls.

## 6 · Private instant outbound pilot

- [x] Verify [Sarvam v1 create and webhook schemas](PILOT.md). Isolate provider payloads and preserve simulation.
- [x] Bind one authenticated approval to one allowlisted, eligible recipient. Claim a durable SQLite attempt before dispatch, recheck all gates and never redial automatically.
- [x] Validate callbacks and quarantine unverified results. Test replay, malformed data, consent changes, budget exhaustion, storage failure, lost responses and late callbacks offline.
- [x] Keep dispatch off by default. Document operator provisioning, the kill switch and manual reconciliation.

### Bolna verified-phone pilot

- [x] Add server-side Bolna dispatch through the existing approval gates and keep simulation independent.
- [x] Persist the execution ID, enforce owner-only polling and show provider-reported outcomes and extraction gaps.
- [x] Verify the default caller contract, guarded dispatch, offline status and failure handling, desktop and mobile results. Document [private deployment and operator steps](BOLNA.md).
- [x] Add [Test Call Setup](BOLNA.md#test-call-setup) with automatic SQLite provisioning, a masked self-test recipient, time-limited consent and dynamic reviewed questions. Verify offline.
- [x] Add the [Vercel and Supabase pilot](VERCEL.md), verify the migration, shared daily budget and revocation offline, and isolate anonymous simulations in the browser.
- [x] Verify 10 individually approved Supabase attempts per IST day, prior attempt migration, daily rollover and protection against duplicate dispatch.
- [ ] Operator-only verification with a real Bolna account and an independently consenting test recipient remains outstanding.

### Remaining production readiness

- [ ] Confirm account-specific telephony access and obtain a documented authenticated instant webhook mechanism before trusting any automated results.

- [ ] Verify Sarvam outbound capabilities, language support, account provisioning, event security, cancellation and reconciliation. Review consent, privacy and applicable calling requirements.
- [ ] Implement the production-only worker, scoped approval, consent registry, suppression, limits, audit trail and emergency disable switch.
- [ ] Keep production disabled pending a separate authorized rollout. Every live call still requires explicit user approval and an eligible, consenting recipient.

## Later

- [ ] Add PG, gym and court-specific fields, time handling and ranking tests.
- [ ] Design a separate transaction review and confirmation flow before enabling any booking or purchase.
