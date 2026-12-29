import { demoCity } from "../domain/area.ts";
import { scenarios } from "./scenarios.ts";
import { listings } from "../domain/discovery.ts";

const names = {
  product: scenarios[0].recipients.map(r => r.name),
  court: scenarios[1].recipients.map(r => r.name),
  gym: scenarios[2].recipients.map(r => r.name),
  housing: ["Mango Courtyard", "Willow Rooms", "Maple House"],
  general: ["Lilac Lane Services", "Hazel Desk", "Cedar Corner"],
};
const areas = ["Jalgaon", "Pune", "Mumbai", "Delhi", "Koramangala", "Bengaluru"];

export const demo = listings("demo", ({ area, category }) => {
  // Only fictional results use city-wide fixtures for a neighbourhood.
  const query=demoCity(area);
  const index = areas.findIndex(a => a.toLowerCase() === query.toLowerCase());
  if (index < 0) return [];
  return names[category].map((name, i) => ({
    id: "demo-" + category + "-" + index + "-" + i, category, area,
    name: index === 0 ? name : name + " · " + areas[index],
    language: ["Marathi", "Hindi", "English"][i], updatedAt: "2026-12-26T00:00:00Z",
  }));
});

