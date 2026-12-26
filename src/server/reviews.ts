import "server-only";
import { z } from "zod";
import { createHash, timingSafeEqual } from "node:crypto";
import { ReviewService, type Access, type TestProvider } from "@/domain/review-service";
import { curated, demo } from "./providers/discovery";

export const reviews = new ReviewService(demo, curated);

const rehearsal: TestProvider = {
  rehearse(input) {
    if (!input.contactId || input.limit !== 1) throw new Error("Invalid rehearsal");
    // Intentionally no transport. Completion is recorded by the review service.
  },
};

function productionPilot() {
  return process.env.NODE_ENV === "production" && !process.env.CI &&
    (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production");
}

// A trusted operator console must provision the expiring session out of band.
// No client-supplied roles, operator IDs, provider flags or public login endpoint.
export function accessFor(owner: string, session?: string): Access {
  return {
    owner,
    operator() {
      if (!productionPilot() || !session || !/^[a-f0-9]{64}$/.test(session)) return null;
      const digest = process.env.TOFU_PILOT_SESSION_SHA256;
      const expiry = z.iso.datetime({ offset:true }).safeParse(process.env.TOFU_PILOT_EXPIRES_AT);
      if (!expiry.success) return null;
      const expires = Date.parse(expiry.data);
      if (!digest || !/^[a-f0-9]{64}$/.test(digest) || !Number.isFinite(expires) || expires <= Date.now()) return null;
      const actual = createHash("sha256").update(session).digest();
      return timingSafeEqual(actual, Buffer.from(digest, "hex")) ? { id: digest, expires } : null;
    },
    provider: () => productionPilot() && process.env.TOFU_TEST_PROVIDER === "rehearsal" ? rehearsal : null,
  };
}
