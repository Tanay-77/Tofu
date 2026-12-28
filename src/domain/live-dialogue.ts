import type { Enquiry, SpokenReply } from "./enquiry.ts";
import { PlanningUnavailable } from "./planning-error.ts";
import type { Language } from "./speech.ts";
import { copyFor, voiceReply } from "./voice-turn.ts";
import { introduction, languageAcknowledgement, livePrompt, regionalCopy, requestedLanguage, type LiveLanguage } from "./live-languages.ts";

const unavailable:Record<LiveLanguage,string> = {
  "en-IN":"I heard you, but planning is unavailable right now. Please try again later.",
  "hi-IN":"मैंने आपकी बात सुन ली है। अभी प्लान बनाने की सेवा उपलब्ध नहीं है। थोड़ी देर बाद कोशिश करें।",
  "mr-IN":"तुमचं बोलणं ऐकलं. सध्या योजना तयार करता येत नाही. थोड्या वेळाने पुन्हा प्रयत्न करा.",
  "bn-IN":"আপনার কথা শুনেছি। এখন পরিকল্পনা করা যাচ্ছে না। একটু পরে চেষ্টা করুন।",
  "gu-IN":"તમારી વાત સાંભળી. અત્યારે યોજના બનાવી શકાતી નથી. થોડી વાર પછી પ્રયત્ન કરો.",
  "kn-IN":"ನಿಮ್ಮ ಮಾತು ಕೇಳಿದೆ. ಈಗ ಯೋಜನೆ ಸಿದ್ಧಪಡಿಸಲು ಆಗುತ್ತಿಲ್ಲ. ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಪ್ರಯತ್ನಿಸಿ.",
  "ml-IN":"നിങ്ങൾ പറഞ്ഞത് കേട്ടു. ഇപ്പോൾ പദ്ധതി തയ്യാറാക്കാൻ കഴിയുന്നില്ല. പിന്നീട് ശ്രമിക്കുക.",
  "od-IN":"ଆପଣଙ୍କ କଥା ଶୁଣିଛି। ଏବେ ଯୋଜନା କରିହେଉନାହିଁ। କିଛି ସମୟ ପରେ ଚେଷ୍ଟା କରନ୍ତୁ।",
  "pa-IN":"ਮੈਂ ਤੁਹਾਡੀ ਗੱਲ ਸੁਣ ਲਈ ਹੈ। ਹੁਣ ਯੋਜਨਾ ਨਹੀਂ ਬਣ ਰਹੀ। ਥੋੜ੍ਹੀ ਦੇਰ ਬਾਅਦ ਕੋਸ਼ਿਸ਼ ਕਰੋ।",
  "ta-IN":"நீங்கள் சொன்னதைக் கேட்டேன். இப்போது திட்டமிட முடியவில்லை. சிறிது நேரம் கழித்து முயற்சிக்கவும்.",
  "te-IN":"మీ మాట విన్నాను. ఇప్పుడు ప్రణాళిక సిద్ధం చేయలేకపోతున్నాను. కాసేపటి తర్వాత ప్రయత్నించండి.",
};

export class LiveDialogue {
  private plan?:Enquiry;
  private correcting = false;
  private retry = false;
  private problem?:PlanningUnavailable;
  private pending = false;
  private finished = false;

  private preferred?:LiveLanguage;
  private current:LiveLanguage;
  get language() { return this.current; }
  private readonly update:(text:string, previous:Enquiry|undefined, language:LiveLanguage)=>Promise<Enquiry|SpokenReply>;

  constructor(language:Language, update:LiveDialogue["update"]) {
    this.current = language;
    this.update = update;
  }

  private converse(speech:string,language:LiveLanguage) {
    if (this.plan && !this.correcting && !this.retry) {
      const follow=livePrompt(this.plan,language);
      const answer=speech.replace(/[^.?!।]*\?$/u,"").trim() || speech;
      if (answer.length+1+follow.speech.length<=300)
        return {text:answer+" "+follow.text,speech:answer+" "+follow.speech};
      // Don't let a yes after an aside confirm an unheard readback.
      if (!this.plan.missingFields.length) this.correcting=true;
    }
    return {text:speech,speech};
  }

  async reply(text:string,detected:LiveLanguage=this.current):Promise<{review:Enquiry}|{speech:string;text:string;retry?:boolean;hint?:string}> {
    if (this.finished || this.pending || !text.trim() || text.length>500) throw new Error("Invalid turn");
    this.pending = true;
    try {
      const requested = requestedLanguage(text);
      if (requested) this.preferred = requested;
      const language = this.current = this.preferred ?? detected;
      const regional = regionalCopy(language);
      if (requested) {
        const copy = regional ?? copyFor(language as Language);
        const lead = languageAcknowledgement[requested];
        const follow = this.retry || this.correcting ? (this.plan ? copy.change : copy.questions.subject) :
          this.plan ? livePrompt(this.plan,language).text : copy.questions.subject;
        const prompt = lead+" "+follow;
        return {text:prompt,speech:prompt.length<=300 ? prompt : lead+" "+copy.more,
          ...(this.retry && {retry:true})};
      }
      const greeting = introduction(text,language);
      if (greeting) return this.converse(greeting,language);
      const kind = voiceReply(text);
      const complete = this.plan && !this.plan.missingFields.length;
      if (kind==="yes" && this.plan && complete && !this.correcting && !this.retry) {
        this.finished = true;
        return {review:this.plan};
      }
      if (kind==="no" && complete) this.correcting = true;
      if (kind==="answer") {
        try {
          const result=await this.update(text,this.plan,language);
          if ("speech" in result) return this.converse(result.speech,language);
          this.plan=result;
          this.retry = false;
          this.problem = undefined;
        } catch (error) {
          // Never accept a yes for the previous plan after a failed correction.
          this.retry = true;
          this.problem = error instanceof PlanningUnavailable ? error : undefined;
        }
        this.correcting = false;
      }
      if (this.retry) {
        const question = this.problem ? unavailable[language] : regional?.retry ?? ({
          "en-IN":"I couldn't verify that. Could you say it again?",
          "hi-IN":"मुझे ठीक से समझ नहीं आया। फिर से बताएँगे?",
          "mr-IN":"मला नीट समजलं नाही. पुन्हा सांगाल का?",
        }[language as Language]);
        return {text:question,speech:question,retry:true,hint:this.problem?.message};
      }
      if (!this.plan || this.correcting) {
        const copy = regional ?? copyFor(language as Language);
        const question = this.plan ? copy.change : copy.questions.subject;
        return {text:question,speech:question};
      }
      return livePrompt(this.plan,language);
    } finally { this.pending = false; }
  }
}
