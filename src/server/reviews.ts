import "server-only";
import { z } from "zod";
import { createHash, timingSafeEqual } from "node:crypto";
import { ReviewService, type Access, type TestProvider } from "@/domain/review-service";
import { curated, demo } from "./providers/discovery";
import { directory, type Discovery } from "@/domain/discovery";
import { setup, testContact } from "./test-setup";

const recipients: Discovery = {
  find(query, now) {
    const env = process.env;
    if (!env.TOFU_SETUP_SHA256) return curated.find(query, now);
    const grant = setup.grant(env,now);
    if (!grant) return [];
    const grantedAt = new Date(grant.start).toISOString();
    const phone = env.TOFU_TEST_PHONE;
    return directory(() => [{
      ...query, id:testContact, name:"My verified test phone", language:"Ask first",
      updatedAt:grantedAt, phone, verified:true, optedOut:false,
      consent:{ purpose:"automated-enquiry", phone, grantedAt, evidenceId:grant.evidenceId,
        expiresAt:new Date(grant.end).toISOString(), withdrawn:false },
    }]).find(query,now);
  },
};

// Both review and start route bundles must see the same single-process review tickets.
const processState = globalThis as typeof globalThis & { tofuReviews?: ReviewService };
export const reviews = processState.tofuReviews ??= new ReviewService(demo, recipients);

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

// Manual pilots use the out-of-band session only when self-test setup is absent.
export function accessFor(owner: string, session?: string): Access {
  return {
    owner,
    operator() {
      if (!productionPilot() || !session || !/^[a-f0-9]{64}$/.test(session)) return null;
      if (process.env.TOFU_SETUP_SHA256) return setup.operator(process.env,session,Date.now());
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
