import "server-only";
import { AccessToken, RoomAgentDispatch, RoomConfiguration, TrackSource } from "livekit-server-sdk";
import type { Language } from "../domain/speech.ts";

function roomUrl(env:NodeJS.ProcessEnv) {
  return env.LIVEKIT_URL?.trim().replace(/\/$/,"") ?? "";
}

export function voiceChecks(env: NodeJS.ProcessEnv) {
  return {
    production: env.NODE_ENV === "production" && !env.CI &&
      (!env.VERCEL_ENV || env.VERCEL_ENV === "production"),
    enabled: env.TOFU_VOICE_AGENT?.trim() === "livekit",
    url: /^wss:\/\/[a-z0-9-]+\.livekit\.cloud$/i.test(roomUrl(env)),
    key: !!env.LIVEKIT_API_KEY?.trim(),
    secret: !!env.LIVEKIT_API_SECRET?.trim(),
  };
}

export function configured(env: NodeJS.ProcessEnv) {
  return Object.values(voiceChecks(env)).every(Boolean);
}

export async function issueRoom(env:NodeJS.ProcessEnv, language:Language, signedIn:boolean) {
  if (!signedIn || !configured(env)) throw new Error("Unavailable");
  const room = "tofu-" + crypto.randomUUID();
  const identity = "guest-" + crypto.randomUUID();
  const grant = new AccessToken(env.LIVEKIT_API_KEY?.trim(), env.LIVEKIT_API_SECRET?.trim(), {identity,ttl:90});
  grant.addGrant({room, roomJoin:true, canPublish:true, canSubscribe:true, canPublishData:true,
    canPublishSources:[TrackSource.MICROPHONE], canUpdateOwnMetadata:false});
  grant.roomConfig = new RoomConfiguration({
    maxParticipants:2, emptyTimeout:60, departureTimeout:10,
    agents:[new RoomAgentDispatch({agentName:"tofu",metadata:JSON.stringify({identity,language,protocol:2,ready:true})})],
  });
  return {url:roomUrl(env),token:await grant.toJwt()};
}
