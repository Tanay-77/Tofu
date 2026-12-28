"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Button } from "./ui/primitives";
import { Dialog } from "./ui/dialog";

const reasons = {
  configuration:"Check the Production values for TOFU_SETUP_SHA256, SUPABASE_URL and SUPABASE_SECRET_KEY. Redeploy after changes.",
  migration:"Supabase could not find the pilot function. Check the project URL and run the daily budget migration.",
  database:"Supabase denied access. Check the project’s server secret key and pilot function permissions.",
  connection:"The server could not complete the Supabase request. Check project availability and try again.",
  login:"Sign-in failed. Use the first line from the code generator. After five tries, wait one minute.",
};
const reason = z.enum(["configuration","migration","database","connection","login"]);
const statusSchema = z.strictObject({
  voice:z.strictObject({
    production:z.boolean(),enabled:z.boolean(),url:z.boolean(),key:z.boolean(),secret:z.boolean(),
  }).optional(),
  phone:z.string().regex(/^•••• \d{4}$/).nullable(), provider:z.boolean(), switches:z.boolean(),
  unused:z.boolean().nullable(), remaining:z.int().min(0).max(10).optional(), expires:z.number().nullable(),
});

export function TestCallSetup({ pilot }: {pilot:boolean}) {
  const router = useRouter();
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [failure,setFailure] = useState("");
  const [status,setStatus] = useState<z.infer<typeof statusSchema> | null>(null);
  const daily = status?.remaining !== undefined;
  const voice = status?.voice;
  const missing = voice && [
    !voice.production && "Use a production deployment with CI disabled.",
    !voice.enabled && "Set TOFU_VOICE_AGENT to livekit.",
    !voice.url && "Set LIVEKIT_URL to the project URL starting with wss:// and ending in .livekit.cloud.",
    !voice.key && "Add LIVEKIT_API_KEY.",
    !voice.secret && "Add LIVEKIT_API_SECRET.",
  ].filter(Boolean);
  async function send(type:"status"|"consent"|"withdraw"|"logout"|"login",code?:string) {
    setBusy(true);
    setFailure("");
    try {
      const response = await fetch("/api/test-setup",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({type,code,verifiedOwner:type === "consent" ? true : undefined,
          dailyLimit:type === "consent" && daily ? 10 : undefined})});
      if (!response.ok) {
        const issue = reason.safeParse((await response.json().catch(()=>null))?.reason);
        if (type === "login" && issue.success) {
          setStatus(null);
          setFailure(reasons[issue.data]);
          return;
        }
        throw new Error();
      }
      setStatus(statusSchema.nullable().parse(await response.json()));
      if (type === "login" || type === "logout") router.refresh();
    } catch {
      setStatus(null);
      setFailure("Setup unavailable. Reload the production site and sign in again.");
    } finally { setBusy(false); }
  }
  return <>
    <Button className="help" aria-label="Test Call Setup" onClick={() => {
      setOpen(true);
      setFailure("");
      setStatus(null);
      if (pilot) void send("status");
    }}>Setup</Button>
    {open && <Dialog title="Test Call Setup" onClose={() => setOpen(false)}>
      <div className="grid gap-4">
        <p>Setup never places a call. Review your questions and approve separately before Tofu dials.</p>
        {failure && <p role="alert">{failure}</p>}
        {busy ? <p role="status">Checking setup…</p> : !status ?
          <form className="grid gap-3" onSubmit={event => {
            event.preventDefault();
            const code = new FormData(event.currentTarget).get("code");
            event.currentTarget.reset();
            if (typeof code !== "string" || !/^[0-9a-f]{64}$/.test(code.trim())) {
              setFailure("Enter the complete 64-character operator code from the first line.");
              return;
            }
            void send("login", code.trim());
          }}>
            <label>Operator code<input className="mt-2 w-full rounded-lg border p-3" type="password"
              autoComplete="off" required name="code" aria-describedby="code-help" /></label>
            <p id="code-help" className="text-sm text-muted">Enter the first line from the generator. The second line belongs in Vercel.</p>
            <Button className="primary" type="submit">Sign in</Button>
          </form> : <>
            <ul className="space-y-2">
              {missing && <li className="wrap-anywhere">Two-way voice · {missing.length ?
                <>{missing.join(" ")} Redeploy Production after saving.</> :
                "LiveKit settings present. Connection untested."}</li>}
              <li>Test phone · {status.phone ?? "Check international format"}</li>
              <li>Bolna settings · {status.provider ? "Format checked" : "Check key, agent and phone"}</li>
              <li>Live switches and limit · {status.switches ? "Enabled" : "Check server settings"}</li>
              <li>Call budget · {daily ? <>{status.remaining} of 10 attempts left today. Resets at midnight IST.</>
                : status.unused === null ? "Unavailable" : status.unused ? "One attempt left" : "Attempt used. No retries."}</li>
            </ul>
            {status.expires ? <>
              <p role="status">Consent ends at {new Date(status.expires).toLocaleTimeString()}. Close setup and type or speak your request. Reopen contact review if it was already open.</p>
              <Button className="reset" onClick={() => void send("withdraw")}>Withdraw consent</Button>
            </> : status.unused && status.provider && status.switches && <form className="grid gap-3"
              onSubmit={e => { e.preventDefault(); void send("consent"); }}>
              <label><input type="checkbox" required /> I own this number, verified it in Bolna and agree to receive {daily ? "up to 10 individually approved automated test enquiries" : "one automated test enquiry"} in any category within the next 15 minutes{daily ? " or until midnight IST, whichever comes first" : ""}.</label>
              <Button type="submit" className="primary">Save consent</Button>
            </form>}
            <Button className="reset" onClick={() => void send("logout")}>Sign out and withdraw consent</Button>
          </>}
      </div>
    </Dialog>}
  </>;
}
