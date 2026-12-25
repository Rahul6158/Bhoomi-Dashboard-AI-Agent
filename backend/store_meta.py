import hashlib
import json
import secrets
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from config import (
    DATA_DIR,
    DEFAULT_DROPDOWNS,
    SLA_BANDS,
    get_permissions_for_role,
    normalize_permit_type,
    normalize_role,
)

USERS_FILE = DATA_DIR / "users.json"
AUDIT_FILE = DATA_DIR / "audit_logs.json"
DROPDOWNS_FILE = DATA_DIR / "dropdowns.json"

_meta_lock = threading.RLock()
_sessions: Dict[str, Dict[str, Any]] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def _hash_password(password: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}:{password}".encode("utf-8")).hexdigest()


def _parse_app_ids(raw: Any) -> List[str]:
    if isinstance(raw, list):
        return [str(x or "").strip() for x in raw if str(x or "").strip()]
    return [x.strip() for x in str(raw or "").replace(";", ",").replace("\n", ",").split(",") if x.strip()]


def get_default_open_user() -> Dict[str, Any]:
    return {
        "uid": "OPEN_PORTAL",
        "email": "portal@apdpms.local",
        "displayName": "APDPMS Portal",
        "name": "APDPMS Portal",
        "role": "super_admin",
        "department": "APDPMS",
        "assignedUnit": "*",
        "assignedApplicationIds": [],
        "isActive": True,
        "permissions": get_permissions_for_role("super_admin"),
    }


def sanitize_user(u: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "uid": u.get("uid", ""),
        "email": u.get("email", ""),
        "displayName": u.get("displayName", ""),
        "name": u.get("displayName", ""),
        "role": u.get("role", "reviewer"),
        "department": u.get("department", "APDPMS"),
        "assignedUnit": u.get("assignedUnit", ""),
        "assignedApplicationIds": u.get("assignedApplicationIds", []),
        "isActive": bool(u.get("isActive", True)),
        "permissions": get_permissions_for_role(u.get("role", "reviewer")),
        "createdAt": u.get("createdAt", ""),
        "updatedAt": u.get("updatedAt", ""),
        "lastLoginAt": u.get("lastLoginAt", ""),
    }


def _read_users() -> List[Dict[str, Any]]:
    with _meta_lock:
        return _read_json(USERS_FILE, [])


def _write_users(users: List[Dict[str, Any]]) -> None:
    with _meta_lock:
        _write_json(USERS_FILE, users)


def append_audit_log(
    user: Optional[Dict[str, Any]],
    action: str,
    application_id: str = "",
    record_id: str = "",
    result: str = "SUCCESS",
    reason: str = "",
) -> None:
    with _meta_lock:
        logs = _read_json(AUDIT_FILE, [])
        log_id = f"LOG-{int(time.time() * 1000)}-{secrets.randbelow(900) + 100}"
        now = _now_iso()
        logs.append(
            {
                "id": log_id,
                "logId": log_id,
                "timestampIso": now,
                "timestamp": now,
                "userUid": (user or {}).get("uid", ""),
                "userEmail": (user or {}).get("email", ""),
                "userRole": (user or {}).get("role", ""),
                "action": str(action or ""),
                "applicationId": str(application_id or ""),
                "recordId": str(record_id or ""),
                "result": str(result or "SUCCESS"),
                "reason": str(reason or ""),
            }
        )
        if len(logs) > 2000:
            logs = logs[-2000:]
        _write_json(AUDIT_FILE, logs)


