import type { Enquiry } from "./enquiry.ts";
import type { Language } from "./speech.ts";
import { copyFor, voiceReply } from "./voice-turn.ts";
import { introduction, languageAcknowledgement, livePrompt, regionalCopy, requestedLanguage, type LiveLanguage } from "./live-languages.ts";

export class LiveDialogue {
  private plan?:Enquiry;
  private correcting = false;
  private retry = false;
  private pending = false;
  private finished = false;

  private preferred?:LiveLanguage;
  private current:LiveLanguage;
  get language() { return this.current; }
  private readonly update:(text:string, previous?:Enquiry)=>Promise<Enquiry>;

  constructor(language:Language, update:LiveDialogue["update"]) {
    this.current = language;
    this.update = update;
  }

  async reply(text:string,detected:LiveLanguage=this.current):Promise<{review:Enquiry}|{speech:string;text:string;retry?:boolean}> {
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
      if (greeting) {
        if (this.plan) this.correcting = true;
        return {text:greeting,speech:greeting};
      }
      const kind = voiceReply(text);
      const complete = this.plan && !this.plan.missingFields.length;
      if (kind==="yes" && this.plan && complete && !this.correcting && !this.retry) {
        this.finished = true;
        return {review:this.plan};
      }
      if (kind==="no" && complete) this.correcting = true;
      if (kind==="answer") {
        try {
          this.plan = await this.update(text,this.plan);
          this.retry = false;
        } catch {
          // Never accept a yes for the previous plan after a failed correction.
          this.retry = true;
        }
        this.correcting = false;
      }
      if (this.retry) {
        const question = regional?.retry ?? ({
          "en-IN":"I couldn't verify that. Could you say it again?",
          "hi-IN":"मुझे ठीक से समझ नहीं आया। फिर से बताएँगे?",
          "mr-IN":"मला नीट समजलं नाही. पुन्हा सांगाल का?",
        }[language as Language]);
        return {text:question,speech:question,retry:true};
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
