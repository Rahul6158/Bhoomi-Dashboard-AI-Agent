from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from analytics import (
    get_chart_data,
    get_dashboard_bundle,
    get_dashboard_summary,
    get_employee_analytics,
    get_sla_report,
)
from config import CSV_FILE_PATH
from csv_store import (
    create_record,
    delete_record,
    export_report,
    get_record_details,
    read_all_records,
    review_record,
    search_records,
    update_record,
)
from store_meta import (
    append_audit_log,
    create_user,
    delete_user,
    get_audit_logs,
    get_default_open_user,
    get_employees,
    handle_get_dropdown_options,
    handle_login,
    handle_logout,
    list_users,
    reset_user_password,
    revoke_user_sessions,
    save_dropdown_option,
    update_user,
)

router = APIRouter(tags=["rpc"])


class RpcRequest(BaseModel):
    action: str
    token: Optional[str] = ""
    payload: Optional[Dict[str, Any]] = None


def dispatch_action(action: str, token: str, payload: Dict[str, Any]) -> Any:
    action = str(action or "").strip()
    token = str(token or "").strip()
    payload = payload or {}

    if not action:
        raise ValueError("Missing action.")

    if action == "login":
        return handle_login(payload, read_all_records())
    if action == "logout":
        return handle_logout(token)
    if action == "reportLoginFailure":
        append_audit_log(
            {"uid": "ANON", "email": payload.get("email", ""), "role": "unknown"},
            "LOGIN_FAILED",
            "",
            "",
            "FAILED",
            str(payload.get("reason") or "login_failed"),
        )
        return {"recorded": True}

    user = get_default_open_user()

    if action == "verifySession":
        return {"user": user, "dropdowns": handle_get_dropdown_options(user, read_all_records())}
    if action == "getDashboardBundle":
        return get_dashboard_bundle(user, payload)
    if action == "getDropdownOptions":
        return handle_get_dropdown_options(user, read_all_records())
    if action == "getDashboardSummary":
        return get_dashboard_summary(user, payload)
    if action == "getChartData":
        return get_chart_data(user, payload)
    if action == "getEmployeeAnalytics":
        return get_employee_analytics(user, payload)
    if action == "getSLAReport":
        return get_sla_report(user, payload)
    if action in ("searchRecords", "searchTicket", "getMyRecords"):
        return search_records(user, payload)
    if action == "getTicketDetails":
        return get_record_details(user, payload)
    if action == "createRecord":
        return create_record(user, payload)
    if action == "updateRecord":
        return update_record(user, payload)
    if action == "reviewRecord":
        return review_record(user, payload)
    if action == "deleteRecord":
        return delete_record(user, payload)
    if action == "exportReport":
        return export_report(user, payload)
    if action == "listUsers":
        return list_users()
    if action == "createUser":
        return create_user(user, payload)
    if action == "updateUser":
        return update_user(user, payload)
    if action == "deleteUser":
        return delete_user(user, payload)
    if action == "revokeUserSessions":
        return revoke_user_sessions(user, payload)
    if action == "resetUserPassword":
        return reset_user_password(user, payload)
    if action == "assignApplications":
        return update_user(
            user,
            {"uid": payload.get("targetUid"), "assignedApplicationIds": payload.get("applicationIds", [])},
        )
    if action == "getAuditLogs":
        return get_audit_logs(payload)
    if action == "getEmployees":
        return get_employees(read_all_records())
    if action == "saveEmployee":
        return create_user(
            user,
            {
                "email": payload.get("email"),
                "displayName": payload.get("name"),
                "role": payload.get("role") or "scrutiny_officer",
                "department": payload.get("department") or "Scrutiny Support",
                "isActive": payload.get("status") != "Inactive",
                "password": payload.get("password") or "Welcome@123",
            },
        )
    if action == "saveDropdownOption":
        return save_dropdown_option(user, payload)
    if action == "initializeDatabase":
        recs = read_all_records()
        return {"initialized": True, "recordCount": len(recs), "csvPath": str(CSV_FILE_PATH)}

    raise ValueError(f"Unknown action: {action}")


@router.post("/api")
@router.post("/")
def rpc_endpoint(req: RpcRequest):
    try:
        data = dispatch_action(req.action, req.token or "", req.payload or {})
        return {"success": True, "data": data}
    except Exception as err:
        msg = str(err)
        status = 401 if ("Session expired" in msg or "Invalid" in msg) else 400
        if "Permission denied" in msg or "Access denied" in msg:
            status = 403
        return JSONResponse(
            status_code=status,
            content={"success": False, "message": msg, "status": status},
        )
