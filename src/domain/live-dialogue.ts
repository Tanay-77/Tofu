import type { Enquiry } from "./enquiry.ts";
import type { Language } from "./speech.ts";
import { copyFor, voiceReply, voiceTurn } from "./voice-turn.ts";

export class LiveDialogue {
  private plan?:Enquiry;
  private correcting = false;
  private pending = false;
  private finished = false;

  private readonly language:Language;
  private readonly update:(text:string, previous?:Enquiry)=>Promise<Enquiry>;

  constructor(language:Language, update:LiveDialogue["update"]) {
    this.language = language;
    this.update = update;
  }

  async reply(text:string):Promise<{review:Enquiry}|{speech:string;text:string}> {
    if (this.finished || this.pending || !text.trim() || text.length>500) throw new Error("Invalid turn");
    this.pending = true;
    try {
      const kind = voiceReply(text);
      const complete = this.plan && !this.plan.missingFields.length;
      if (kind==="yes" && this.plan && complete && !this.correcting) {
        this.finished = true;
        return {review:this.plan};
      }
      if (kind==="no" && complete) this.correcting = true;
      if (kind==="answer") {
        this.plan = await this.update(text,this.plan);
        this.correcting = false;
      }
      if (!this.plan || this.correcting) {
        const question = copyFor(this.language).change;
        return {text:question,speech:question};
      }
      return voiceTurn(this.plan,this.language);
    } finally { this.pending = false; }
  }
}
