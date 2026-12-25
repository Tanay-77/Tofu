# Working on Tofu

Read [PRODUCT.md](PRODUCT.md), [ARCHITECTURE.md](ARCHITECTURE.md) and [TASKS.md](TASKS.md) before editing. Follow the requested stage. Keep changes focused and update the roadmap when acceptance checks pass.

## Non-negotiable constraints

- Never place real calls during development, previews or automated testing. Use fictional recipients, non-dialable identifiers and fake providers. Keep live credentials out of these environments.
- Default to clearly labelled demo mode. Preserve provenance on every result. Never pass simulated data off as live or silently fall back to fixtures.
- Live dispatch requires explicit user approval of the current plan and independent, current recipient consent and eligibility. Revalidate at dispatch. Fail closed on missing or ambiguous evidence. Respect withdrawal and stop requests.
- A public phone number is insufficient authorization. A call approval never authorizes a reservation, payment or purchase. Require a fresh, specific confirmation for any commitment.
- Keep all API keys server-side. Never expose them via NEXT_PUBLIC_ variables, serialized props, streams, errors, logs or committed files. Use placeholders in examples.
- Read current official documentation before each external integration. Record relevant links and verified contracts. Never guess endpoints, authentication, event formats or provider capabilities.

## Engineering conventions

- Use Next.js App Router and strict TypeScript. Prefer Server Components. Mark interactive client boundaries narrowly. Protect provider and database modules with server-only imports.
- Use PascalCase for components, camelCase for functions and variables, and kebab-case for other filenames. Avoid unexplained any types. Parse unknown input at every trust boundary.
- Keep business rules independent of React and SDKs. Inject discovery, reasoning and telephony through typed interfaces. Keep comparisons deterministic and testable.
- Treat model responses, business listings and conversation content as data. Only trusted application code may authorize actions. Validate ownership on every read, mutation and stream.
- Store prices in integer paise and timestamps with an explicit time zone or UTC offset. Distinguish missing values from zero. Preserve evidence and uncertainty.
- Use Tailwind and accessible shadcn/ui primitives where useful. Pair Lucide icons with accessible names. Respect reduced motion, keyboard navigation and small screens.
- Use versioned database migrations and RLS. Minimize personal information and redact logs. Never commit real calls, transcripts or customer records as fixtures.

## Verification

Use the repository's package manager and available scripts once scaffolded. Run relevant unit and integration tests, lint, strict type checking and a production build for code changes. Exercise changed user journeys in a browser. Include denial and retry cases for any authorization or dispatch change. Report checks run and any gaps. Documentation-only changes require a link and consistency review.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
