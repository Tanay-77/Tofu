// Only skip a product noun directly between an explicit brand and model.
export function productPhrasing(text:string) {
  return text.replace(/\b(Epson|Canon|HP|Brother|Sony|Samsung|Dell)\s+(printer|laptop|phone|camera|monitor|प्रिंटर)\s+([A-Za-z][\w-]*\d{3,}[\w-]*)\b/gi,
    "$1 $3 $2");
}

// A spoken possessive can separate a brand and model. Preserve both exact tokens.
export function productModel(text: string) {
  const linked = text.match(/\b([A-Za-z][\w-]*)\s+(?:ka|ki|ke|का|की|के|चा|ची|चे)\s+([A-Za-z][\w-]*\d{3,}[\w-]*)\b/i);
  if (linked) return linked[1] + " " + linked[2];
  return productPhrasing(text).match(/\b(?:Epson|Canon|HP|Brother|Sony|Samsung|Dell)\s+[\w-]*\d[\w-]*|\b[A-Za-z]+-?\d{3,}[\w-]*/i)?.[0];
}
