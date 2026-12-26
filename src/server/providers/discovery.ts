import "server-only";
import { readFileSync } from "node:fs";
import { scenarios } from "@/demo/scenarios";
import { directory, listings } from "@/domain/discovery";

const names = {
  product: scenarios[0].recipients.map(r => r.name),
  court: scenarios[1].recipients.map(r => r.name),
  gym: scenarios[2].recipients.map(r => r.name),
  housing: ["Mango Courtyard", "Willow Rooms", "Maple House"],
  general: ["Lilac Lane Services", "Hazel Desk", "Cedar Corner"],
};
const areas = ["Jalgaon", "Pune", "Mumbai", "Delhi", "Koramangala", "Bengaluru"];

export const demo = listings("demo", ({ area, category }) => {
  const index = areas.findIndex(a => a.toLowerCase() === area.toLowerCase());
  if (index < 0) return [];
  return names[category].map((name, i) => ({
    id: "demo-" + category + "-" + index + "-" + i, category, area: areas[index],
    name: index === 0 ? name : name + " · " + areas[index],
    language: ["Marathi", "Hindi", "English"][i], updatedAt: "2026-12-26T00:00:00Z",
  }));
});

// The file is provisioned privately outside the application and reread for each check.
export const curated = directory(() => {
  const path = process.env.TOFU_DIRECTORY_FILE;
  return path ? JSON.parse(readFileSync(path, "utf8")) : [];
});
