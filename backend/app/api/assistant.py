from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.agent.orchestrator import run_chat_turn_async
from app.models.response import AssistantResponse, ChatRequest, ConfirmActionRequest
from app.tools.tool_registry import execute_confirmed_action

router = APIRouter(prefix="/api/assistant", tags=["assistant"])


@router.post("/chat", response_model=AssistantResponse)
async def chat_with_assistant(req: ChatRequest):
    try:
        return await run_chat_turn_async(
            message=req.message,
            context=req.context,
            conversation_id=req.conversation_id,
            previous_interaction_id=req.previous_interaction_id,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/confirm")
def confirm_action(req: ConfirmActionRequest):
    result = execute_confirmed_action(req.confirmation_id, req.approved)
    if not result.get("ok"):
        raise HTTPException(status_code=404, detail=result.get("message", "Not found"))
    return result
