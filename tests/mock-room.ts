// Development-only Turbopack alias. No network, credentials or devices.
export const RoomEvent = {TrackSubscribed:"track",ParticipantDisconnected:"left",Disconnected:"end"};
export const TrackEvent = {Ended:"ended"};
export const Track = {Kind:{Audio:"audio"},Source:{Microphone:"mic"}};
export function createLocalAudioTrack() {
  return {on(){},stop(){document.body.dataset.mic="stopped";}};
}
export class Room {
  remoteParticipants = new Map([["agent",{isAgent:true}]]);
  localParticipant = {
    audioLevel:0.4,
    registerRpcMethod(name:string,turn:unknown) {
      if (name==="tofu.turn") Object.assign(window,{mockTurn:turn});
    },
    publishTrack(){document.body.dataset.mic="running";},
  };
  on(){}
  removeAllListeners(){}
  connect(_url:string,token:string) {
    if (token!=="offline") throw new Error();
  }
  disconnect(){document.body.dataset.room="closed";}
}
