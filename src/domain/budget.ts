// Only match complete integer amounts. Never turn a decimal, model number
// or phone number into a price, or silently change a strict limit.
const bound=/(?<![\p{L}\p{N}])(?:(under|below|less than|over|above|more than|at most|at least|up to)\s+)?(?:(₹|rs\.?|inr)\s*)?(\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d+)(?![\p{L}\p{N}]|[.,]\d)/giu;

function limits(text:string) {
  return [...text.matchAll(bound)].filter(match=>match[1] || match[2]);
}

function comparison(value:string) {
  return value.toLowerCase().replace(/^(below|less than)$/,"under").replace(/^(above|more than)$/,"over");
}

export function groundedConstraint(value:string,evidence:string[]) {
  const [candidate]=limits(value);
  if (candidate?.[0]===value) {
    const matches=evidence.flatMap(limits).filter(source=>
      source[3].replaceAll(",","")===candidate[3].replaceAll(",","") &&
      (!candidate[1] || source[1] && comparison(candidate[1])===comparison(source[1])) &&
      (!candidate[2] || source[2]));
    const unique=new Set(matches.map(match=>match[0]));
    if (unique.size===1) return matches[0][0];
  } else if (evidence.some(text=>text.includes(value))) return value;
  throw new Error("Missing constraint evidence");
}

// Validate the rest of the question with the usual text-only rules.
// The actual amount must also match the reviewed constraints at review().
export function withoutBudget(question:string) {
  // Leave long digit strings and unrelated numbers for the text check to reject.
  return question.replace(bound,(phrase,comparison,currency,amount:string)=>
    comparison && currency && amount.replaceAll(",","").length<=7 ? "budget" : phrase);
}

export function groundedQuestion(question:string,constraints:string[]) {
  return question.replace(bound,phrase=>groundedConstraint(phrase,constraints));
}
