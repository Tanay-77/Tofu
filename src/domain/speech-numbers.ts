const small = ["zero","one","two","three","four","five","six","seven","eight","nine",
  "ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"];
const tens = ["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];
const scales = [[10_000_000,"crore"],[100_000,"lakh"],[1_000,"thousand"],[100,"hundred"]] as const;

function words(n:number):string {
  if (n<20) return small[n];
  for (const [unit,name] of scales) {
    if (n>=unit) return words(Math.floor(n/unit))+" "+name+(n%unit ? " "+words(n%unit) : "");
  }
  return tens[Math.floor(n/10)]+(n%10 ? " "+small[n%10] : "");
}

// Only change the synthesis copy. Skip IDs, times, dates and malformed groups.
const spokenNumber=/(?<![\p{L}\p{M}\d_:+/#-]|\d[.,])(?:(₹|INR\b|Rs\.?)\s*)?(\d{1,2}(?:,\d{2})+,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\p{L}\p{M}\d_:/-]|[.,]\d)/giu;

export function speechNumbers(text:string,language:string) {
  if (language!=="en-IN") return text;
  const spoken=text.replace(spokenNumber,(raw,currency,integer:string,fraction:string|undefined,offset:number)=>{
    const digits=integer.replaceAll(",","");
    if (digits.length>9 || /^0\d/.test(digits)) return raw;
    if (!currency && (fraction || /\b(?:model|serial|code|id|number)\s+$/i.test(text.slice(0,offset)))) return raw;
    const amount=Number(digits);
    if (!currency) return words(amount);
    const paise=Number(fraction?.padEnd(2,"0") ?? "0");
    return words(amount)+(amount===1 ? " rupee" : " rupees")+
      (paise ? " and "+words(paise)+(paise===1 ? " paisa" : " paise") : "");
  });
  // Preserve the complete readback if expansion would exceed the voice contract.
  return spoken.length<=300 ? spoken : text;
}
