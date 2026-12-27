import { AttemptStore, initialize } from "../src/server/attempt-store.ts";

const path = process.env.TOFU_ATTEMPT_DB;
try {
  if (!path) throw new Error();
  if (process.argv[2] === "init") {
    initialize(path);
    console.log("Initialized a new single-attempt database.");
  } else if (process.argv[2] === "status") {
    const store = new AttemptStore(path);
    try {
      console.log("Local pilot record. All webhook observations are unverified.");
      console.log(store.inspect() ?? "Unused");
    } finally { store.close(); }
  } else throw new Error();
} catch {
  console.error("Check the database path, permissions and command. Initialization requires a new file.");
  process.exitCode = 1;
}
