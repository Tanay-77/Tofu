"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { ArrowUp, Mic, Square, Volume2, X } from "lucide-react";
import type { Enquiry } from "@/domain/enquiry";
import { copyFor, voiceReply, voiceTurn, type VoiceSession } from "@/domain/voice-turn";
import { usePlayback } from "./speech-summary";
import { useVoiceInput } from "./voice-input";
import { Button, Input } from "./ui/primitives";

type Props = {
  plan: Enquiry;
  session: VoiceSession;
  answer: (text:string) => void;
  review: () => void;
  edit: () => void;
  reset: () => void;
};

export function VoiceConversation({plan,session,answer,review,edit,reset}:Props) {
  const {language,readAloud} = session;
  const copy = copyFor(language);
  const [correcting,setCorrecting] = useState(false);
  const [draft,setDraft] = useState("");
  const [typing,setTyping] = useState(false);
  const ready = !plan.missingFields.length && !correcting;
  const turn = voiceTurn(plan,language);
  const playback = usePlayback(correcting ? copy.change : turn.speech,language);
  const voice = useVoiceInput({language,simulated:false,accept(text,simulated) {
    if (!simulated) respond(text);
  }});
  const active = voice.phase !== "ready";
  const recording = voice.phase === "recording";
  const speak = useEffectEvent(() => {
    if (readAloud && !active && !typing) void playback.play();
  });
  useEffect(() => {
    const timer = window.setTimeout(speak,100);
    return () => window.clearTimeout(timer);
  }, [plan,correcting]);

  function respond(text:string) {
    playback.stop();
    const kind = voiceReply(text);
    if (kind === "yes" && ready) {
      review(); // Only opens the review. A recording cannot authorize dispatch.
    } else if (kind === "no" || kind === "yes") {
      setDraft("");
      setTyping(false);
      if (ready) setCorrecting(true);
      else if (readAloud) void playback.play();
    } else if (!typing) {
      setDraft(text);
      setTyping(true);
    } else if (text.trim() && text.length <= 500) {
      answer(text.trim());
    }
  }

  return <section className="journey max-w-2xl">
    <div className="mb-4 flex items-center justify-between gap-2">
      <h1>Talk to Tofu</h1>
      <Button className="reset" onClick={reset}>Start over</Button>
    </div>
    <div className="panel">
      <div className="flex items-start justify-between gap-3">
        <p className="text-lg font-semibold" lang={language} aria-live="polite">
          {correcting ? copy.change : turn.text}
        </p>
        {readAloud && <Button className="mic shrink-0" disabled={active}
          onClick={playback.busy ? playback.stop : playback.play}
          aria-label={playback.busy ? "Stop playback" : "Hear again"}>
          {playback.busy ? <Square size={16} fill="currentColor"/> : <Volume2 size={20}/>}
        </Button>}
      </div>
      {playback.failed && <p role="status">Audio unavailable. Tap the speaker to try again.</p>}
      {voice.error && <p role="alert">{voice.error}</p>}
      {active ? <div className="flex flex-wrap items-center justify-between gap-2">
        {recording ? <>
          <div className="recording-line">
            <span>0:{String(voice.elapsed).padStart(2,"0")}</span>
            <meter aria-label="Microphone level" min={0} max={1} value={voice.level} />
          </div>
          <Button className="mic stop" aria-label="Stop and transcribe" onClick={voice.stop}>
            <Square size={16} fill="currentColor" />
          </Button>
        </> : <span role="status">{voice.phase==="permission" ? "Allow microphone" : "Transcribing…"}</span>}
        <Button aria-label="Cancel recording" onClick={voice.cancel}><X size={20}/></Button>
      </div> : typing ? <>
        <form className="flex items-center gap-2" onSubmit={event=>{event.preventDefault();respond(draft);}}>
          <Input aria-label="Your reply" rows={2} className="min-w-0 rounded-xl border border-line p-3 [field-sizing:content]"
            value={draft} onChange={event=>setDraft(event.target.value)} />
          <Button className="send shrink-0" aria-label="Send reply" type="submit" disabled={!draft.trim() || draft.length>500}>
            <ArrowUp size={20}/>
          </Button>
        </form>
        {draft.length>500 && <p role="alert">Shorten your reply to 500 characters.</p>}
        <Button className="edit" onClick={()=>{setTyping(false);setDraft("");}}>Use microphone</Button>
      </> : <>
        <div className="flex flex-wrap gap-3">
          <Button className="primary flex-1 px-4" aria-label="Speak reply" onClick={()=>{playback.stop();void voice.start();}}>
            <Mic size={19}/>{copy.reply}
          </Button>
          {ready && <Button className="reset flex-1" onClick={review}>{copy.review}</Button>}
        </div>
        <div className="flex flex-wrap justify-between">
          <Button className="edit" onClick={()=>{playback.stop();setTyping(true);}}>Type instead</Button>
          <Button className="edit" onClick={edit}>Edit details</Button>
        </div>
      </>}
      <p className="text-sm text-muted" lang={language}>
        {language==="hi-IN" ? "हाँ कहने पर जानकारी दिखेगी। कॉल सिर्फ़ बटन दबाने पर होगी।" :
          language==="mr-IN" ? "हो म्हटल्यावर तपशील दिसतील. बटण दाबल्यावरच कॉल होईल." :
          "Yes opens review. Only the call button can dial."}
      </p>
    </div>
  </section>;
}
