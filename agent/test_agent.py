import asyncio
import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, PropertyMock, patch

from agent import StopResponse, Tofu, greetings, make_session, settings


class SpeechTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.remote = AsyncMock()
        self.assistant = Tofu(self.remote, "offline")
        self.voice = Mock(user_state="listening")
        prop = patch.object(Tofu, "session", new_callable=PropertyMock, return_value=self.voice)
        prop.start()
        self.addCleanup(prop.stop)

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
        pending.set()
        await task
        self.voice.interrupt.assert_called_once()
        self.voice.say.assert_not_called()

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

    @patch.dict(os.environ, SARVAM_API_KEY="offline")
    async def test_offline_construction(self):
        for language in greetings:
            self.assertIsNotNone(make_session(language))
        with self.assertRaises(ValueError):
            settings(json.dumps({"language":"hi-IN", "identity":"someone-else"}))


if __name__ == "__main__":
    unittest.main()
