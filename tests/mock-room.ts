// Development-only Turbopack alias. No network, credentials or devices.
export const RoomEvent = {TrackSubscribed:"track",TrackUnsubscribed:"untrack",ParticipantDisconnected:"left",Disconnected:"end"};
export const TrackEvent = {Ended:"ended"};
export const Track = {Kind:{Audio:"audio"},Source:{Microphone:"mic"}};
export function createLocalAudioTrack() {
  return {on(){},stop(){document.body.dataset.mic="stopped";}};
}
export class Room {
  remoteParticipants = new Map([["agent",{isAgent:true,isSpeaking:true,audioLevel:0.4}]]);
  subscribe?:()=>void;
  localParticipant = {
    isSpeaking:false,
    audioLevel:0.4,
    registerRpcMethod(name:string,turn:unknown) {
      if (name==="tofu.ready") Object.assign(window,{mockReady:turn});
      if (name==="tofu.turn") Object.assign(window,{mockTurn:turn});
      if (name==="tofu.turn.v2") Object.assign(window,{adaptiveTurn:turn});
    },
    publishTrack(){document.body.dataset.mic="running";},
  };
  on(event:string,listener:(track:unknown,publication:unknown,participant:unknown)=>void){
    if(event!=="track") return;
    this.subscribe=()=>listener({
      kind:"audio", once(){}, attach(audio:HTMLAudioElement){
        let paused=false;
        Object.defineProperty(audio,"paused",{get:()=>paused});
        audio.play=async()=>{paused=false;};
        Object.assign(window,{pauseMockSpeaker:()=>{
          paused=true;
          audio.dispatchEvent(new Event("pause"));
        }});
      }
    },{},this.remoteParticipants.get("agent"));
    Object.assign(window,{setMockSpeech:(speaking:boolean)=>{
      this.remoteParticipants.get("agent")!.isSpeaking=speaking;
    }});
    Object.assign(window,{interruptMock:()=>{this.localParticipant.isSpeaking=true;}});
  }
  removeAllListeners(){}
  connect(_url:string,token:string) {
    if (token!=="offline") throw new Error();
    this.subscribe?.();
  }
  disconnect(){document.body.dataset.room="closed";}
}
