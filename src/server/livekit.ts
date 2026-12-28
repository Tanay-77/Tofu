import "server-only";
import { AccessToken, RoomAgentDispatch, RoomConfiguration, TrackSource } from "livekit-server-sdk";
import type { Language } from "../domain/speech.ts";

export function configured(env: NodeJS.ProcessEnv) {
  return env.TOFU_VOICE_AGENT === "livekit" && env.NODE_ENV === "production" &&
    !env.CI && (!env.VERCEL_ENV || env.VERCEL_ENV === "production") &&
    /^wss:\/\/[a-z0-9-]+\.livekit\.cloud$/i.test(env.LIVEKIT_URL ?? "") &&
    !!env.LIVEKIT_API_KEY?.trim() && !!env.LIVEKIT_API_SECRET?.trim();
}

export async function issueRoom(env:NodeJS.ProcessEnv, language:Language, signedIn:boolean) {
  if (!signedIn || !configured(env)) throw new Error("Unavailable");
  const room = "tofu-" + crypto.randomUUID();
  const identity = "guest-" + crypto.randomUUID();
  const grant = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {identity,ttl:90});
  grant.addGrant({room, roomJoin:true, canPublish:true, canSubscribe:true, canPublishData:true,
    canPublishSources:[TrackSource.MICROPHONE], canUpdateOwnMetadata:false});
  grant.roomConfig = new RoomConfiguration({
    maxParticipants:2, emptyTimeout:60, departureTimeout:10,
    agents:[new RoomAgentDispatch({agentName:"tofu",metadata:JSON.stringify({identity,language})})],
  });
  return {url:env.LIVEKIT_URL,token:await grant.toJwt()};
}
