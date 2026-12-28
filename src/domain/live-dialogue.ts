import type { Enquiry } from "./enquiry.ts";
import type { Language } from "./speech.ts";
import { copyFor, voiceReply } from "./voice-turn.ts";
import { introduction, livePrompt, regionalCopy, type LiveLanguage } from "./live-languages.ts";

export class LiveDialogue {
  private plan?:Enquiry;
  private correcting = false;
  private retry = false;
  private pending = false;
  private finished = false;

  private readonly language:Language;
  private readonly update:(text:string, previous?:Enquiry)=>Promise<Enquiry>;

  constructor(language:Language, update:LiveDialogue["update"]) {
    this.language = language;
    this.update = update;
  }

  async reply(text:string,language:LiveLanguage=this.language):Promise<{review:Enquiry}|{speech:string;text:string;retry?:boolean}> {
    if (this.finished || this.pending || !text.trim() || text.length>500) throw new Error("Invalid turn");
    this.pending = true;
    try {
      const greeting = introduction(text,language);
      if (greeting) {
        if (this.plan) this.correcting = true;
        return {text:greeting,speech:greeting};
      }
      const regional = regionalCopy(language);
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
        const question = regional?.change ?? copyFor(language as Language).change;
        return {text:question,speech:question};
      }
      return livePrompt(this.plan,language);
    } finally { this.pending = false; }
  }
}
