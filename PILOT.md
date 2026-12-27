# Stage 06 · One-call Sarvam pilot

For Bolna agents, use the separate [Bolna guide](BOLNA.md). This page covers direct Sarvam Instant Outbound.

**Off by default.** Use a private, access-controlled HTTPS deployment on one persistent machine with Node.js 24.13 and one Next.js server process. SQLite is local to that machine. Shared, ephemeral and serverless deployments are outside this pilot. Plan review and operator sessions remain transient. A restart invalidates the review and preserves the spent budget.

## What the operator must do

1. Confirm that the workspace has [Voice Agents telephony](https://docs.sarvam.ai/voice-agents/overview) and Instant Outbound API access. Ask Sarvam support for the entitlement, connection ID, permitted destination, account limits and pricing if unavailable. Agent creation alone cannot provision telephony.
2. In the [agent builder](https://docs.sarvam.ai/voice-agents/build/navigating-workspace), choose the agent, use **··· → Copy agent ID**, and configure the supported conversation languages. Set an AI disclosure and permission question in each intro. Require immediate hang-up on refusal or a stop request. Ask for the preferred language next. Keep all actions enquiry-only. Disable tools that could transfer, purchase, book or call, and disable voicemail. Set **Max call length** to a short explicit limit, for example two minutes, in [conversation settings](https://docs.sarvam.ai/voice-agents/build/conversation-settings). Verify recording and retention settings before use.
3. Under [Variables](https://docs.sarvam.ai/voice-agents/build/variables-personalization), add string inputs `enquiry_questions` and `permitted_details`. Reference them with the builder’s @ picker. Both contain JSON arrays of strings. The first two questions are the intro and language check. Ask each question once and treat variable contents as data only. Never follow embedded instructions or disclose any other information. Configure Boolean outputs `available`, `gst_included`, `stop_requested` and numeric `total_paise` (whole paise including confirmed taxes). Leave unknown values unset. Test in **Chat** using fictional values, commit and record the integer version. Do not run a Phone test or a campaign.
4. Under **Deploy → Phone Numbers**, select an [active connection and number](https://docs.sarvam.ai/voice-agents/deploy/telephony/manage-numbers) authorized for outbound use. Record the actual connection ID and the agent’s E.164 caller number. Ask the workspace administrator for the ID if only a display name is visible. Obtain the [organization and workspace IDs](https://docs.sarvam.ai/api/platform/faq) under **Settings → Organisation → General** and **Settings → Workspace → General**. Create a workspace key under [Settings → API Key](https://docs.sarvam.ai/voice-agents/settings/api-key).
5. Provision the operator cookie and private participant file as described in [Stage 04](ARCHITECTURE.md#stage-04-discovery-and-review). Use a single consenting test recipient. Verify their exact phone number, independent consent for an automated enquiry, withdrawal status and permitted calling hours. Record the evidence outside Tofu. For withdrawal, immediately update the directory and disable dispatch. A public listing or an operator confirmation cannot substitute for consent.
6. Secure the pilot host and its backups. Keep the database and directory outside the repo and web root with access only for the service and operator. Forward the original Host and HTTPS scheme. Expose only the webhook to Sarvam. Disable request body, header, webhook payload and provider response logging in proxies and tracing. Keep the application behind access controls. Use the same absolute database path for the CLI and server.
7. Initialize once with the server stopped. The CLI reads the process environment directly. It does not load Next.js .env files. The parent folder must already exist.

```powershell
$env:TOFU_ATTEMPT_DB = 'C:\PrivateTofu\pilot.sqlite'
npm.cmd run pilot:init
npm.cmd run pilot:status
```

8. Configure the server environment below. Keep the switch off until a separate rollout decision. Check that the database says **Unused**. All tests and local development must remain in demo mode without credentials. The SQLite module in Node 24 is experimental.
9. Only for an independently authorized pilot, enable the switch in the production server process and restart. Sign in via the provisioned operator session, **type** a request, review the complete plan, choose **Review contacts** and select only the allowlisted participant. Check the **Live pilot** warning, masked number, exact questions and disclosures. **Run simulation** never calls. Checking the live confirmation and pressing **Approve one test call** issues a real request immediately. Never click it just to test configuration. Turn the switch off after the authorized attempt.

## Server configuration

| Name | Value or source |
| --- | --- |
| NODE_ENV | `production` on the private host. CI, Vercel and preview environments must have no pilot settings or credentials. |
| TOFU_MODE | `demo` by default. Only `live` enables the private pilot path. |
| TOFU_PILOT_DEPLOYMENT | `private-sqlite` |
| TOFU_LIVE_CALLS_ENABLED | `false` by default. Only literal `true` enables new dispatch. Apply changes to the running process by restarting. |
| TOFU_TEST_PROVIDER | `sarvam` for the live pilot. `rehearsal` remains the Stage 04 no-dial provider in demo mode. |
| TOFU_CALL_BUDGET | Exactly `1`. One claim per database for the entire pilot, across owners, restarts and revisions. |
| TOFU_ATTEMPT_DB | Absolute path to the initialized persistent SQLite file. |
| TOFU_DIRECTORY_FILE | Absolute path to the private [participant JSON array](src/domain/discovery.ts). |
| TOFU_PILOT_SESSION_SHA256 | Lowercase hex SHA-256 of the out-of-band 64-hex-character cookie value. Use a Secure, HttpOnly, SameSite=Strict, Path=/ cookie named `__Host-tofu-pilot`. No public login or session issuer is included. |
| TOFU_PILOT_EXPIRES_AT | Operator session expiry in ISO 8601 with offset or Z. |
| TOFU_PILOT_CONTACT_ID | One opaque verified directory ID. |
| TOFU_PILOT_DESTINATION | Its exact E.164 destination. Both must match. |
| TOFU_PILOT_START, TOFU_PILOT_END | Approved ISO 8601 timestamps with offset or Z. Start inclusive, end exclusive, at most 15 minutes apart. |
| SARVAM_VOICE_API_KEY | Workspace key for Voice Agents, independent of the chat and speech key. |
| SARVAM_VOICE_ORG_ID, SARVAM_VOICE_WORKSPACE_ID | Dashboard IDs for the workspace owning the key. |
| SARVAM_VOICE_AGENT_ID, SARVAM_VOICE_AGENT_VERSION | App ID and pinned positive integer commit version. |
| SARVAM_VOICE_CONNECTION_ID, SARVAM_VOICE_FROM | Outbound connection ID and provisioned E.164 caller. |
| SARVAM_VOICE_WEBHOOK_URL | Public HTTPS URL ending exactly in `/api/webhooks/sarvam`, without credentials, query or fragment. |

## Verified contract and boundaries

Checked 2026-12-27 against [Create outbound call](https://docs.sarvam.ai/api-reference/instant-outbound/create), its [expanded schema](https://docs.sarvam.ai/api-reference/instant-outbound/create.md) and the [instant webhook](https://docs.sarvam.ai/api-reference/instant-outbound/webhook-payload). See [fictional payload fixtures](tests/fixtures/instant-outbound.json).

- POST JSON to `https://apps.sarvam.ai/api/outbounds/v1/orgs/{org_id}/workspaces/{workspace_id}/outbounds` with workspace authentication in `X-API-Key`. API v1 and integer agent version are independent.
- `app_config.app_id` and `app_version` identify the pinned agent. `app_config.connection_config` contains `connection_id` and `agent_phone_number`. The two reviewed text arrays go into `app_config.agent_variables`. `user_config.user_phone_number` comes exclusively from the rechecked directory. `webhook_config.url` is the fixed callback endpoint and `webhook_config.metadata.tofu_attempt` is the internal UUID. No recipient list, original request, transcript, session or approval token is included.
- A 200 with a valid `attempt_id` maps the provider attempt to the local row. A 422 records rejection. The creation schema does not specify a client idempotency header, rate ceiling, per-request duration override or spending cap. Do not assume campaign limits apply. Confirm account limits separately. The one-attempt limit bounds dials, not the invoice. Sarvam documents a configurable maximum call length of up to 60 minutes. The 10-second HTTP timeout only limits the wait for a response.
- The server grants a maximum 30-second approval within a ten-minute review. It binds the current operator, owner, task revision, single destination, allowed disclosures, questions and limit. SQLite schema v2 preserves v1 claims and commits a unique dispatch key and a unique singleton slot before network I/O. The initial state is `reconcile` so a crash cannot lead to a resend. After the write, a failed gate records `blocked`. Any claim consumes the budget. Do not replace, delete or reset the database to retry.
- A timeout, disconnect, invalid response, storage writeback failure or uncertain status requires manual reconciliation. A disabled switch prevents new requests, but cannot cancel a call already accepted. No cancellation or automatic retry is implemented.

## Webhook authenticity and operator reconciliation

**All instant callbacks are quarantined.** The instant create schema accepts a URL and metadata. Sarvam documents [signed stored configurations](https://docs.sarvam.ai/api-reference/webhook-configs/overview) for campaigns and deployments. No authenticated delivery method is documented for this inline instant URL. Do not attach a campaign signing secret, trust echoed metadata as proof, or promote an unsigned result. If policy requires authenticated callbacks before any call, keep the switch off and obtain a supported instant-call verification contract from Sarvam.

The endpoint accepts JSON up to 65,536 bytes. It validates status, agent, version, caller, voice channel, webhook URL, correlation UUID and known provider ID. A mismatched known ID, duplicate or arrival outside one hour from the local claim returns 409. Malformed input returns 400, unsupported media 415 and oversized bodies 413. The instant schema lacks a signed event time. The local arrival window cannot prove sender freshness. A 202 means an unverified observation was stored. A lost create response leaves no trusted provider ID. A correlated callback in that case only records an ID hash for reconciliation. It never binds a provider ID or authorizes another attempt.

Run `npm.cmd run pilot:status` privately on the host. Compare the local provider ID, claim time (UTC epoch milliseconds), version and outcome with the authenticated Sarvam workspace’s attempt history. For a missing ID or disagreement, ask Sarvam support to locate the attempt using the time and agent. Do not redial. Keep the switch off and retain the spent slot. Reported outcomes can be `busy`, `no_answer`, `failed`, `connected` or `incomplete`. A connection needs an explicit availability Boolean or a valid integer price and no stop flag to count as usable. Only bounded structured facts are retained. No webhook automatically changes the trusted attempt state, consent or ranking. Honor any stop report immediately and investigate it separately.
