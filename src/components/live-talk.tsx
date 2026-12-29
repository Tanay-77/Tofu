"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Square } from "lucide-react";
import { VoicePortrait } from "./mascot";
import { z } from "zod";
import type { Enquiry } from "@/domain/enquiry";
import { LiveDialogue, TurnFilter } from "@/domain/live-dialogue";
import { replyLanguage, type LiveLanguage } from "@/domain/live-languages";
import type { Language } from "@/domain/speech";
import { submitVoice, type Start } from "./planner";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/primitives";

const ticket = z.strictObject({
  url:z.string().regex(/^wss:\/\/[a-z0-9-]+\.livekit\.cloud$/i),token:z.string().min(1),
});
const transcript = z.strictObject({text:z.string().trim().min(1).max(500),language:z.string().max(12).nullable()});
type Props = {
  language: Language; businessLanguage:Start["businessLanguage"]; external:boolean;
  onReview:(start:Start,plan:Enquiry)=>void; saveDraft:(text:string)=>void;
};

export function LiveTalk({language,businessLanguage,external,onReview,saveDraft}:Props) {
  const active = useRef<AbortController|null>(null);
  const [status,setStatus] = useState("");
  const [error,setError] = useState("");
  const [heard,setHeard] = useState("");
  const [prompt,setPrompt] = useState("");
  const [captionLanguage,setCaptionLanguage] = useState<LiveLanguage>(language);
  const [retry,setRetry] = useState("");
  const [elapsed,setElapsed] = useState(0);
  const [level,setLevel] = useState(0);
  const [output,setOutput] = useState(0);
  const [unlock,setUnlock] = useState<(()=>void)|null>(null);
  const [openReview,setOpenReview] = useState<(()=>void)|null>(null);
  const speaking = output>0 && !unlock;
  function end() {
    active.current?.abort();
    active.current = null;
    setStatus("");
    setOutput(0);
    setUnlock(null);
    setOpenReview(null);
  }
  useEffect(()=>{
    function hidden() { if (document.hidden) end(); }
    document.addEventListener("visibilitychange",hidden);
    window.addEventListener("pagehide",end);
    window.addEventListener("popstate",end);
    return ()=>{
      document.removeEventListener("visibilitychange",hidden);
      window.removeEventListener("pagehide",end);
      window.removeEventListener("popstate",end);
      active.current?.abort();
    };
  },[]);

  async function begin() {
    if (active.current) return;
    const controller = active.current = new AbortController();
    const {signal} = controller;
    setError(""); setRetry(""); setHeard(""); setPrompt(""); setElapsed(0); setLevel(0);
    setStatus("Connecting…");
    let original:Start|undefined;
    let latest = "";
    function preserve() {
      const draft = [original?.text, latest !== original?.text ? latest : ""].filter(Boolean).join(" ");
      if (draft) saveDraft(draft);
    }
    function fail(message:string) {
      if (signal.aborted) return;
      end();
      setError(message);
      preserve();
    }
    const deadline = window.setTimeout(()=>fail("Connection timed out. Check the cloud agent and try again."),45000);
    signal.addEventListener("abort",()=>clearTimeout(deadline));
    try {
      const [sdk,response] = await Promise.all([import("livekit-client"),fetch("/api/voice-room",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({language}),signal,
      })]);
      if (response.status===403) return fail("Sign in through Test Call Setup first.");
      if (response.status===429) return fail("Please wait a minute before starting another conversation.");
      if (!response.ok) throw new Error();
      const {url,token} = ticket.parse(await response.json());
      if (signal.aborted) return;
      const room = new sdk.Room();
      const audio = new Audio();
      let monitor:number|undefined;
      let playCheck:number|undefined;
      let greeting="";
      audio.autoplay = true;
      let connected = false;
      signal.addEventListener("abort",()=>{
        clearInterval(monitor);
        clearTimeout(playCheck);
        audio.onpause = null;
        audio.pause();
        audio.srcObject = null;
        room.removeAllListeners();
        void room.disconnect();
      });
      const dialogue = new LiveDialogue(language,async (text,previous,spokenLanguage,history)=>{
        const start:Start = {type:"start",text,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
          businessLanguage,responseLanguage:"English",spokenLanguage};
        const plan = await submitVoice(previous ? {type:"answer",previous,text,spokenLanguage} :
          external ? {...start,history} : start,
          AbortSignal.any([signal,AbortSignal.timeout(21000)]));
        if ("speech" in plan || "question" in plan) {
          if (!external) throw new Error();
          if ("question" in plan) original ??= start;
          return plan;
        }
        if (plan.provider !== (external ? "sarvam" : "fixture")) throw new Error();
        if (!previous) original ??= start;
        return plan;
      });
      const turns=new TurnFilter();
      const turn = async ({callerIdentity,payload}:{callerIdentity:string;payload:string},adaptive:boolean)=>{
        if (signal.aborted || !room.remoteParticipants.get(callerIdentity)?.isAgent) throw new Error();
        const input = transcript.parse(adaptive ? JSON.parse(payload) : {text:payload,language:null});
        if (/^(stop|end conversation|stop listening|बस करो|बंद करो|थांब|थांबा|बंद करा|থামো|બંધ કરો|ನಿಲ್ಲಿಸಿ|നിർത്തൂ|ବନ୍ଦ କର|ਬੰਦ ਕਰੋ|நிறுத்து|ఆపు)[.!।]*$/iu.test(input.text)) {
          end();
          return "";
        }
        if (!turns.accept(input.text)) return "";
        setOpenReview(null);
        greeting="";
        latest = input.text;
        const detected = replyLanguage(latest,input.language,dialogue.language);
        setHeard(latest);
        setStatus("Thinking…");
        try {
          const next = await dialogue.reply(latest,detected);
          const spoken = dialogue.language;
          if (signal.aborted) return "";
          if ("review" in next && next.review && original) {
            end();
            onReview(original,next.review);
            return "";
          }
          if (!("speech" in next)) throw new Error();
          if (dialogue.canReview && original) setOpenReview(()=>()=>{
            if (signal.aborted || !original) return;
            const review=dialogue.takeReview();
            if (review) {
              end();
              onReview(original,review);
            }
          });
          setRetry(next.retry ? next.hint ?? "Still listening. You can also end and open the saved draft." : "");
          if (next.retry) preserve();
          setCaptionLanguage(spoken);
          if (next.speech) turns.speaking(next.speech);
          setPrompt(next.text);
          setStatus("Listening");
          return adaptive ? JSON.stringify({speech:next.speech,language:spoken}) : next.speech;
        } catch {
          fail("Couldn’t process that turn. Start again with a shorter request.");
          return "";
        }
      };
      room.localParticipant.registerRpcMethod("tofu.turn",request=>turn(request,false));
      room.localParticipant.registerRpcMethod("tofu.turn.v2",request=>turn(request,true));
      let ready!:()=>void;
      const attached=new Promise<void>(resolve=>{ready=resolve;});
      let published!:()=>void;
      const microphone=new Promise<void>(resolve=>{published=resolve;});
      signal.addEventListener("abort",ready,{once:true});
      signal.addEventListener("abort",published,{once:true});
      let greeted=false;
      room.localParticipant.registerRpcMethod("tofu.ready",async({callerIdentity,payload})=>{
        if (!room.remoteParticipants.get(callerIdentity)?.isAgent || !payload || payload.length>160) return "skip";
        await Promise.all([attached,microphone]);
        if (signal.aborted || greeted || latest) return "skip";
        greeted=true;
        turns.speaking(payload);
        // The worker defers speech during mic startup noise. Wait for
        // remote speech before displaying the greeting as a spoken reply.
        greeting=payload;
        return "ready";
      });
      room.on(sdk.RoomEvent.TrackSubscribed,(track,_,participant)=>{
        if (!participant.isAgent || track.kind!==sdk.Track.Kind.Audio || signal.aborted) return;
        connected = true;
        clearTimeout(deadline);
        track.attach(audio);
        clearInterval(monitor);
        monitor = window.setInterval(()=>{
          if (signal.aborted) return;
          const interrupted = room.localParticipant.isSpeaking;
          const playing=participant.isSpeaking && !audio.paused && !audio.muted;
          if (playing && greeting && !latest) {
            setCaptionLanguage(language);
            setPrompt(greeting);
            greeting="";
          }
          setOutput(!interrupted && playing ? Math.max(.06,participant.audioLevel) : 0);
        },80);
        setStatus("Listening");
        function resume() {
          // Wait for autoplay rejection before releasing the worker. On
          // silent streams play() can also wait for the first speech packet.
          clearTimeout(playCheck);
          const playing=audio.play();
          playCheck=window.setTimeout(()=>{
            if (!signal.aborted && !audio.paused && !audio.muted) ready();
          },300);
          void playing.then(()=>{
            clearTimeout(playCheck);
            if (!signal.aborted && !audio.paused) { setUnlock(null); ready(); }
          }).catch(()=>{
            clearTimeout(playCheck);
            if (!signal.aborted) setUnlock(()=>resume);
          });
        }
        // The browser can pause remote playback after the initial play
        // succeeds. Offer the same user gesture to restore it mid-session.
        audio.onpause=()=>{
          if (!signal.aborted && audio.paused) setUnlock(()=>resume);
        };
        resume();
      });
      room.on(sdk.RoomEvent.TrackUnsubscribed,(track,_,participant)=>{
        if (!participant.isAgent || track.kind!==sdk.Track.Kind.Audio) return;
        audio.onpause=null;
        clearTimeout(playCheck);
        clearInterval(monitor);
        setOutput(0);
      });
      room.on(sdk.RoomEvent.ParticipantDisconnected,p=>{
        if (p.isAgent) fail("Voice agent disconnected. Try again or type instead.");
      });
      room.on(sdk.RoomEvent.Disconnected,()=>fail("Voice session ended. Try again or type instead."));
      setStatus("Allow microphone");
      const mic = await sdk.createLocalAudioTrack({echoCancellation:true,noiseSuppression:true,autoGainControl:true});
      if (signal.aborted) return mic.stop();
      signal.addEventListener("abort",()=>mic.stop());
      mic.on(sdk.TrackEvent.Ended,()=>fail("Microphone stopped."));
      setStatus("Joining Tofu…");
      const since = Date.now();
      const interval = window.setInterval(()=>{
        const seconds = Math.floor((Date.now()-since)/1000);
        setElapsed(seconds);
        setLevel(room.localParticipant.audioLevel);
        if (seconds>=300) fail("Five-minute conversation ended.");
      },200);
      signal.addEventListener("abort",()=>clearInterval(interval));
      await room.connect(url,token);
      if (signal.aborted) return void room.disconnect();
      await room.localParticipant.publishTrack(mic,{source:sdk.Track.Source.Microphone});
      published();
      if (!signal.aborted && !connected) setStatus("Waiting for Tofu…");
    } catch (e) {
      fail(e instanceof DOMException && e.name==="NotAllowedError" ?
        "Allow microphone access or type instead." : "Can’t connect to Tofu. Try again or type instead.");
    }
  }

  return <div>
    <Button className="talk-button" onClick={begin} aria-describedby="live-note"><AudioLines size={26}/> Talk to Tofu</Button>
    <p className="note" id="live-note">{process.env.NODE_ENV==="development" ? "Mock room" : ""}  Mic stays on until you end{!external && " · Demo planning"}</p>
    {error && <p role="alert">{error}</p>}
    {status && <Dialog title="Talk to Tofu" onClose={end}>
      <div className="voice-session">
        <VoicePortrait state={speaking ? "speaking" : status==="Listening" ? "listening" : "idle"} level={speaking ? output : level}/>
        <div className="voice-status">
          <span role="status">{speaking ? "Tofu is speaking" : status}</span>
          <time>{Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")}</time>
          <meter className="sr-only" aria-label="Microphone level" min={0} max={1} value={level}/>
        </div>
        <div className="voice-captions">
          {heard && <p className="text-sm text-muted mb-2">{heard}</p>}
          <p lang={captionLanguage}>{prompt || "Speak naturally. You can interrupt anytime."}</p>
        </div>
        {unlock && <Button className="primary" onClick={unlock}>Enable speaker</Button>}
        {retry && <p role="alert" className="text-sm text-muted">{retry}</p>}
        {openReview && <Button className="primary" onClick={openReview}>Review enquiry</Button>}
        <Button className="voice-end" onClick={end}><Square fill="currentColor" size={14}/> End conversation</Button>
        <p className="text-sm text-muted">{openReview ? "Say yes or tap to review. No call yet." : "5 min max"}</p>
      </div>
    </Dialog>}
  </div>;
}
