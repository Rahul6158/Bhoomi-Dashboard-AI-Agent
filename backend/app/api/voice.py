from __future__ import annotations

import asyncio
import base64
import contextlib
import json
import logging
import os
import secrets
import threading
import time
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from app.agent.orchestrator import SYSTEM_INSTRUCTION
from app.config import settings
from app.models.response import DashboardContext, PendingConfirmation, UIAction
from app.tools.tool_registry import TOOL_DECLARATIONS, execute_tool

logger = logging.getLogger("dashtalk.voice")
router = APIRouter(prefix="/api/voice", tags=["voice"])

_WS_TICKET_TTL_SEC = 60.0
_WS_TICKETS: dict[str, float] = {}
_WS_TICKETS_LOCK = threading.Lock()


def issue_ws_ticket() -> str:
    now = time.monotonic()
    token = secrets.token_urlsafe(24)
    with _WS_TICKETS_LOCK:
        expired = [k for k, exp in _WS_TICKETS.items() if exp < now]
        for k in expired:
            _WS_TICKETS.pop(k, None)
        _WS_TICKETS[token] = now + _WS_TICKET_TTL_SEC
    return token


def consume_ws_ticket(token: str) -> bool:
    if not token:
        return False
    now = time.monotonic()
    with _WS_TICKETS_LOCK:
        exp = _WS_TICKETS.pop(token, None)
    return exp is not None and exp >= now


@router.post("/ticket")
def create_voice_ticket():
    """Issue a short-lived single-use ticket for authenticating WebSocket voice connections."""
    return {"ticket": issue_ws_ticket(), "expires_in_sec": int(_WS_TICKET_TTL_SEC)}


def _live_tool_declarations() -> list[dict[str, Any]]:
    return [
        {
            "function_declarations": [
                {
                    "name": t["name"],
                    "description": t["description"],
                    "parameters": t["parameters"],
                }
                for t in TOOL_DECLARATIONS
            ]
        }
    ]


