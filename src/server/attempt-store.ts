import "server-only";
import { createHash } from "node:crypto";
import { closeSync, openSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ApprovedCall, Callback, DispatchState } from "../domain/voice-call";

const versionOne = [
  "BEGIN IMMEDIATE",
  "CREATE TABLE attempts (" +
    "slot INTEGER PRIMARY KEY CHECK(slot=1), id TEXT NOT NULL UNIQUE, dispatch_key TEXT NOT NULL UNIQUE," +
    "owner_hash TEXT NOT NULL, operator_hash TEXT NOT NULL, approval_hash TEXT NOT NULL," +
    "revision INTEGER NOT NULL, expires_ms INTEGER NOT NULL, created_ms INTEGER NOT NULL," +
    "provider_id TEXT UNIQUE, state TEXT NOT NULL CHECK(state IN ('reconcile','submitted','rejected','blocked'))" +
    ") STRICT",
  "CREATE TABLE quarantine (" +
    "attempt TEXT PRIMARY KEY REFERENCES attempts(id), received_ms INTEGER NOT NULL," +
    "reported_id_hash TEXT NOT NULL, outcome TEXT NOT NULL, answers TEXT NOT NULL" +
    ") STRICT",
  "PRAGMA user_version = 1",
  "COMMIT",
];

export function initialize(path: string) {
  if (!isAbsolute(path)) throw new Error("Use an absolute path");
  // Only explicit provisioning may create a pilot database. Never reset an existing budget.
  closeSync(openSync(path, "wx", 0o600));
  const db = new DatabaseSync(path);
  try { for (const sql of versionOne) db.exec(sql); }
  finally { db.close(); }
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export class AttemptStore {
  private db: DatabaseSync;
  constructor(path: string) {
    if (!isAbsolute(path) || !statSync(path).isFile()) throw new Error("Missing store");
    this.db = new DatabaseSync(path);
    try {
      this.db.exec("PRAGMA synchronous = FULL");
      if (this.db.prepare("PRAGMA user_version").get()?.user_version === 1) {
        // Existing Sarvam claims retain the singleton slot when upgrading.
        this.db.exec("BEGIN IMMEDIATE");
        this.db.exec("ALTER TABLE attempts ADD COLUMN provider TEXT NOT NULL DEFAULT 'sarvam'");
        this.db.exec("ALTER TABLE attempts ADD COLUMN task_id TEXT");
        this.db.exec("ALTER TABLE attempts ADD COLUMN agent_id TEXT");
        this.db.exec("PRAGMA user_version = 2");
        this.db.exec("COMMIT");
      }
      if (this.db.prepare("PRAGMA user_version").get()?.user_version !== 2 ||
          this.db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok")
        throw new Error("Unusable store");
      this.db.prepare("SELECT id FROM attempts LEFT JOIN quarantine ON attempt=id LIMIT 1").get();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close() { this.db.close(); }

  unused() { return !this.db.prepare("SELECT slot FROM attempts").get(); }

  reserve(call: ApprovedCall, now: number, bolnaAgent?: string) {
    const id = crypto.randomUUID();
    const key = hash(JSON.stringify([call.owner, call.task, call.revision, call.contactId]));
    // One autocommitted INSERT is both the deduplication claim and the entire pilot budget.
    // A crash at any subsequent point leaves a non-retryable reconciliation record.
    this.db.prepare("INSERT INTO attempts(slot,id,dispatch_key,owner_hash,operator_hash,approval_hash," +
      "revision,expires_ms,created_ms,state,task_id,provider,agent_id) VALUES(1,?,?,?,?,?,?,?,?,'reconcile',?,?,?)")
      .run(id, key, hash(call.owner), hash(call.operator), hash(JSON.stringify(call)), call.revision, call.expires, now,
        call.task, bolnaAgent ? "bolna" : "sarvam", bolnaAgent ?? null);
    return id;
  }

  finish(id: string, state: Exclude<DispatchState,"reconcile"> | "blocked", providerId: string | null = null) {
    const result = this.db.prepare("UPDATE attempts SET state=?,provider_id=? WHERE id=? AND state='reconcile'")
      .run(state, providerId, id);
    if (result.changes !== 1) throw new Error("Attempt unavailable");
  }

  ownsExecution(owner: string, operator: string, agent: string, executionId: string) {
    return !!this.db.prepare("SELECT task_id FROM attempts WHERE provider='bolna' AND state='submitted' " +
      "AND provider_id=? AND owner_hash=? AND operator_hash=? AND agent_id=? AND task_id IS NOT NULL")
      .get(executionId, hash(owner), hash(operator), agent);
  }

  quarantine(event: Callback, now: number) {
    // Unsigned observations never set a trusted status or bind an unknown provider ID.
    const result = this.db.prepare("INSERT INTO quarantine(attempt,received_ms,reported_id_hash,outcome,answers) " +
      "SELECT id,?,?,?,? FROM attempts WHERE provider='sarvam' AND id=? AND created_ms<=? AND created_ms>? " +
      "AND ((state='submitted' AND provider_id=?) OR (state='reconcile' AND provider_id IS NULL)) " +
      "ON CONFLICT(attempt) DO NOTHING")
      .run(now, hash(event.providerId), event.status, JSON.stringify(event.answers), event.correlation,
        now, now - 3600000, event.providerId);
    return result.changes === 1;
  }

  // Local operator only. No contact, session, free text or credential is returned.
  inspect() {
    return this.db.prepare("SELECT id,task_id,provider,revision,created_ms,expires_ms,state,provider_id,received_ms," +
      "reported_id_hash,outcome AS unverified_outcome,answers AS unverified_answers " +
      "FROM attempts LEFT JOIN quarantine ON attempt=id").get();
  }
}
