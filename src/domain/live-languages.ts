import type { Enquiry } from "./enquiry.ts";
import type { Language } from "./speech.ts";
import { copyFor, phraseKey, subjectOf, voiceTurn } from "./voice-turn.ts";

type Copy = {
  questions: Record<Exclude<Enquiry["missingFields"][number],"detail">,string>;
  confirm:string; change:string; retry:string; more:string;
  price:string; availability:string; details:string; required:string; preferred:string;
  before:string; after:string; at:string; between:string;
};

const regional = {
  "bn-IN":{
    questions:{subject:"কী বিষয়ে জানতে চান?",model:"কোন মডেল?",area:"কোন শহর বা এলাকায়?",conflict:"কত টাকার মধ্যে?",date:"কোন তারিখে?",time:"কটা নাগাদ, সকাল না সন্ধ্যা?",duration:"কতক্ষণ কোর্ট লাগবে?"},
    confirm:"ঠিক বুঝেছি?",change:"কী বদলাতে চান?",retry:"আর একবার বলবেন?",more:"পর্দায় সব তথ্য দেখে নিন।",
    price:"দাম",availability:"পাওয়া যাবে কি না",details:"তথ্য",required:"শর্ত",preferred:"পছন্দ",
    before:"$1 এর আগে",after:"$1 এর পরে",at:"$1 টায়",between:"$1 থেকে $2",
  },
  "gu-IN":{
    questions:{subject:"શેના વિશે પૂછવું છે?",model:"કયું મોડેલ?",area:"કયા શહેર કે વિસ્તારમાં?",conflict:"કેટલા રૂપિયા સુધી?",date:"કઈ તારીખે?",time:"કેટલા વાગ્યે, સવારે કે સાંજે?",duration:"કેટલા સમય માટે કોર્ટ જોઈએ છે?"},
    confirm:"હું બરાબર સમજી?",change:"શું બદલવું છે?",retry:"ફરી કહેશો?",more:"સ્ક્રીન પર વિગતો તપાસો.",
    price:"કિંમત",availability:"ઉપલબ્ધતા",details:"માહિતી",required:"શરત",preferred:"પસંદગી",
    before:"$1 પહેલાં",after:"$1 પછી",at:"$1 વાગ્યે",between:"$1 થી $2",
  },
  "kn-IN":{
    questions:{subject:"ಯಾವ ವಿಷಯದ ಬಗ್ಗೆ ಕೇಳಲಿ?",model:"ಯಾವ ಮಾದರಿ?",area:"ಯಾವ ಊರು ಅಥವಾ ಪ್ರದೇಶ?",conflict:"ಎಷ್ಟು ರೂಪಾಯಿಯವರೆಗೆ?",date:"ಯಾವ ದಿನಾಂಕ?",time:"ಎಷ್ಟು ಗಂಟೆಗೆ, ಬೆಳಿಗ್ಗೆ ಅಥವಾ ಸಂಜೆ?",duration:"ಕೋರ್ಟ್ ಎಷ್ಟು ಹೊತ್ತು ಬೇಕು?"},
    confirm:"ನಾನು ಸರಿಯಾಗಿ ಅರ್ಥಮಾಡಿಕೊಂಡೆನಾ?",change:"ಏನು ಬದಲಾಯಿಸಬೇಕು?",retry:"ಮತ್ತೊಮ್ಮೆ ಹೇಳುತ್ತೀರಾ?",more:"ಪರದೆಯ ಮೇಲೆ ವಿವರಗಳನ್ನು ನೋಡಿ.",
    price:"ಬೆಲೆ",availability:"ಲಭ್ಯತೆ",details:"ಮಾಹಿತಿ",required:"ಷರತ್ತು",preferred:"ಆದ್ಯತೆ",
    before:"$1 ಮೊದಲು",after:"$1 ನಂತರ",at:"$1 ಗಂಟೆಗೆ",between:"$1 ರಿಂದ $2 ವರೆಗೆ",
  },
  "ml-IN":{
    questions:{subject:"എന്തിനെക്കുറിച്ചാണ് ചോദിക്കേണ്ടത്?",model:"ഏത് മോഡൽ?",area:"ഏത് നഗരത്തിൽ അല്ലെങ്കിൽ സ്ഥലത്ത്?",conflict:"എത്ര രൂപ വരെ?",date:"ഏത് തീയതിയിൽ?",time:"എത്ര മണിക്ക്, രാവിലെയോ വൈകിട്ടോ?",duration:"എത്ര നേരത്തേക്ക് കോർട്ട് വേണം?"},
    confirm:"ഞാൻ ശരിയായി മനസ്സിലാക്കിയോ?",change:"എന്താണ് മാറ്റേണ്ടത്?",retry:"ഒന്നുകൂടി പറയാമോ?",more:"സ്ക്രീനിൽ വിവരങ്ങൾ പരിശോധിക്കുക.",
    price:"വില",availability:"ലഭ്യത",details:"വിവരങ്ങൾ",required:"നിബന്ധന",preferred:"മുൻഗണന",
    before:"$1 ന് മുമ്പ്",after:"$1 ന് ശേഷം",at:"$1 മണിക്ക്",between:"$1 മുതൽ $2 വരെ",
  },
  "od-IN":{
    questions:{subject:"କେଉଁ ବିଷୟରେ ପଚାରିବି?",model:"କେଉଁ ମଡେଲ୍?",area:"କେଉଁ ସହର ବା ଅଞ୍ଚଳରେ?",conflict:"କେତେ ଟଙ୍କା ଭିତରେ?",date:"କେଉଁ ତାରିଖରେ?",time:"କେତେ ବେଳେ, ସକାଳେ ନା ସନ୍ଧ୍ୟାରେ?",duration:"କେତେ ସମୟ ପାଇଁ କୋର୍ଟ ଦରକାର?"},
    confirm:"ମୁଁ ଠିକ୍ ବୁଝିଲି ତ?",change:"କଣ ବଦଳାଇବାକୁ ଚାହାନ୍ତି?",retry:"ଆଉ ଥରେ କହିବେ?",more:"ସ୍କ୍ରିନରେ ବିବରଣୀ ଦେଖନ୍ତୁ।",
    price:"ଦାମ",availability:"ଉପଲବ୍ଧତା",details:"ତଥ୍ୟ",required:"ସର୍ତ୍ତ",preferred:"ପସନ୍ଦ",
    before:"$1 ପୂର୍ବରୁ",after:"$1 ପରେ",at:"$1 ରେ",between:"$1 ରୁ $2",
  },
  "pa-IN":{
    questions:{subject:"ਕਿਸ ਬਾਰੇ ਪੁੱਛਾਂ?",model:"ਕਿਹੜਾ ਮਾਡਲ?",area:"ਕਿਹੜੇ ਸ਼ਹਿਰ ਜਾਂ ਇਲਾਕੇ ਵਿੱਚ?",conflict:"ਕਿੰਨੇ ਰੁਪਏ ਤੱਕ?",date:"ਕਿਹੜੀ ਤਾਰੀਖ਼ ਨੂੰ?",time:"ਕਿੰਨੇ ਵਜੇ, ਸਵੇਰੇ ਜਾਂ ਸ਼ਾਮ?",duration:"ਕਿੰਨੇ ਸਮੇਂ ਲਈ ਕੋਰਟ ਚਾਹੀਦਾ ਹੈ?"},
    confirm:"ਕੀ ਮੈਂ ਠੀਕ ਸਮਝੀ?",change:"ਕੀ ਬਦਲਣਾ ਹੈ?",retry:"ਦੁਬਾਰਾ ਦੱਸੋਗੇ?",more:"ਸਕ੍ਰੀਨ ਉੱਤੇ ਵੇਰਵੇ ਵੇਖੋ।",
    price:"ਕੀਮਤ",availability:"ਉਪਲਬਧਤਾ",details:"ਜਾਣਕਾਰੀ",required:"ਸ਼ਰਤ",preferred:"ਪਸੰਦ",
    before:"$1 ਤੋਂ ਪਹਿਲਾਂ",after:"$1 ਤੋਂ ਬਾਅਦ",at:"$1 ਵਜੇ",between:"$1 ਤੋਂ $2 ਤੱਕ",
  },
  "ta-IN":{
    questions:{subject:"எதைப் பற்றி விசாரிக்க வேண்டும்?",model:"எந்த மாடல்?",area:"எந்த ஊர் அல்லது பகுதியில்?",conflict:"எத்தனை ரூபாய் வரை?",date:"எந்த தேதியில்?",time:"எத்தனை மணிக்கு, காலையா மாலையா?",duration:"எவ்வளவு நேரம் கோர்ட் வேண்டும்?"},
    confirm:"நான் சரியாகப் புரிந்துகொண்டேனா?",change:"எதை மாற்ற வேண்டும்?",retry:"மீண்டும் சொல்ல முடியுமா?",more:"திரையில் விவரங்களைப் பாருங்கள்.",
    price:"விலை",availability:"கிடைக்குமா",details:"விவரங்கள்",required:"நிபந்தனை",preferred:"விருப்பம்",
    before:"$1 க்கு முன்",after:"$1 க்குப் பின்",at:"$1 மணிக்கு",between:"$1 முதல் $2 வரை",
  },
  "te-IN":{
    questions:{subject:"దేని గురించి అడగాలి?",model:"ఏ మోడల్?",area:"ఏ నగరం లేదా ప్రాంతంలో?",conflict:"ఎన్ని రూపాయల వరకు?",date:"ఏ తేదీన?",time:"ఎన్ని గంటలకు, ఉదయమా సాయంత్రమా?",duration:"కోర్టు ఎంతసేపు కావాలి?"},
    confirm:"నేను సరిగ్గా అర్థం చేసుకున్నానా?",change:"ఏం మార్చాలి?",retry:"మళ్లీ చెప్పగలరా?",more:"తెరపై వివరాలు చూడండి.",
    price:"ధర",availability:"లభ్యత",details:"వివరాలు",required:"షరతు",preferred:"ప్రాధాన్యత",
    before:"$1 ముందు",after:"$1 తర్వాత",at:"$1 గంటలకు",between:"$1 నుంచి $2 వరకు",
  },
} satisfies Record<string,Copy>;

