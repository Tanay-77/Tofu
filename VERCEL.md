# Up to 10 approved Bolna test calls per day on Vercel

Use a dedicated Supabase project and the **Production** deployment of Tofu. This pilot supports one operator and one verified self-test phone. Anonymous visitors can simulate. The test phone owner must also be the operator. A phone in a prompt or public listing can never become a destination.

## 1. Install the database function

Open the Tofu project in Supabase. In **SQL Editor → New query**, paste the entire [daily budget migration](supabase/migrations/202612270002_daily_budget.sql) and run it. It creates two private tables with RLS enabled and one service-role-only function in the public schema. Keep the Data API enabled for the public schema. Do not expose the private schema. This file works for a new project or an existing single-call pilot. It replaces the old RPC and counts previous attempts on their original IST dates. Run it when no calls are pending. Reapplying this file preserves existing attempts. Deploy the matching app version and sign in again.

Check today’s budget in the SQL editor.

```sql
select enabled, 10 - (select count(*) from tofu_private.attempt
  where budget_day = (now() at time zone 'Asia/Kolkata')::date) as remaining
from tofu_private.pilot;
```

A fresh pilot shows enabled true and 10 remaining. The shared budget resets at midnight IST without a scheduled job. A reservation counts even after a hang-up, busy line, rejection or timeout. Simulations are unlimited and free of this budget. If you already made an attempt against a separate SQLite database, reconcile it before starting a new pilot. The two stores do not synchronize.

## 2. Generate the operator login locally

In PowerShell run the following command once. Save the **first** line in a password manager as your operator code. Only the **second** line goes into Vercel as `TOFU_SETUP_SHA256`. Keep both out of chat, logs and Git.

```powershell
node -e "const c=require('node:crypto'),s=c.randomBytes(32).toString('hex'); console.log(s); console.log(c.createHash('sha256').update(s).digest('hex'))"
```

### Troubleshoot sign-in

The first line goes in Setup. The second goes in Vercel. Both have 64 lowercase hexadecimal characters. After five sign-in attempts, wait a full minute. The calling switches can stay off during login.

