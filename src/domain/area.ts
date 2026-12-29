// Explicitly supported alternative spellings identify the same place.
// Always show the form found in the user's own words.
const aliases=[["Jalgaon","जलगांव","जलगाँव","जलगाव","जळगाव"]];
function spellings(name:string) {
  return aliases.find(group=>group.some(place=>place.toLowerCase()===name.toLowerCase())) ?? [name];
}

export function demoCity(area:string) {
  return spellings(area.split(",").at(-1)!.trim())[0];
}

// A locality and city may come from different turns. Match each complete
// place name against user input, keeping its spelling and script for review.
export function groundedArea(area:string,evidence:string[],previous?:string|null) {
  const sources=[...evidence,previous ?? ""].map(s=>s.normalize("NFC").replace(/\s+/gu," "));
  const names=new Map<string,string>();
  for (const part of area.split(/[,،，]/u)) {
    const name=part.normalize("NFC").trim().replace(/\s+/gu," ");
    if (!name) throw new Error("Missing area evidence");
    const escaped=spellings(name).map(value=>value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|");
    const pattern=new RegExp("(?<![\\p{L}\\p{M}\\d])("+escaped+")(?:मध्ये|मधील|मध्येच)?(?![\\p{L}\\p{M}\\d])","iu");
    const match=sources.map(source=>pattern.exec(source)?.[1]).find(Boolean);
    if (!match) throw new Error("Missing area evidence");
    names.set(match.toLowerCase(),match);
  }
  return [...names.values()].join(", ");
}
