// A spoken possessive can separate a brand and model. Preserve both exact tokens.
export function productModel(text: string) {
  const linked = text.match(/\b([A-Za-z][\w-]*)\s+(?:ka|ki|ke|का|की|के|चा|ची|चे)\s+([A-Za-z][\w-]*\d{3,}[\w-]*)\b/i);
  if (linked) return linked[1] + " " + linked[2];
  return text.match(/\b(?:Epson|Canon|HP|Brother|Sony|Samsung|Dell)\s+[\w-]*\d[\w-]*|\b[A-Za-z]+-?\d{3,}[\w-]*/i)?.[0];
}
