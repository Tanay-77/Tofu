"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Button } from "./ui/primitives";
import { Dialog } from "./ui/dialog";

const statusSchema = z.strictObject({
  phone:z.string().regex(/^•••• \d{4}$/).nullable(), provider:z.boolean(), switches:z.boolean(),
  unused:z.boolean().nullable(), remaining:z.int().min(0).max(10).optional(), expires:z.number().nullable(),
});

export function TestCallSetup({ pilot }: {pilot:boolean}) {
  const router = useRouter();
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  const [status,setStatus] = useState<z.infer<typeof statusSchema> | null>(null);
  const daily = status?.remaining !== undefined;
  async function send(type:"status"|"consent"|"withdraw"|"logout"|"login",code?:string) {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/test-setup",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({type,code,verifiedOwner:type === "consent" ? true : undefined,
          dailyLimit:type === "consent" && daily ? 10 : undefined})});
      if (!response.ok) throw new Error();
      setStatus(statusSchema.nullable().parse(await response.json()));
      if (type === "login" || type === "logout") router.refresh();
    } catch {
      setStatus(null);
      setFailed(true);
    } finally { setBusy(false); }
  }
  return <>
    <Button className="help" aria-label="Test Call Setup" onClick={() => {
      setOpen(true);
      setFailed(false);
      setStatus(null);
      if (pilot) void send("status");
    }}>Setup</Button>
    {open && <Dialog title="Test Call Setup" onClose={() => setOpen(false)}>
      <div className="grid gap-4">
        <p>Setup never places a call. Review your questions and approve separately before Tofu dials.</p>
        {failed && <p role="alert">Setup unavailable. Check your operator code, database migration and server settings.</p>}
        {busy ? <p role="status">Checking setup…</p> : !status ?
          <form className="grid gap-3" onSubmit={event => {
            event.preventDefault();
            const code = new FormData(event.currentTarget).get("code");
            event.currentTarget.reset();
            if (typeof code === "string") void send("login", code);
          }}>
            <label>Operator code<input className="mt-2 w-full rounded-lg border p-3" type="password"
              autoComplete="off" required name="code" minLength={64} maxLength={64} /></label>
            <Button className="primary" type="submit">Sign in</Button>
          </form> : <>
            <ul className="space-y-2">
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
