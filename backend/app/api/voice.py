from __future__ import annotations

import asyncio
import base64
import contextlib
import json
import os
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from app.agent.orchestrator import SYSTEM_INSTRUCTION
from app.models.response import DashboardContext, PendingConfirmation, UIAction
from app.tools.tool_registry import TOOL_DECLARATIONS, execute_tool

router = APIRouter(prefix="/api/voice", tags=["voice"])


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
async def voice_live_ws(websocket: WebSocket, language: str = Query("en-US")):
    """Bridge browser WebSocket audio/text to Gemini Live API (gemini-4-live)."""
    await websocket.accept()
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        await websocket.send_json({"type": "error", "message": "GEMINI_API_KEY missing."})
        await websocket.close()
        return

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
    lang_instruction = (
        f"{SYSTEM_INSTRUCTION}\n\n"
        f"IMPORTANT VOICE LANGUAGE: Always speak and respond in language code '{language}' by default."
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

    try:
        async with client.aio.live.connect(model="gemini-4-live", config=config) as session:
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
                                res = execute_tool(
                                    name=fc.name,
                                    args=dict(fc.args or {}),
                                    context=current_context,
                                    collected_actions=actions,
                                    collected_charts=charts,
                                    collected_confirmations=confirmations,
                                )
                                for act in actions:
                                    await websocket.send_json(
                                        {"type": "ui_action", "action": act.model_dump()}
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
                    data = json.loads(raw)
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
