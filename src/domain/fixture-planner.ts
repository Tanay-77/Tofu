import { productModel } from "./product-mentions.ts";
import type { Extraction } from "./enquiry";

function parseTime(text: string, answering: boolean): Extraction["time"] {
  const normalized = text.toLowerCase()
    .replace(/\bup to \d+ (?:shops|contacts|places|stores)\b/g, "").replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g,
    word => String("zero one two three four five six seven eight nine ten eleven twelve".split(" ").indexOf(word)));
  const part = normalized.match(/morning|evening|afternoon|subah|shaam|सुबह|शाम|सकाळी|संध्याकाळी/)?.[0];
  const hits = [...normalized.matchAll(/(?:^|\s)(?:(after|before|at|from|to|between|and)\s+)?(\d{1,2})(?::(\d\d))?(?:\s*(am|pm|बजे))?(?=$|[\s.,?!])/g)]
    .filter(m => m[1] || m[3] || m[4] || (answering || part) && !/^\s*(hours?|hrs?|minutes?|kg|months?|shops?)/.test(normalized.slice(m.index + m[0].length)));
  if (!hits.length) return part ? "unclear" : null;
  const times = hits.map(([, , h, minute = "00", suffix]) => {
    const hour = Number(h);
    const meridiem = suffix && suffix !== "बजे" ? suffix :
      part ? /morning|subah|सुबह|सकाळी/.test(part) ? "am" : "pm" : null;
    if (hour > 23 || +minute > 59 || (meridiem ? hour > 12 || !hour : hour > 0 && hour <= 12 && !/^\d\d:\d\d$/.test(normalized.trim()))) return null;
    const value = meridiem ? hour % 12 + (meridiem === "pm" ? 12 : 0) : hour;
    return String(value).padStart(2,"0") + ":" + minute;
  });
  const [first, second] = times;
  if (!first || times.length > 2) return "unclear";
  if (times.length === 2) return second && second > first && /to|between|before/.test(normalized)
    ? { relation: "between", from: first, until: second } : "unclear";
  if (hits[0][1] === "before") return { relation: "before", from: null, until: first };
  return { relation: hits[0][1] === "after" ? "after" : "at", from: first, until: null };
}

export function fixture(text: string, field?: string): Extraction {
  const mixed = /\b(kal|subah|hai|kya|chahiye|mein|ka|baje)\b/i.test(text);
  const sourceLanguage = /जिम|उद्या|पाहिजे|जवळ/.test(text) ? "Marathi" :
    /[\u0900-\u097f]/.test(text) ? "Hindi" : mixed ? "Hindi + English" : "English";
  const days = text.toLowerCase().match(/\b(?:today|tomorrow|kal|(?:sun|mon|tues|wednes|thurs|fri|satur)day|\d{4}-\d\d-\d\d)\b|कल|उद्या|आज/g);
  const day = !days ? null : days.length > 1 ? "unclear" :
    /^(kal|कल|उद्या)$/.test(days[0]) ? "tomorrow" : days[0] === "आज" ? "today" : days[0];
  const time = parseTime(text, field === "time");
  const slot = /\bslot|appointment|अपॉइंटमेंट/i.test(text) ||
    (/court|badminton/i.test(text) && !!(day || time || /book|reserve/i.test(text)));
  const locationText = text.replace(/(?:reply|respond|answer) in [\p{L}\p{M}]+/giu, "");
  const area = locationText.match(/\b(?:in|near|around)\s+(?!me\b|the\b|morning|evening)([\p{L}\p{M}.'-]+(?: +(?!(?:at|for|that|under|with|before|after|tomorrow|today|on|from|and|near|please)\b)[\p{L}\p{M}'-]+)*)/iu)?.[1]?.replace(/\.$/,"")
    ?? locationText.match(/\b(Jalgaon|Pune|Mumbai|Delhi|Koramangala|Bengaluru)\s+(?:mein\b|me\b|में(?=\s|[,?.!]|$))/i)?.[1];
  const model = productModel(text);
  const duration = text.match(/\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|minutes?|mins?)\b/i)?.[0] ?? null;
  const membership = text.match(/\b\d+\s*(?:months?|years?)\b/i)?.[0] ?? null;
  const meals = text.match(/(?:with|without) (?:food|meals)/i)?.[0] ?? null;
  const mandatory = text.match(/(?:under|below|over|above|at most|at least)\s*₹?\s*[\d,]+(?:\s*(?:per month|\/month))?|(?:with|without) (?:food|meals)|\b\d+(?:\.\d+)?\s*(?:kg|g|ml|litres?|GB|TB|cm)\b/gi) ?? [];
  const preferences = text.match(/(?:prefer(?:ably)?|ideally)\s+[^,.!?]+/gi) ?? [];
  const responseLanguage = text.match(/(?:reply|respond|answer) in (\w+|हिन्दी|मराठी)/i)?.[1] ?? null;
  const count = text.match(/(?:maximum|max|only|up to)\s+(\d+)\s*(?:shops|stores|contacts|places)/i)?.[1];
  const bare = !day && !time && !duration && !mandatory.length && !responseLanguage && !count && !preferences.length;
  let facts: Extraction["facts"] = null;
  let subject: string | null = null;
  if (/badminton|court/i.test(text) || duration && field === "duration") {
    facts = { category: "court", duration };
    subject = text.match(/badminton(?: court)?|court/i)?.[0] ?? null;
  } else if (/gym|जिम/i.test(text)) {
    facts = { category: "gym", membership };
    subject = text.match(/gym|जिम/i)![0];
  } else if (/\bPG\b|hostel/i.test(text)) {
    facts = { category: "housing", meals };
    subject = text.match(/\bPG\b|hostel/i)![0];
  } else if (model || /printer/i.test(text) || field === "model" && bare) {
    subject = model ?? (field === "model" ? text : text.match(/printer/i)![0]);
    facts = { category: "product", model: model ?? (field === "model" ? text : null) };
  } else if ((!field || field === "subject") && !/^(?:actually|instead)\b/i.test(text)) {
    const candidate = locationText.split(/\s+(?:in|near|tomorrow|today|at|on|after|before|slot|appointment|kal)\b/i)[0]
      .replace(/^(?:(?:find|check|compare|book|reserve|please|a|an|the|for|me)\s+)+/i,"").trim();
    if (candidate && !/^(?:kal|subah|slot|tomorrow|today|appointment|कल|उद्या|when|is there|any|check|available|a$|in |after |before |morning|evening|\d)/i.test(candidate) && !days?.includes(candidate.toLowerCase())) {
      subject = candidate;
      facts = { category: "general", service: subject };
    }
  }
  return {
    sourceLanguage, responseLanguage, day, time, slot, facts, subject,
    area: area ?? (field === "area" && bare && !subject ? text.replace(/^actually,?\s+/i, "") : null),
    maximumContacts: count ? Number(count) : null, mandatory, preferences,
    intent: /price|cheapest|cost|कीमत|भाव|\bbhaa?v\b/i.test(text) ? "price" : slot || /available|stock/i.test(text) ? "availability" : null,
  };
}