export type LiveLanguage = Language | keyof typeof regional;

const names = new Map<string, LiveLanguage>([
  ["english","en-IN"],["अंग्रेजी","en-IN"],["अंग्रेज़ी","en-IN"],["इंग्लिश","en-IN"],
  ["hindi","hi-IN"],["हिंदी","hi-IN"],["हिन्दी","hi-IN"],
  ["marathi","mr-IN"],["मराठी","mr-IN"],["मराठीत","mr-IN"],["मराठीमध्ये","mr-IN"],
  ["bengali","bn-IN"],["bangla","bn-IN"],["বাংলা","bn-IN"],["বাংলায়","bn-IN"],
  ["gujarati","gu-IN"],["ગુજરાતી","gu-IN"],["ગુજરાતીમાં","gu-IN"],
  ["kannada","kn-IN"],["ಕನ್ನಡ","kn-IN"],["ಕನ್ನಡದಲ್ಲಿ","kn-IN"],
  ["malayalam","ml-IN"],["മലയാളം","ml-IN"],["മലയാളത്തിൽ","ml-IN"],
  ["odia","od-IN"],["oriya","od-IN"],["ଓଡ଼ିଆ","od-IN"],["ଓଡ଼ିଆରେ","od-IN"],
  ["punjabi","pa-IN"],["ਪੰਜਾਬੀ","pa-IN"],["tamil","ta-IN"],["தமிழ்","ta-IN"],["தமிழில்","ta-IN"],
  ["telugu","te-IN"],["తెలుగు","te-IN"],["తెలుగులో","te-IN"],
].map(([name,code])=>[name.normalize("NFC"),code as LiveLanguage]));

