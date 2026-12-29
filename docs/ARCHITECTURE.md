# Tofu architecture

Tofu turns a spoken or typed request into a set of questions for a business. You can correct the plan before deciding whether to run a simulation or approve a test call.

## How a request moves through Tofu

```mermaid
flowchart TD
    A[Speak or type] --> B[Tofu drafts an enquiry]
    B --> C{Enough information?}
    C -->|No| D[Ask one question]
    D --> B
    C -->|Yes| E[Read back the plan]
    E -->|Correction| B
    E -->|Confirmed| F[Review contacts and questions]
    F --> G[Run simulation]
    F -->|Operator approval| H[Call the verified test number]
    G --> I[Show results]
    H --> I
```

## Voice and planning

The Next.js website runs on Vercel. When you start a voice session, LiveKit connects your microphone to a Python agent running on LiveKit Cloud. You can interrupt Tofu to add a detail or correct something it heard. Typed requests go straight to the planner.

| Sarvam model | Role |
| --- | --- |
| Saaras v4 | Converts speech into text, including mixed-language requests. |
| Sarvam 105B | Turns typed requests into structured plans. |
| Sarvam 105B Conversations | Interprets spoken requests, follow-up answers and corrections. |
| Bulbul v3 | Reads questions, confirmations and summaries aloud. |

The planner keeps track of the service, area, budget, timing and preferences. It separates details you need to provide from questions the business can answer. If you ask about opening hours, Tofu can ask the business directly. If you want availability at a specific time, it may need to clarify the date or whether you mean AM or PM.

The server validates the plan with Zod. If validation fails, you can correct the request without starting over.

## Review and approval

Saying **yes** opens the review screen. You can check the recipients, exact questions, information Tofu may share and call limit. Changing the plan or recipients requires fresh approval.

- **Public demo** uses fictional businesses and simulated replies. It works without API keys.
- **Private pilot** lets a signed-in operator approve one real call to the configured test number. The server checks consent, eligibility and the remaining call budget before dialing. Tofu cannot make bookings or payments.

## Calls and results

In the hosted pilot, Supabase records the attempt before Bolna places the call. A unique dispatch key prevents repeated clicks from starting another call. If the provider times out, Tofu leaves the attempt for review and never redials automatically.

The results screen shows the call status, summary and any answers Bolna could extract. Missing answers stay visible so you know what still needs checking.

## Project structure

| Folder | Contents |
| --- | --- |
| [src/app](../src/app) | Website pages and server API routes |
| [src/components](../src/components) | Voice, review and results screens |
| [src/domain](../src/domain) | Planning, validation and approval rules |
| [src/server](../src/server) | Provider connections and server-side access checks |
| [agent](../agent) | LiveKit voice agent |
| [supabase/migrations](../supabase/migrations) | Database setup for the hosted pilot |
| [tests](../tests) | Offline provider tests and browser checks |

See the [README](../README.md) to run the demo. Configuration names are listed in [.env.example](../.env.example). Keep credentials on the server.
