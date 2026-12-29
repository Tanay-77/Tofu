import { prompts, type Brief, type Enquiry } from "./enquiry.ts";
import type { Language } from "./speech.ts";

export type VoiceSession = { language:Language; readAloud:boolean };

const words = {
  "en-IN": {
    questions:prompts, confirm:"Did I get that right?", change:"What should I change?",
    price:"the price of", availability:"availability for", details:"details about",
    required:"Required", preferred:"Preferred", more:"Please check the full details on screen.",
    reply:"Reply", review:"Yes, review", call:"Approve one real call to",
  },
  "hi-IN": {
    questions:{
      subject:"किस चीज़ या सेवा के बारे में पूछना है?", model:"कौन सा मॉडल चाहिए?",
      conflict:"कितना बजट रखूँ?", date:"किस तारीख के लिए पूछूँ?",
      time:"कितने बजे, सुबह या शाम?", area:"किस शहर या इलाके में?", duration:"कितनी देर के लिए कोर्ट चाहिए?",
    },
    confirm:"क्या मैंने सही समझा?", change:"क्या बदलना है?",
    price:"की कीमत", availability:"की उपलब्धता", details:"की जानकारी",
    required:"ज़रूरी शर्त", preferred:"पसंद", more:"बाकी जानकारी भी स्क्रीन पर जाँच लें।",
    reply:"जवाब दें", review:"हाँ, आगे बढ़ें", call:"एक असली कॉल की मंज़ूरी दें",
  },
  "mr-IN": {
    questions:{
      subject:"कशाबद्दल चौकशी करू?", model:"कोणतं मॉडेल हवं आहे?",
      conflict:"किती बजेट ठेवू?", date:"कोणत्या तारखेसाठी विचारू?",
      time:"किती वाजता, सकाळी की संध्याकाळी?", area:"कोणत्या शहरात किंवा भागात?", duration:"कोर्ट किती वेळासाठी हवा आहे?",
    },
    confirm:"मी बरोबर समजले का?", change:"काय बदलायचं आहे?",
    price:"ची किंमत", availability:"ची उपलब्धता", details:"ची माहिती",
    required:"आवश्यक अट", preferred:"पसंती", more:"उरलेले तपशील स्क्रीनवर तपासा.",
    reply:"उत्तर द्या", review:"हो, पुढे जा", call:"एका प्रत्यक्ष कॉलला परवानगी द्या",
  },
};
export function copyFor(language:Language) { return words[language]; }

export function voiceReply(text:string) {
  const answer = text.trim().toLowerCase().replace(/[.!।,?]+$/u,"").replace(/[,，\s]+/gu," ").trim();
  if (/^(?:yes (?:that's right|that is correct|correct)|(?:हाँ|हां|जी) (?:जी|बिल्कुल|सही है|ठीक है|बिलकुल सही है)|(?:haan|han|ha) (?:sahi hai|bilkul|theek hai)|हो अगदी बरोबर)$/u.test(answer)) return "yes";
  if (/^(হ্যাঁ|હા|ಹೌದು|അതെ|ହଁ|ਹਾਂ|ஆம்|ஆமாம்|అవును)$/u.test(answer)) return "yes";
  if (/^(না|ના|ಇಲ್ಲ|ഇല്ല|ନା|ਨਹੀਂ|இல்லை|కాదు)$/u.test(answer)) return "no";
  if (/^(?:yes|yes please|correct|that's right|haan|han|ha|haan ji|sahi hai|हाँ|हां|जी हाँ|जी हां|सही है|हो|होय|हो बरोबर|बरोबर|ho|hoy|barobar)$/u.test(answer)) return "yes";
  if (/^(?:no|nope|nahi|nahin|नहीं|नही|नाही|नको|change|गलत|चूक)$/u.test(answer)) return "no";
  return "answer";
}

export function subjectOf(b:Brief) {
  const detail = Object.entries(b.facts).find(([key]) => key !== "category")?.[1];
  return [b.subject,detail && !b.subject?.includes(detail) && detail].filter(Boolean).join(" ");
}

export function timingOf(b:Brief, language:Language) {
  const w = b.timeWindow;
  let time = "";
  if (w) {
    const t = w.from ?? w.until;
    if (language==="en-IN") time = w.relation==="between" ? "between "+w.from+" and "+w.until : w.relation+" "+t;
    else if (language==="hi-IN") time = w.relation==="between" ? w.from+" से "+w.until+" के बीच" :
      t + ({before:" से पहले",after:" के बाद",at:" बजे"}[w.relation]);
    else time = w.relation==="between" ? w.from+" ते "+w.until : t + ({before:" च्या आधी",after:" नंतर",at:" वाजता"}[w.relation]);
  }
  const date = b.date && new Intl.DateTimeFormat(language,{dateStyle:"long",timeZone:"UTC"}).format(new Date(b.date+"T00:00:00Z"));
  return [date,time].filter(Boolean).join(", ");
}

export function voiceTurn(plan:Enquiry, language:Language) {
  const c = words[language];
  const membership=plan.facts.category==="gym" && plan.mandatory.find(value=>/^(membership|मेंबरशिप|सदस्यता)$/iu.test(value));
  const subject = [subjectOf(plan),membership].filter(Boolean).join(" ");
  const requirements=plan.mandatory.filter(value=>value!==membership);
  const goal = c[plan.intent];
  const area = plan.area;
  const gymSearch=plan.facts.category==="gym" && /^(?:gyms?|जिम|व्यायामशाळा)$/iu.test(plan.subject ?? "") && plan.intent==="details";
  const intro = gymSearch && area ? [language==="hi-IN" ? "आप "+area+" में "+subject+" ढूँढ रहे हैं और फीस और समय जानना चाहते हैं।" :
    language==="mr-IN" ? "तुम्हाला "+area+" मध्ये "+subject+" शोधून फी आणि वेळा जाणून घ्यायच्या आहेत." :
    "You want to find "+subject+" options in "+area+" and check fees and hours"] :
    language==="hi-IN" ? [area && area+" में", subject && subject+" "+goal+" पूछूँगी।"] :
    language==="mr-IN" ? [area && area+" मध्ये", subject && subject+" "+goal+" विचारेन."] :
    [subject && "I'll check "+goal+" "+subject, area && "in "+area];
  const timing = timingOf(plan,language);
  const field = plan.missingFields[0];
  const question = field==="detail" ? plan.clarification ?? c.questions.subject : c.questions[field] ?? c.confirm;
  const summary = [subject ? intro.filter(Boolean).join(" ") : area,timing,
    requirements.length && c.required+" · "+requirements.join(", "),
    plan.preferences.length && c.preferred+" · "+plan.preferences.join(", ")].filter(Boolean).join(". ").replace(/([।.])\./gu,"$1");
  const text = [summary && summary.replace(/[।.]?$/u,language==="hi-IN"?"।":"."),question].filter(Boolean).join(" ");
  return {text, speech:text.length<=300 ? text : c.more+" "+question};
}