@router.websocket("/live")
async def voice_live_ws(
    websocket: WebSocket,
    language: str = Query("en-US"),
    ticket: str = Query(""),
):
    """Bridge browser WebSocket audio/text to Gemini Live API."""
    expected_token = settings.api_auth_token.strip()
    if expected_token:
        auth_header = websocket.headers.get("authorization", "")
        api_key_header = websocket.headers.get("x-api-key", "")
        bearer = auth_header.removeprefix("Bearer ").strip() if auth_header.startswith("Bearer ") else ""
        authorized = (
            bearer == expected_token
            or api_key_header == expected_token
            or consume_ws_ticket(ticket)
        )
        if not authorized:
            await websocket.close(code=4401, reason="Unauthorized")
            return

    await websocket.accept()
    api_key = settings.gemini_api_key or os.getenv("GEMINI_API_KEY")
    if not api_key:
        await websocket.send_json({"type": "error", "message": "GEMINI_API_KEY missing."})
        await websocket.close()
        return

    allowed_languages = {"en-US", "te-IN"}
    if language not in allowed_languages:
        language = "en-US"

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
    lang_instruction = (
        f"{SYSTEM_INSTRUCTION}\n\n"
        f"IMPORTANT VOICE LANGUAGE LOCK: ONLY English ('en-US') and Telugu ('te-IN') are supported. "
        f"The user's currently selected language is '{language}'. "
        f"Always interpret user speech strictly as English or Telugu (preferring '{language}'), and always speak and respond in '{language}'. "
        f"NEVER transcribe, guess, or respond in German, Spanish, French, Italian, Japanese, Hindi, or any other language. "
        f"If audio is faint background noise or unclear, ignore it completely rather than guessing words in another language."
    )
    config = types.LiveConnectConfig(
        response_modalities=[types.Modality.AUDIO],
        speech_config=types.SpeechConfig(language_code=language),
        system_instruction=types.Content(parts=[types.Part(text=lang_instruction)]),
        tools=_live_tool_declarations(),
        input_audio_transcription=types.AudioTranscriptionConfig(),
        output_audio_transcription=types.AudioTranscriptionConfig(),
    )

    current_context = DashboardContext()
    last_context_sig = ""
    is_model_speaking = False
    pending_ctx_text: str | None = None

    live_model = settings.gemini_live_model or "gemini-4-live"
    try:
        async with client.aio.live.connect(model=live_model, config=config) as session:
            await websocket.send_json({"type": "ready"})

            async def receive_from_gemini():
                nonlocal is_model_speaking, pending_ctx_text
                while True:
                    async for msg in session.receive():
                        sc = msg.server_content
                        if sc:
                            if sc.interrupted:
                                is_model_speaking = False
                                await websocket.send_json({"type": "interrupted"})
                            if sc.input_transcription and sc.input_transcription.text:
                                await websocket.send_json(
                                    {"type": "input_transcript", "text": sc.input_transcription.text}
                                )
                            if sc.output_transcription and sc.output_transcription.text:
                                is_model_speaking = True
                                await websocket.send_json(
                                    {"type": "output_transcript", "text": sc.output_transcription.text}
                                )
                            if sc.model_turn and sc.model_turn.parts:
                                for part in sc.model_turn.parts:
                                    if part.inline_data and part.inline_data.data:
                                        is_model_speaking = True
                                        b64 = base64.b64encode(part.inline_data.data).decode("ascii")
                                        await websocket.send_json({"type": "audio", "data": b64})
                            if sc.turn_complete:
                                is_model_speaking = False
                                await websocket.send_json({"type": "turn_complete"})
                                if pending_ctx_text and hasattr(session, "send_client_content"):
                                    to_send = pending_ctx_text
                                    pending_ctx_text = None
                                    with contextlib.suppress(Exception):
                                        await session.send_client_content(
                                            turns=types.Content(
                                                role="user",
                                                parts=[types.Part(text=to_send)],
                                            ),
                                            turn_complete=False,
                                        )

                        if msg.tool_call and msg.tool_call.function_calls:
                            fn_responses = []
                            for fc in msg.tool_call.function_calls:
                                actions: list[UIAction] = []
                                charts: list[dict[str, Any]] = []
                                confirmations: list[PendingConfirmation] = []
                                try:
                                    res = await asyncio.to_thread(
                                        execute_tool,
                                        fc.name,
                                        dict(fc.args or {}),
                                        current_context,
                                        actions,
                                        charts,
                                        confirmations,
                                    )
                                except Exception as exc:
                                    logger.exception("Voice tool '%s' execution failed", fc.name)
                                    res = {"error": f"Tool '{fc.name}' failed: {exc}"}
                                if actions:
                                    await websocket.send_json(
                                        {
                                            "type": "ui_actions",
                                            "actions": [act.model_dump() for act in actions],
                                        }
                                    )
                                for ch in charts:
                                    await websocket.send_json({"type": "chart", "chart": ch})
                                for conf in confirmations:
                                    await websocket.send_json(
                                        {
                                            "type": "pending_confirmation",
                                            "confirmation": conf.model_dump(),
                                        }
                                    )
                                fn_responses.append(
                                    types.FunctionResponse(
                                        id=fc.id,
                                        name=fc.name,
                                        response={"result": res},
                                    )
                                )
                            await session.send_tool_response(function_responses=fn_responses)

            gemini_task = asyncio.create_task(receive_from_gemini())
            try:
                while True:
                    raw = await websocket.receive_text()
                    try:
                        data = json.loads(raw)
                    except json.JSONDecodeError:
                        await websocket.send_json({"type": "error", "message": "Invalid JSON payload."})
                        continue
                    msg_type = data.get("type")
                    if msg_type == "context":
                        current_context = DashboardContext(**data.get("context", {}))
                        # Only push context into Gemini Live when page or filters change (never interrupt mid-speech on form keystrokes)
                        sig = json.dumps(
                            {
                                "id": current_context.dashboard_id,
                                "filters": current_context.active_filters,
                                "avail": current_context.available_filters,
                            },
                            sort_keys=True,
                        )
                        if sig != last_context_sig:
                            last_context_sig = sig
                            ctx_text = (
                                f"[Live Dashboard Context Update] "
                                f"Page: {current_context.dashboard_id} ({current_context.dashboard_name}) | "
                                f"Active Filters: {json.dumps(current_context.active_filters)} | "
                                f"Available Filters: {json.dumps(current_context.available_filters)} | "
                                f"Available Pages: {json.dumps(current_context.available_pages)}"
                            )
                            if is_model_speaking:
                                pending_ctx_text = ctx_text
                            else:
                                with contextlib.suppress(Exception):
                                    if hasattr(session, "send_client_content"):
                                        await session.send_client_content(
                                            turns=types.Content(
                                                role="user",
                                                parts=[types.Part(text=ctx_text)],
                                            ),
                                            turn_complete=False,
                                        )
                    elif msg_type == "audio":
                        pcm = base64.b64decode(data["data"])
                        await session.send_realtime_input(
                            audio=types.Blob(data=pcm, mime_type="audio/pcm;rate=16000")
                        )
                    elif msg_type == "audio_end":
                        await session.send_realtime_input(audio_stream_end=True)
                    elif msg_type == "text":
                        await session.send_realtime_input(text=data.get("text", ""))
            except WebSocketDisconnect:
                pass
            finally:
                gemini_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await gemini_task
    except Exception as exc:
        with contextlib.suppress(Exception):
            await websocket.send_json({"type": "error", "message": str(exc)})