// Only whole conversational requests count. A business, summary or product
// mentioning a language must still go through the enquiry planner.
export function requestedLanguage(text:string):LiveLanguage|undefined {
  const tokens = text.normalize("NFC").toLowerCase().replace(/[.,!?।،]+/gu," ").trim().split(/\s+/u);
  const index = tokens.findIndex(token=>names.has(token));
  if (index<0) return;
  const language = names.get(tokens[index]);
  tokens[index] = "@";
  const phrase = tokens.join(" ").replace(/^(?:hey )?(?:tofu|टोफू) /u,"")
    .replace(/^(?:please|plz|कृपया) /u,"").replace(/ (?:please|plz|ना|na)$/u,"");
  const english = phrase.replace(/^(?:(?:can|could|will|would|do) (?:we|you)|let's|i want to) /u,"")
    .replace(/^please /u,"");
  if (phrase==="@" || /^(?:talk|speak|chat|reply|respond|continue|switch)(?: to me)?(?: in| to)? @$/u.test(english))
    return language;

  const request = phrase.replace(/^(?:kya|क्या) /u,"")
    .replace(/^(?:hum|ham|aap|tum|हम|आप|तुम|आपण) /u,"")
    .replace(/^@ (?:me|mein|mai|main|में|मे|madhe|मध्ये|ਵਿੱਚ) /u,"@ ")
    .replace(/ (?:kya|क्या)$/u,"")
    .replace(/ (?:hai|hain|ho|है|हैं|हो)$/u,"")
    .replace(/ (?:sakte|sakti|सकते|सकती)$/u,"");
  if (/^@ (?:baat|bat|बात|बातें|talk|speak) (?:kar|कर|karo|kare|karein|kijiye|करो|करें|कीजिए)$/u.test(request))
    return language;
  if (/^@ (?:bolo|boliye|bol|बोलो|बोलिए|बोल|बोला|बोलूया|बोलू शकतो का|बोलू शकता का|বলুন|બોલો|ಮಾತನಾಡಿ|സംസാരിക്കൂ|କୁହନ୍ତୁ|ਬੋਲੋ|பேசுங்கள்|మాట్లాడండి)$/u.test(request))
    return language;
}

export const languageAcknowledgement:Record<LiveLanguage,string> = {
  "hi-IN":"हाँ, बिल्कुल! हम हिंदी में बात कर सकते हैं।",
  "mr-IN":"हो, नक्की! आपण मराठीत बोलूया.",
  "en-IN":"Of course! Let's speak in English.",
  "bn-IN":"নিশ্চয়ই! বাংলায় কথা বলি।",
  "gu-IN":"હા, ચોક્કસ! આપણે ગુજરાતીમાં વાત કરીએ.",
  "kn-IN":"ಖಂಡಿತ! ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡೋಣ.",
  "ml-IN":"തീർച്ചയായും! മലയാളത്തിൽ സംസാരിക്കാം.",
  "od-IN":"ନିଶ୍ଚୟ! ଆମେ ଓଡ଼ିଆରେ କଥା ହେବା।",
  "pa-IN":"ਜੀ ਹਾਂ! ਆਪਾਂ ਪੰਜਾਬੀ ਵਿੱਚ ਗੱਲ ਕਰੀਏ।",
  "ta-IN":"நிச்சயமாக! தமிழில் பேசலாம்.",
  "te-IN":"తప్పకుండా! తెలుగులో మాట్లాడుకుందాం.",
};
export function replyLanguage(text:string,detected:string|null,previous:LiveLanguage):LiveLanguage {
  // A numeric answer has no reliable spoken-language signal of its own.
  if (/^(?:₹|rs\.?|inr)?\s*[\d,]+(?:\.\d+)?[.!?]?$/iu.test(text.trim())) return previous;
  // A recognizer can attach the previous turn's language to a clear
  // English sentence. Names and product codes alone are weak evidence.
  const englishSentence=/\b(?:can|could|would|will|do|did|are)\s+(?:you|we|i|they|there)\b|\b(?:i|we)\s+(?:want|need|would|am|are|have|like)\b|\b(?:find|show|get|tell|help)\s+(?:me|us|a|an|the)\b|\b(?:what|where|when|how|which)\s+(?:is|are|do|can|much|many|does|time)\b/i;
  // Romanized Hindi/Marathi can arrive labelled English in code-mixed turns.
  if (/\b(?:mala|ahe|aahe|pahije|kon ahes|kiti|kay)\b/i.test(text) ||
      /आहे|पाहिजे|मला|कोण|किती|काय/.test(text)) return "mr-IN";
  if (/\b(?:kaun|kon|kya|kaise|mujhe|chahiye|bolo|batao|hai|hain|hoon)\b/i.test(text) ||
      /कौन|क्या|मुझे|चाहिए|है|हो तुम/.test(text)) return "hi-IN";
  if (!/[^\p{Script=Latin}\p{N}\p{P}\p{Z}\p{S}\s]/u.test(text) && englishSentence.test(text)) return "en-IN";
  if (detected && Object.hasOwn(regional,detected)) return detected as keyof typeof regional;
  if (detected==="hi-IN" || detected==="mr-IN") return detected;
  if (/[\u0900-\u097f]/u.test(text)) return previous==="mr-IN"?"mr-IN":"hi-IN";
  if (detected==="en-IN" && text.trim().split(/\s+/).length>1) return detected;
  return previous;
}

export function introduction(text:string,language:LiveLanguage) {
  const normalized=text.toLowerCase().replace(/[,.!?।\s]+/gu," ").trim();
  const input=normalized.replace(/^(?:namaste|नमस्ते|नमस्कार|hi|hello|हेलो|hey)(?: |$)/u,"")
    .replace(/^(?:tofu|टोफू)(?: |$)/u,"").replace(/ (?:tofu|टोफू)$/u,"");
  const hello=!!normalized && !input;
  const help=/^(?:what (?:all )?can you (?:do|help with)(?: for me)?|how can you help(?: me)?)$/u.test(input)
    || /^(?:(?:aap |tum )?kya kar sakt[aei] (?:ho|hain)|(?:आप |तुम )?क्या कर सकत[ीे] (?:हो|हैं))$/u.test(input)
    || /^(?:तू काय करू शकतेस|तुम्ही काय करू शकता|tu kay karu shaktes|tumhi kay karu shakta)$/u.test(input);
  const identity = /^(?:who are you|what is your name|what's your name|तू कोण आहेस|तुम्ही कोण आहात|tu kon ahes|tumhi kon ahat)$/u.test(input)
    || /^(?:(?:aap|tum|tu|tofu|आप|तुम|तू|टोफू) )?(?:kon|kaun|कौन|कोन) (?:ho|hai|hain|हो|है|हैं)$/u.test(input);
  if (hello) return regionalCopy(language)?.questions.subject ?? copyFor(language as Language).questions.subject;
  if (identity || (help && !regionalCopy(language))) {
    if (language==="mr-IN") return "मी टोफू आहे. मी किंमत किंवा उपलब्धता विचारू शकते. काय विचारायचं आहे?";
    if (language==="hi-IN") return "मैं टोफू हूँ। मैं कीमत या उपलब्धता पूछ सकती हूँ। आपको क्या पता करना है?";
    const local = regionalCopy(language);
    if (local) return "Tofu. "+local.questions.subject;
    return "I'm Tofu. I can help you check prices, opening hours and availability. What would you like to find out?";
  }
  const person = text.trim().match(/^([\p{L}\p{M}.'-]+)\s+(?:kon|kaun|कौन|कोन)\s+(?:hai|है|हैं)[?.!।]*$/iu);
  if (language==="hi-IN" && person) return "आप किस "+person[1]+" की बात कर रहे हैं?";
}
export function regionalCopy(language:LiveLanguage) {
  return language==="en-IN" || language==="hi-IN" || language==="mr-IN" ? undefined : regional[language];
}

export function alreadyAnswered(plan:Enquiry,language:LiveLanguage,question:string) {
  const {questions}=regionalCopy(language) ?? copyFor(language as Language);
  const key=phraseKey(question);
  return (!!plan.subject && key===phraseKey(questions.subject)) ||
    (!!plan.area && key===phraseKey(questions.area));
}

export function livePrompt(plan:Enquiry,language:LiveLanguage) {
  const field=plan.missingFields[0];
  if (field) {
    const copy=regionalCopy(language) ?? copyFor(language as Language);
    if (field==="subject" && plan.mandatory.some(value=>/^(membership|मेंबरशिप|सदस्यता)$/iu.test(value))) {
      const question=language==="hi-IN" ? "किसकी मेंबरशिप चाहिए?" :
        language==="mr-IN" ? "कशाची मेंबरशिप हवी आहे?" :
        language==="en-IN" ? "What kind of membership?" : copy.questions.subject;
      return {text:question,speech:question};
    }
    // Only read the actual question, even if the model prepends an introduction.
    const question=field==="detail"
      ? plan.clarification?.split(/[।!]|\.\s+/u).at(-1)?.trim() || copy.questions.subject
      : copy.questions[field];
    return {text:question,speech:question};
  }
  if (language==="en-IN" || language==="hi-IN" || language==="mr-IN") {
    return voiceTurn(plan,language);
  }
  const c = regional[language];
  const w = plan.timeWindow;
  const time = w && c[w.relation].replace("$1",w.from ?? w.until ?? "").replace("$2",w.until ?? "");
  const date = plan.date && new Intl.DateTimeFormat(language==="od-IN"?"or-IN":language,
    {dateStyle:"long",timeZone:"UTC"}).format(new Date(plan.date+"T00:00:00Z"));
  const question = c.confirm;
  const summary = [plan.area,subjectOf(plan),plan.subject && c[plan.intent],date,time,
    plan.mandatory.length && c.required+" · "+plan.mandatory.join(", "),
    plan.preferences.length && c.preferred+" · "+plan.preferences.join(", ")].filter(Boolean).join(", ");
  const text = (summary ? summary+". " : "")+question;
  return {text,speech:text.length<=300?text:c.more+" "+question};
}
