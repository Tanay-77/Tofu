import asyncio
import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, PropertyMock, patch

from agent import StopResponse, Tofu, greetings, languages, make_session, settings


class SpeechTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.remote = AsyncMock()
        self.assistant = Tofu(self.remote, "offline")
        self.voice = Mock(user_state="listening")
        prop = patch.object(Tofu, "session", new_callable=PropertyMock, return_value=self.voice)
        prop.start()
        self.addCleanup(prop.stop)

    async def test_greet_after_browser_audio(self):
        self.remote.perform_rpc.return_value = "ready"
        await self.assistant.greet("hi-IN", True)
        await self.assistant.greet("hi-IN", True)
        self.assertEqual(self.remote.perform_rpc.await_args.kwargs["method"], "tofu.ready")
        self.voice.say.assert_called_once_with(greetings["hi-IN"], allow_interruptions=True, add_to_chat_ctx=False)

    async def test_greeting_recovers_after_microphone_startup_noise(self):
        self.remote.perform_rpc.return_value = "ready"
        self.assistant.state_changed(SimpleNamespace(new_state="speaking"))
        task = asyncio.create_task(self.assistant.greet("en-IN", True))
        await asyncio.sleep(0)
        self.voice.say.assert_not_called()
        self.assistant.state_changed(SimpleNamespace(new_state="listening"))
        await task
        self.voice.say.assert_called_once_with(greetings["en-IN"], allow_interruptions=True,
                                               add_to_chat_ctx=False)

    async def test_speech_while_waiting_for_quiet_cancels_greeting(self):
        self.remote.perform_rpc.return_value = "ready"
        self.assistant.state_changed(SimpleNamespace(new_state="speaking"))
        task = asyncio.create_task(self.assistant.greet("en-IN", True))
        await asyncio.sleep(0)
        self.assistant.transcribed(SimpleNamespace(is_final=True, language="en-IN", transcript="Hi"))
        self.assistant.state_changed(SimpleNamespace(new_state="listening"))
        await task
        self.voice.say.assert_not_called()

    async def test_disconnected_browser_does_not_trigger_a_late_greeting(self):
        self.remote.perform_rpc.side_effect = TimeoutError()
        await self.assistant.greet("en-IN", True)
        self.voice.say.assert_not_called()

    async def test_user_can_speak_first(self):
        async def interrupt(**kwargs):
            self.assistant.state_changed(SimpleNamespace(new_state="speaking"))
            self.assistant.transcribed(SimpleNamespace(is_final=True, language="en-IN", transcript="Hello"))
            self.assistant.state_changed(SimpleNamespace(new_state="listening"))
            return "ready"
        self.remote.perform_rpc.side_effect = interrupt
        await self.assistant.greet("en-IN", True)
        self.voice.say.assert_not_called()

    async def turn(self):
        with self.assertRaises(StopResponse):
            await self.assistant.on_user_turn_completed(None, SimpleNamespace(text_content="Pune"))

    async def test_interrupt_drops_pending_response(self):
        pending = asyncio.Event()

        async def response(**kwargs):
            self.assertEqual(kwargs["method"], "tofu.turn")
            await pending.wait()
            return "Outdated question"

        self.remote.perform_rpc.side_effect = response
        task = asyncio.create_task(self.turn())
        await asyncio.sleep(0)
        self.assistant.state_changed(SimpleNamespace(new_state="speaking"))
        self.assistant.transcribed(SimpleNamespace(is_final=True, language="en-IN", transcript="Actually Delhi"))
        self.assistant.state_changed(SimpleNamespace(new_state="listening"))
        pending.set()
        await task
        self.voice.interrupt.assert_not_called()
        self.voice.say.assert_not_called()

    async def test_noise_during_planning_keeps_reply(self):
        async def noise(**kwargs):
            self.assistant.state_changed(SimpleNamespace(new_state="speaking"))
            self.assistant.transcribed(SimpleNamespace(is_final=True, language="en-IN", transcript=""))
            asyncio.get_running_loop().call_soon(
                self.assistant.state_changed, SimpleNamespace(new_state="listening"))
            return "Which city?"

        self.remote.perform_rpc.side_effect = noise
        await self.turn()
        self.voice.interrupt.assert_not_called()
        self.voice.say.assert_called_once_with("Which city?", allow_interruptions=True, add_to_chat_ctx=False)

    async def test_reply_and_review(self):
        self.remote.perform_rpc.side_effect = ["Is that right?", ""]
        await self.turn()
        await self.turn()
        self.voice.say.assert_called_once_with("Is that right?", allow_interruptions=True,
                                               add_to_chat_ctx=False)

    async def test_failure_stops_session(self):
        self.remote.perform_rpc.side_effect = TimeoutError()
        await self.turn()
        self.voice.shutdown.assert_called_once_with(drain=False)
        self.voice.say.assert_not_called()

    async def test_detected_language_and_spoken_reply(self):
        self.assistant.adaptive = True
        self.assistant.transcribed(SimpleNamespace(is_final=True, language="or-IN", transcript="Pune"))
        self.remote.perform_rpc.return_value = json.dumps({"language":"od-IN","speech":"କେଉଁ ସହରରେ?"})
        await self.turn()
        request = self.remote.perform_rpc.call_args.kwargs
        self.assertEqual(request["method"], "tofu.turn.v2")
        self.assertEqual(json.loads(request["payload"]), {"language":"od-IN","text":"Pune"})
        self.voice.tts.update_options.assert_called_once_with(target_language_code="od-IN", speaker="simran")
        self.voice.say.assert_called_once()

    async def test_unknown_speech_target_is_rejected(self):
        self.assistant.adaptive = True
        self.remote.perform_rpc.return_value = '{"language":"invalid","speech":"hello"}'
        await self.turn()
        self.voice.say.assert_not_called()
        self.voice.tts.update_options.assert_not_called()

    @patch.dict(os.environ, SARVAM_API_KEY="offline")
    async def test_offline_construction(self):
        for language in greetings:
            session = make_session(language)
            for target in languages:
                session.tts.update_options(target_language_code=target, speaker="simran")
                self.assertEqual(session.tts._opts.speaker, "simran")
        with self.assertRaises(ValueError):
            settings(json.dumps({"language":"hi-IN", "identity":"someone-else"}))


if __name__ == "__main__":
    unittest.main()
