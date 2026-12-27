import { z } from "zod";
import { business, card } from "./review-contract.ts";
import type { Brief } from "./enquiry.ts";

const instant = z.iso.datetime({ offset: true });
export const participant = business.extend({
  phone: z.e164(),
  verified: z.boolean(),
  optedOut: z.boolean(),
  consent: z.strictObject({
    purpose: z.literal("automated-enquiry"),
    phone: z.e164(), grantedAt: instant, expiresAt: instant,
    withdrawn: z.boolean(), evidenceId: z.string().trim().min(1).max(100),
  }).nullable(),
});
export type Participant = z.infer<typeof participant>;
type Business = z.infer<typeof business>;
export type Candidate = { card: z.infer<typeof card>; record?: Participant };
export type Search = { category: Brief["facts"]["category"]; area: string };
export interface Discovery {
  find(query: Search, now: number): Candidate[];
}
function matches(row: Business, query: Search) {
  return row.category === query.category && row.area.toLowerCase() === query.area.toLowerCase();
}

export function eligible(row: Participant, now: number) {
  const c = row.consent;
  return row.verified && !row.optedOut && !!c && !c.withdrawn &&
    c.phone === row.phone && c.purpose === "automated-enquiry" &&
    Date.parse(c.grantedAt) <= Date.parse(row.updatedAt) && Date.parse(row.updatedAt) <= now &&
    now < Date.parse(c.expiresAt);
}

// Source is assigned by the adapter. Never accept it from a listing.
export function directory(read: () => unknown): Discovery {
  return {
    find(query, now) {
      const rows = z.array(participant).max(5000).parse(read());
      const seen = new Map<string, Participant>();
      const ambiguous = new Set<string>();
      for (const row of rows) {
        for (const key of [row.id, row.phone]) {
          const prior = seen.get(key);
          if (prior && JSON.stringify(prior) !== JSON.stringify(row)) {
            ambiguous.add(prior.id);
            ambiguous.add(row.id);
          }
          seen.set(key, row);
        }
      }
      const results: Candidate[] = [];
      for (const [key, row] of seen) {
        if (key !== row.id || ambiguous.has(row.id) || !matches(row, query)) continue;
        const { id, name, category, area, language, updatedAt } = row;
        results.push({ record: row, card: card.parse({
          id, name, category, area, language, updatedAt, source: "directory",
          masked: "•••• " + row.phone.slice(-4),
          eligibility: row.optedOut || row.consent?.withdrawn ? "opted out" :
            eligible(row, now) ? "eligible" : "unverified",
        }) });
      }
      return results;
    },
  };
}

// An optional search adapter may supply display fields only, never destinations.
export function listings(source: "demo" | "lead", read: (query: Search) => unknown): Discovery {
  return {
    find(query) {
      const unique = new Map<string, Candidate>();
      for (const row of z.array(business).max(200).parse(read(query))) {
        if (!matches(row, query)) continue;
        unique.set(row.id, { card: {
          ...row, source, masked: null, eligibility: source === "demo" ? "simulation only" : "lead only",
        } });
      }
      return [...unique.values()];
    },
  };
}
