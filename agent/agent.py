"""Speech bridge only. The authenticated browser owns the validated plan."""
import asyncio
import json
import logging
import re

from livekit import agents
from livekit.agents import Agent, AgentServer, AgentSession, StopResponse
from livekit.plugins import sarvam

server = AgentServer()
greetings = {
    "en-IN": "Hi, I'm Tofu. What should I ask about?",
    "hi-IN": "नमस्ते, मैं टोफू हूँ। क्या पता करना है?",
    "mr-IN": "नमस्कार, मी टोफू. काय विचारायचं आहे?",
}


def settings(metadata):
    data = json.loads(metadata)
    if not isinstance(data, dict) or data.get("language") not in greetings:
        raise ValueError("Unsupported language")
    if not re.fullmatch(r"guest-[0-9a-f-]{36}", data.get("identity", "")):
        raise ValueError("Missing participant")
    return data["identity"], data["language"]


class Tofu(Agent):
    def __init__(self, participant, identity):
        super().__init__(instructions="Speak only the reviewed planner prompts.")
        self.participant = participant
        self.identity = identity
        self.generation = 0

    def state_changed(self, event):
        if event.new_state == "speaking":
            self.generation += 1
            if self.session.current_speech:
                self.session.interrupt()

    async def on_user_turn_completed(self, turn_ctx, new_message):
        text = (new_message.text_content or "").strip()
        current = self.generation
        if not text:
            raise StopResponse()
        try:
            answer = await self.participant.perform_rpc(
                destination_identity=self.identity, method="tofu.turn",
                payload=text, response_timeout=25.0,
            )
        except Exception:
            self.session.shutdown(drain=False)
            raise StopResponse() from None
        # Preserve the planner update but never read an outdated answer over a correction.
        if (current == self.generation and self.session.user_state != "speaking"
                and answer.strip() and len(answer) <= 300):
            self.session.say(answer, allow_interruptions=True, add_to_chat_ctx=False)
        raise StopResponse()


def make_session(language):
    return AgentSession(
        stt=sarvam.STTRealtime(model="saaras:v4", language=language,
                               mode="codemix", stream_type="fast"),
        tts=sarvam.TTS(model="bulbul:v3", target_language_code=language,
                       speaker="shubh", speech_sample_rate=22050),
        turn_handling={"turn_detection": "stt", "interruption": {
            "enabled": True, "resume_false_interruption": False,
        }},
    )


@server.rtc_session(agent_name="tofu")
async def entrypoint(ctx: agents.JobContext):
    identity, language = settings(ctx.job.metadata)
    # No application transcript logs or session recordings.
    logging.getLogger("livekit.agents").setLevel(logging.WARNING)
    await ctx.connect()
    await asyncio.wait_for(ctx.wait_for_participant(identity=identity), timeout=30)
    session = make_session(language)
    assistant = Tofu(ctx.room.local_participant, identity)
    session.on("user_state_changed", assistant.state_changed)
    await session.start(room=ctx.room, agent=assistant, record=False)
    timer = asyncio.get_running_loop().call_later(300, lambda: session.shutdown(drain=False))
    session.on("close", lambda _: timer.cancel())
    if assistant.generation == 0:
        session.say(greetings[language], allow_interruptions=True, add_to_chat_ctx=False)


if __name__ == "__main__":
    agents.cli.run_app(server)
