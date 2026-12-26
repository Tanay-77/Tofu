import type { Business, Outcome, Plan, Requirement } from "../domain/task";

type Scenario = {
  id: string;
  label: string;
  request: string;
  matches: RegExp;
  fields: Requirement[];
  questions: (choice: string) => string[];
  recipients: (Business & { respond: (choice: string) => Outcome })[];
};

function recipient(id: string, name: string, specialty: string,
  respond: (choice: string) => Outcome = () => ({ status: "unanswered" })) {
  return { id: "fiction-" + id, name, specialty, respond };
}

function answer(reply: string, totalPaise: number | null, facts: Record<string, string | null>): Outcome {
  return { status: "answered", answer: { reply, totalPaise, facts } };
}

export const scenarios: Scenario[] = [
  {
    id: "printer", label: "Check stock",
    request: "Find the best price for an Epson L3250 printer in Jalgaon.",
    matches: /^(?:(?:find|check|compare)(?: me)? )?(?:(?:the )?(?:best )?(?:prices?|stock|availability)(?: for| of)? )?(?:an? )?(?:epson(?: l3250)?(?: printer)?|l3250(?: printer)?|printer)(?: in jalgaon)?$/,
    fields: [
      { id: "model", label: "Printer model", value: "Epson L3250", options: ["Epson L3250"] },
      { id: "city", label: "City", value: "Jalgaon", options: ["Jalgaon"] },
      { id: "pickup", label: "When would you like to pick it up?", value: "", options: ["Today", "Tomorrow"] },
    ],
    questions: day => ["Is the Epson L3250 in stock in Jalgaon?",
      "What is the total including GST and how long is the warranty?",
      "Can I pick it up " + day.toLowerCase() + "?"],
    recipients: [
      recipient("ink", "Ink & Iris", "Printer specialist", day =>
        answer("Yes, the L3250 is in stock. ₹12,500 includes GST and a one-year warranty. Collect it " + day.toLowerCase() + ".",
          1250000, { Model: "Epson L3250", Stock: "Available", Warranty: "1 year", Pickup: day, GST: "Included" })),
      recipient("paper", "Paper Kite Tech", "Office equipment", day =>
        answer("We have the L3250 for ₹12,000 before tax with a one-year warranty. Pickup " + day.toLowerCase() + " works. I can’t confirm the final amount.",
          null, { Model: "Epson L3250", Stock: "Available", Warranty: "1 year", Pickup: day, GST: "Extra" })),
      recipient("pixel", "Pixel Orchard", "Electronics store"),
    ],
  },
  {
    id: "court", label: "Find a court",
    request: "Find a badminton court available tomorrow at 7 PM.",
    matches: /^(?:(?:find|check|book)(?: me)? )?(?:a )?badminton court(?: available)?(?: tomorrow at 7 ?pm)?$/,
    fields: [
      { id: "slot", label: "Court time", value: "Tomorrow at 7 PM IST", options: ["Tomorrow at 7 PM IST"] },
      { id: "duration", label: "How much court time do you need?", value: "", options: ["1 hour", "2 hours"] }],
    questions: duration => ["Is an indoor badminton court free tomorrow at 7 PM IST for " + duration + "?",
      "What is the total court fee?", "Are rackets included?"],
    recipients: [
      recipient("shuttle", "Shuttle Grove", "Indoor wood courts", duration =>
        answer("Yes, tomorrow at 7 PM works for " + duration + ". It’s ₹600 per hour including rackets.",
          duration === "1 hour" ? 60000 : 120000, { Slot: "Tomorrow, 7 PM IST", Duration: duration, Rackets: "Included" })),
      recipient("rally", "Rally Nest", "Indoor synthetic courts", duration =>
        answer("We can do " + duration + " tomorrow from 7 PM at ₹550 per hour. I’ll need to check about rackets.",
          duration === "1 hour" ? 55000 : 110000, { Slot: "Tomorrow, 7 PM IST", Duration: duration, Rackets: null })),
      recipient("feather", "Feather Yard", "Indoor sports club"),
    ],
  },
  {
    id: "gym", label: "Explore gyms",
    request: "Find a gym near me that opens before 6 AM.",
    matches: /^(?:find (?:me )?)?(?:a )?gym(?: near me)?(?: under ₹?2,?000 per month)?(?: that opens before 6 ?am)?$/,
    fields: [
      { id: "opens", label: "Weekday opening time", value: "Before 6 AM", options: ["Before 6 AM"] },
      { id: "term", label: "Which membership should I ask about?", value: "", options: ["1 month", "3 months"] }],
    questions: term => ["Do you open before 6 AM on weekdays?", "What is the total for " + term + " including joining fees?",
      "Can I pause the membership?"],
    recipients: [
      recipient("dawn", "Dawn Loop", "Early morning training", term =>
        answer("We open at 5 AM on weekdays. It’s ₹1,800 a month with no joining fee. You can pause for a week.",
          term === "1 month" ? 180000 : 540000, { Opens: "5 AM", Term: term, "Joining fee": "None", Pause: "7 days" })),
      recipient("lift", "Lift Meadow", "Flexible memberships", term =>
        answer("Weekdays start at 5:30 AM. It’s ₹1,650 monthly, no joining fee. I’m unsure about pauses.",
          term === "1 month" ? 165000 : 495000, { Opens: "5:30 AM", Term: term, "Joining fee": "None", Pause: null })),
      recipient("stride", "Stride Lantern", "Strength studio"),
    ],
  },
];

export function matchScenario(request: string) {
  const normalized = request.trim().toLowerCase().replace(/[.?!]+$/, "").replace(/\s+/g, " ");
  return scenarios.find(s => s.matches.test(normalized));
}

export function createPlan(scenario: Scenario, request: string, language: string): Plan {
  return {
    request, language, questions: [],
    requirements: scenario.fields.map(field => {
      const missing = (field.id === "model" && !/l3250/i.test(request)) ||
        (field.id === "city" && !/jalgaon/i.test(request)) ||
        (field.id === "slot" && !/tomorrow/i.test(request)) ||
        (field.id === "opens" && !/before/i.test(request));
      return missing ? { ...field, value: "" } : field;
    }),
    businesses: scenario.recipients.map(({ id, name, specialty }) => ({ id, name, specialty })),
  };
}

export function choice(fields: Requirement[]) {
  return fields.find(field => field.options.length > 1)?.value ?? "";
}
