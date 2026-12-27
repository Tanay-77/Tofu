import "server-only";
import { readFileSync } from "node:fs";
import { directory } from "@/domain/discovery";
export { demo } from "@/demo/discovery";

// The file is provisioned privately outside the application and reread for each check.
export const curated = directory(() => {
  const path = process.env.TOFU_DIRECTORY_FILE;
  return path ? JSON.parse(readFileSync(path, "utf8")) : [];
});