def get_audit_logs(payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    payload = payload or {}
    limit = min(int(payload.get("limit") or 100), 500)
    action_filter = str(payload.get("action") or "").strip().lower()
    with _meta_lock:
        logs = _read_json(AUDIT_FILE, [])
    out = []
    for item in reversed(logs):
        if action_filter and str(item.get("action") or "").lower() != action_filter:
            continue
        out.append(item)
        if len(out) >= limit:
            break
    return {"logs": out}


def get_audit_logs_for_record(record_id: str) -> List[Dict[str, Any]]:
    with _meta_lock:
        logs = _read_json(AUDIT_FILE, [])
    out = []
    for item in reversed(logs):
        if str(item.get("recordId") or "") == str(record_id):
            out.append(
                {
                    "logId": item.get("logId") or item.get("id", ""),
                    "timestamp": item.get("timestamp", ""),
                    "user": item.get("userEmail") or item.get("userUid", ""),
                    "action": item.get("action", ""),
                    "recordId": item.get("recordId", ""),
                    "result": item.get("result", ""),
                    "reason": item.get("reason", ""),
                }
            )
    return out


def handle_login(payload: Dict[str, Any], records: List[Dict[str, Any]]) -> Dict[str, Any]:
    identifier = str(payload.get("email") or payload.get("username") or "").strip().lower()
    password = str(payload.get("password") or "")
    if not identifier or not password:
        raise ValueError("Username/Email and password are required.")

    users = _read_users()
    found = None
    for u in users:
        if u.get("email", "").lower() == identifier or u.get("displayName", "").lower() == identifier:
            found = u
            break

    if not found:
        append_audit_log({"uid": "UNKNOWN", "email": identifier, "role": "unknown"}, "LOGIN_FAILED", "", "", "FAILED", "User not found")
        raise ValueError("Invalid username/email or password.")
    if not found.get("isActive", True):
        append_audit_log(found, "LOGIN_FAILED", "", "", "FAILED", "Account deactivated")
        raise ValueError("Your account has been deactivated. Contact an administrator.")

    salt = found.get("passwordSalt", "")
    expected = _hash_password(password, salt) if salt else password
    if expected != found.get("passwordHash", ""):
        append_audit_log(found, "LOGIN_FAILED", "", "", "FAILED", "Invalid password")
        raise ValueError("Invalid username/email or password.")

    found["lastLoginAt"] = _now_iso()
    _write_users(users)
    token = secrets.token_hex(24)
    _sessions[token] = {"uid": found["uid"], "issuedAt": time.time()}
    append_audit_log(found, "LOGIN", "", "", "SUCCESS", "Signed in via FastAPI RBAC")
    client_user = sanitize_user(found)
    return {
        "token": token,
        "user": client_user,
        "dropdowns": handle_get_dropdown_options(client_user, records),
    }


def handle_logout(token: str) -> Dict[str, bool]:
    if token:
        _sessions.pop(token, None)
    return {"loggedOut": True}


def list_users() -> Dict[str, Any]:
    return {"users": [sanitize_user(u) for u in _read_users()]}


def create_user(actor: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    users = _read_users()
    email = str(payload.get("email") or "").strip().lower()
    if not email:
        raise ValueError("Email is required.")
    if any(u.get("email", "").lower() == email for u in users):
        raise ValueError("A user with this email already exists.")
    password = str(payload.get("password") or "")
    if len(password) < 6:
        raise ValueError("Password must be at least 6 characters.")

    uid = f"USR-{secrets.token_hex(6).upper()}"
    salt = secrets.token_hex(8)
    now = _now_iso()
    new_user = {
        "uid": uid,
        "email": email,
        "displayName": str(payload.get("displayName") or email.split("@")[0]).strip(),
        "role": normalize_role(payload.get("role") or "scrutiny_officer"),
        "department": str(payload.get("department") or "APDPMS").strip(),
        "assignedUnit": str(payload.get("assignedUnit") or "").strip(),
        "assignedApplicationIds": _parse_app_ids(payload.get("assignedApplicationIds")),
        "isActive": payload.get("isActive", True) is not False,
        "passwordHash": _hash_password(password, salt),
        "passwordSalt": salt,
        "createdAt": now,
        "updatedAt": now,
        "lastLoginAt": "",
    }
    users.append(new_user)
    _write_users(users)
    append_audit_log(actor, "CREATE_USER", "", uid, "SUCCESS", f"Created user {email}")
    return {"user": sanitize_user(new_user)}


def update_user(actor: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    target_uid = str(payload.get("uid") or "").strip()
    if not target_uid:
        raise ValueError("User UID is required.")
    users = _read_users()
    target = next((u for u in users if u.get("uid") == target_uid), None)
    if not target:
        raise ValueError("User not found.")

    if "displayName" in payload and payload["displayName"] is not None:
        target["displayName"] = str(payload["displayName"]).strip()
    if "role" in payload and payload["role"] is not None:
        target["role"] = normalize_role(payload["role"])
    if "department" in payload and payload["department"] is not None:
        target["department"] = str(payload["department"]).strip()
    if "assignedUnit" in payload and payload["assignedUnit"] is not None:
        target["assignedUnit"] = str(payload["assignedUnit"]).strip()
    if "assignedApplicationIds" in payload and payload["assignedApplicationIds"] is not None:
        target["assignedApplicationIds"] = _parse_app_ids(payload["assignedApplicationIds"])
    if "isActive" in payload and payload["isActive"] is not None:
        target["isActive"] = bool(payload["isActive"])
    target["updatedAt"] = _now_iso()
    _write_users(users)
    append_audit_log(actor, "UPDATE_USER", "", target_uid, "SUCCESS", f"Updated user {target.get('email')}")
    return {"user": sanitize_user(target)}


def delete_user(actor: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    target_uid = str(payload.get("uid") or "").strip()
    if not target_uid:
        raise ValueError("User UID is required.")
    if target_uid == actor.get("uid"):
        raise ValueError("You cannot delete your own account.")
    users = _read_users()
    target = next((u for u in users if u.get("uid") == target_uid), None)
    if not target:
        raise ValueError("User not found.")
    users = [u for u in users if u.get("uid") != target_uid]
    _write_users(users)
    revoke_user_sessions(actor, {"uid": target_uid})
    append_audit_log(actor, "DELETE_USER", "", target_uid, "SUCCESS", f"Deleted user {target.get('email')}")
    return {"deleted": True}


def revoke_user_sessions(actor: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    target_uid = str(payload.get("uid") or "").strip()
    if not target_uid:
        raise ValueError("User UID is required.")
    to_del = [t for t, s in _sessions.items() if s.get("uid") == target_uid]
    for t in to_del:
        _sessions.pop(t, None)
    append_audit_log(actor, "REVOKE_SESSIONS", "", target_uid, "SUCCESS", "Revoked all sessions")
    return {"revoked": True}


def reset_user_password(actor: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    target_uid = str(payload.get("uid") or "").strip()
    new_password = str(payload.get("newPassword") or "")
    if not target_uid or len(new_password) < 6:
        raise ValueError("Valid UID and password (min 6 chars) required.")
    users = _read_users()
    target = next((u for u in users if u.get("uid") == target_uid), None)
    if not target:
        raise ValueError("User not found.")
    salt = secrets.token_hex(8)
    target["passwordSalt"] = salt
    target["passwordHash"] = _hash_password(new_password, salt)
    target["updatedAt"] = _now_iso()
    _write_users(users)
    revoke_user_sessions(actor, {"uid": target_uid})
    append_audit_log(actor, "RESET_PASSWORD", "", target_uid, "SUCCESS", f"Password reset for {target.get('email')}")
    return {"reset": True}


def handle_get_dropdown_options(user: Dict[str, Any], records: List[Dict[str, Any]]) -> Dict[str, Any]:
    with _meta_lock:
        custom_dd = _read_json(DROPDOWNS_FILE, {})

    options: Dict[str, List[str]] = {k: list(v) for k, v in DEFAULT_DROPDOWNS.items()}

    # Enrich dropdowns with distinct values observed in the CSV so filters match real data
    csv_fields = {
        "Permit Type": "permitType",
        "Application": "application",
        "Proposal Category": "proposalCategory",
        "Scrutiny Support Reason": "supportReason",
        "File Status": "fileStatus",
        "Supported By": "supportedBy",
        "Assigned to": "assignedTo",
    }
    for cat, field in csv_fields.items():
        existing = list(options.get(cat, []))
        seen = set(existing)
        for r in records:
            val = str(r.get(field) or "").strip()
            if cat == "Permit Type":
                val = normalize_permit_type(val)
            if val and val not in seen:
                seen.add(val)
                existing.append(val)
        options[cat] = existing

    for cat, vals in custom_dd.items():
        if isinstance(vals, list):
            seen = set(options.get(cat, []))
            merged = list(options.get(cat, []))
            for v in vals:
                s = str(v).strip()
                if s and s not in seen:
                    seen.add(s)
                    merged.append(s)
            options[cat] = merged

    users = _read_users()
    employees = [
        {
            "employeeId": u.get("uid", ""),
            "name": u.get("displayName", ""),
            "email": u.get("email", ""),
            "role": u.get("role", ""),
            "department": u.get("department", ""),
            "assignedUnit": u.get("assignedUnit", ""),
            "status": "Active" if u.get("isActive", True) else "Inactive",
        }
        for u in users
        if u.get("isActive", True) and u.get("role") not in ("super_admin", "reviewer", "read_only")
    ]

    # Also include unique Supported By names from CSV as employees if not already listed
    known_names = {e["name"].lower() for e in employees if e.get("name")}
    for sup_name in options.get("Supported By", []):
        if sup_name.lower() not in known_names:
            known_names.add(sup_name.lower())
            employees.append(
                {
                    "employeeId": f"EMP-{sup_name.upper().replace(' ', '_')}",
                    "name": sup_name,
                    "email": f"{sup_name.lower().replace(' ', '.')}@apdpms.local",
                    "role": "scrutiny_officer",
                    "department": "Scrutiny Support",
                    "assignedUnit": "",
                    "status": "Active",
                }
            )

    return {
        "options": options,
        "employees": employees,
        "slaBands": SLA_BANDS,
    }


def save_dropdown_option(actor: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    cat = str(payload.get("category") or "").strip()
    val = str(payload.get("value") or "").strip()
    if not cat or not val:
        raise ValueError("Category and value are required.")
    with _meta_lock:
        custom_dd = _read_json(DROPDOWNS_FILE, {})
        lst = custom_dd.get(cat, [])
        if val not in lst:
            lst.append(val)
        custom_dd[cat] = lst
        _write_json(DROPDOWNS_FILE, custom_dd)
    append_audit_log(actor, "SAVE_DROPDOWN", "", "", "SUCCESS", f"Added {cat}: {val}")
    return {"saved": True, "category": cat, "value": val}


def get_employees(records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    dd = handle_get_dropdown_options(get_default_open_user(), records)
    return dd["employees"]