If either line has been shared, use [Stop further dispatch](#stop-further-dispatch) first. Generate a new pair. Replace the Production digest, redeploy with both calling switches off and restrict access to older deployments. In the Supabase SQL editor clear any existing session before signing in again.

```sql
update tofu_private.pilot set session_hash=null, session_end=null, grant_id=null,
  grant_start=null, grant_end=null, review=null, owner_hash=null where slot;
```

If the login screen reports a missing function, verify that the correct project has the daily migration. Run this read-only check in its SQL editor.

```sql
select to_regprocedure('public.tofu_pilot_v2(jsonb)') is not null as installed;
```

If installed is false, run the [daily migration](supabase/migrations/202612270002_daily_budget.sql). If access is denied, confirm that the secret starts with `sb_secret_` and belongs to the same project as SUPABASE_URL. Keep all secrets out of screenshots. After confirming rotation, securing older deployments and checking attempt history, the operator can restore the database switch with `update tofu_private.pilot set enabled=true where slot;` before following the regular approval process. This does not change the daily budget.

## 3. Set Vercel Production variables

Use Node 24.x. Enable Vercel system environment variables. Do not override VERCEL, VERCEL_ENV, NODE_ENV or CI. Keep secrets out of Preview and Development. Mark secrets sensitive. Disable request body and header logging. Never prefix secrets with NEXT_PUBLIC_.

| Variable | Production value |
| --- | --- |
| SUPABASE_URL | Project URL from Connect, e.g. https://yourref.supabase.co |
| SUPABASE_SECRET_KEY | Server key beginning with sb_secret_ from Settings → API Keys |
| TOFU_SETUP_SHA256 | Second line of the command |
| TOFU_PILOT_DEPLOYMENT | supabase |
| TOFU_TEST_PROVIDER | bolna |
| TOFU_MODE | live |
| TOFU_CALL_BUDGET | 10 |
| BOLNA_API_KEY | Private Bolna key |
| BOLNA_AGENT_ID | Agent UUID |
| TOFU_TEST_PHONE | Your Bolna-verified international number with leading + |
| TOFU_LIVE_CALLS_ENABLED | false during setup |
| BOLNA_LIVE_CALLS | false during setup |

The [Bolna agent instructions](BOLNA.md#1-prepare-the-agent-in-bolna) apply here. Save the three dynamic prompt fields, check credit, verify your number and disable retries, transfers and commitment tools. The dashboard handles agent speech. The app's optional Sarvam microphone and planner use separate credentials. Typed input works with TOFU_PLANNER=fixture.

Deploy the updated code to Production. Open the production domain and choose **Setup**. Sign in with your operator code. Confirm the masked number, Bolna format check and the remaining daily attempts. The switches should still be off. These checks do not contact Bolna or verify account credit.

## 4. Run the test yourself

1. Only when ready, set **both** BOLNA_LIVE_CALLS and TOFU_LIVE_CALLS_ENABLED to true in Production and redeploy. Sign in again after deployment.
2. Check the masked number. Confirm ownership and choose **Save consent**. Consent covers up to 10 separately approved enquiries and expires after 15 minutes, at session expiry or midnight IST, whichever comes first. **Withdraw consent** and **Sign out** invalidate pending reviews. The operator session lasts an hour. A new login replaces it.
3. Close setup. Type “Tailor in Pune tomorrow after 6 PM” and continue. Sample buttons always simulate. Check the plan and answer any questions. Choose **Review contacts**. Check every question, disclosure and the masked recipient. Avoid private details.
4. Only if you want a real, potentially billable call now, tick the approval checkbox and choose **Approve & Call My Number** once. Answer your own phone and play the business role. Stay on the review screen for results. Do not sign out, redeploy or change sessions while polling.
5. After a completed call, choose **Back to plan** and **Start over** for another enquiry, or reopen **Review contacts** for the same plan. Review and approve each call separately. Check **Setup** for the remaining attempts. If consent expires, save it again. When out of attempts, choose **Use fictional contacts for simulation** in an empty contact review.
6. On a timeout or unknown outcome, stop. Reconcile with the Bolna dashboard. The attempt stays spent. Missing results do not mean the call failed.

## Stop further dispatch

For an immediate database stop across deployments, run this in the Supabase SQL editor. Already submitted calls cannot be recalled.

```sql
update tofu_private.pilot set enabled=false, grant_id=null, grant_start=null,
  grant_end=null, review=null, owner_hash=null where slot;
```

Then turn both Vercel switches off and redeploy. Protect older deployment URLs. Inspect attempt history without viewing transcripts.

```sql
select budget_day, ordinal, created_at, state, execution_id, outcome, duration, answered
from tofu_private.attempt order by created_at desc;
```

Treat sending and reconcile as uncertain. Never delete attempts to restore the budget. Each row stores an approval digest, hashed identifiers and limited outcome metadata. The transient review contains reviewed text and a masked contact. It expires after ten minutes and is cleared on claim, withdrawal, logout, replacement, or the next authenticated check after expiry. No raw draft, audio or transcript is stored in these tables. Check provider retention separately.

## Verified interfaces

- [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) and [Postgres functions](https://supabase.com/docs/guides/database/functions). The server calls POST /rest/v1/rpc/tofu_pilot_v2 with a JSON p argument and the secret in the apikey header.
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables). A production deployment is required. [Environment changes require a new deployment](https://vercel.com/docs/environment-variables/managing-environment-variables).
- [Bolna call creation](https://www.bolna.ai/docs/api-reference/calls/make) and [execution retrieval](https://www.bolna.ai/docs/api-reference/executions/get_execution). The same server-side provider and result validation apply to both pilot stores.
