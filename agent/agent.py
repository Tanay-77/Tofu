"""Speech bridge only. The authenticated browser owns the validated plan."""
import asyncio
import json
import logging
import re

from livekit import agents
from livekit.agents import Agent, AgentServer, AgentSession, StopResponse
from livekit.plugins import sarvam

server = AgentServer()
SPEAKER = "simran"
greetings = {
    "en-IN": "Namaste, I'm Tofu. What can I help you with?",
    "hi-IN": "नमस्ते, मैं टोफू हूँ। क्या पता करना है?",
    "mr-IN": "नमस्कार, मी टोफू. काय विचारायचं आहे?",
}
languages = set(greetings) | {"bn-IN", "gu-IN", "kn-IN", "ml-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"}


def settings(metadata):
    data = json.loads(metadata)
    if not isinstance(data, dict) or data.get("language") not in greetings:
        raise ValueError("Unsupported language")
    if not re.fullmatch(r"guest-[0-9a-f-]{36}", data.get("identity", "")):
        raise ValueError("Missing participant")
    return data["identity"], data["language"]


class Tofu(Agent):
    def __init__(self, participant, identity, adaptive=False):
        super().__init__(instructions="Speak only the greeting and validated replies.")
        self.participant = participant
        self.identity = identity
        self.generation = 0
        self.quiet = asyncio.Event()
        self.quiet.set()
        self.adaptive = adaptive
        self.detected = None
        self.greeting_started = False

    async def greet(self, language, wait_for_audio):
        if self.generation or self.greeting_started:
            return
        self.greeting_started = True
        if wait_for_audio:
            try:
                ready = await self.participant.perform_rpc(
                    destination_identity=self.identity, method="tofu.ready",
                    payload=greetings[language], response_timeout=20.0,
                )
            except Exception:
                return  # The browser may already have left.
            if ready != "ready":
                return
        # Publishing the microphone can briefly trip speech detection.
        # Let it settle, but never greet over an actual first turn.
        if await self.can_speak(0):
            self.session.say(greetings[language], allow_interruptions=True, add_to_chat_ctx=False)

    async def can_speak(self, generation):
        if generation != self.generation:
            return False
        if not self.quiet.is_set():
            try:
                await asyncio.wait_for(self.quiet.wait(), timeout=2.0)
            except asyncio.TimeoutError:
                return False
        return (generation == self.generation and self.quiet.is_set()
                and self.session.user_state != "speaking")

    def transcribed(self, event):
        if event.is_final:
            if (event.transcript or "").strip():
                self.generation += 1
            code = str(event.language or "").split("-")[0].lower()
            detected = ("od" if code == "or" else code) + "-IN"
            self.detected = detected if detected in languages else None

    def state_changed(self, event):
        if event.new_state == "speaking":
            # Let LiveKit pause playout so a false interruption can resume.
            self.quiet.clear()
        else:
            self.quiet.set()

    async def on_user_turn_completed(self, turn_ctx, new_message):
        text = (new_message.text_content or "").strip()
        if not text:
            raise StopResponse()
        self.generation += 1
        current = self.generation
        try:
            payload = json.dumps({"text": text, "language": self.detected}, ensure_ascii=False)
            answer = await self.participant.perform_rpc(
                destination_identity=self.identity, method="tofu.turn.v2" if self.adaptive else "tofu.turn",
                payload=payload if self.adaptive else text, response_timeout=25.0,
            )
            if self.adaptive and answer:
                reply = json.loads(answer)
                if reply["language"] not in languages or not isinstance(reply["speech"], str):
                    raise ValueError("Invalid speech response")
                answer = reply["speech"]
        except Exception:
            self.session.shutdown(drain=False)
            raise StopResponse() from None
        # Preserve the planner update without reading an old reply over a correction.
        if answer.strip() and len(answer) <= 300 and await self.can_speak(current):
            if self.adaptive:
                self.session.tts.update_options(target_language_code=reply["language"], speaker=SPEAKER)
            self.session.say(answer, allow_interruptions=True, add_to_chat_ctx=False)
        raise StopResponse()


def make_session(language, adaptive=True):
    return AgentSession(
        stt=sarvam.STTRealtime(model="saaras:v4", language="auto" if adaptive else language,
                               mode="codemix", stream_type="fast"),
        tts=sarvam.TTS(model="bulbul:v3", target_language_code=language,
                       speaker=SPEAKER, speech_sample_rate=22050),
        turn_handling={"turn_detection": "stt", "interruption": {
            "enabled": True, "resume_false_interruption": True, "false_interruption_timeout": 2.0,
        }},
    )


@server.rtc_session(agent_name="tofu")
async def entrypoint(ctx: agents.JobContext):
    identity, language = settings(ctx.job.metadata)
    # No application transcript logs or session recordings.
    logging.getLogger("livekit.agents").setLevel(logging.WARNING)
    await ctx.connect()
    await asyncio.wait_for(ctx.wait_for_participant(identity=identity), timeout=30)
    metadata = json.loads(ctx.job.metadata)
    adaptive = metadata.get("protocol") == 2
    session = make_session(language, adaptive)
    assistant = Tofu(ctx.room.local_participant, identity, adaptive)
    session.on("user_input_transcribed", assistant.transcribed)
    session.on("user_state_changed", assistant.state_changed)
    await session.start(room=ctx.room, agent=assistant, record=False)
    timer = asyncio.get_running_loop().call_later(300, lambda: session.shutdown(drain=False))
    session.on("close", lambda _: timer.cancel())
    await assistant.greet(language, metadata.get("ready") is True)


if __name__ == "__main__":
    agents.cli.run_app(server)
