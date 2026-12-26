import csv
import logging
import math
import random
import threading
import time
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from app.integrations.sheet_store import sheet_store
from config import (
    CANONICAL_CSV_HEADERS,
    CSV_FILE_PATH,
    RECORD_HEADER_ALIASES,
    format_date_only,
    format_time_only,
    normalize_permit_type,
)
from sla import evaluate_record_sla
from store_meta import append_audit_log, get_audit_logs_for_record

logger = logging.getLogger("dashtalk.csv_store")

_store_lock = threading.RLock()
_cached_records: Optional[List[Dict[str, Any]]] = None
_cached_mtime: Optional[float] = None
_cached_sheet_sync: Optional[float] = None


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _build_header_index_map(header_row: List[str]) -> Dict[str, int]:
    lower_headers = [str(h or "").strip().lower() for h in header_row]
    col_map: Dict[str, int] = {}
    for field, aliases in RECORD_HEADER_ALIASES.items():
        found_idx = -1
        for alias in aliases:
            low_alias = alias.lower()
            if low_alias in lower_headers:
                found_idx = lower_headers.index(low_alias)
                break
        col_map[field] = found_idx
    return col_map


def _normalize_record(
    get_val: Callable[[str], Any],
    row_number: int,
    r_idx: int,
    now_ms: int,
) -> Optional[Dict[str, Any]]:
    file_no = str(get_val("fileNo") or "").strip()
    ticket_no = str(get_val("ticketNo") or "").strip()
    rec_id_raw = str(get_val("recordId") or "").strip()
    if not file_no and not ticket_no and not rec_id_raw:
        return None

    sno_raw = str(get_val("sNo") or "").strip()
    try:
        sno_val = int(float(sno_raw)) if sno_raw else r_idx
    except ValueError:
        sno_val = r_idx

    resub_raw = str(get_val("resubmissionCount") or "").strip()
    try:
        resub_val = int(float(resub_raw)) if resub_raw else 0
    except ValueError:
        resub_val = 0

    rec: Dict[str, Any] = {
        "rowNumber": row_number,
        "sNo": sno_val,
        "fileNo": file_no,
        "fileSentDate": format_date_only(get_val("fileSentDate")),
        "fileAssignedConsole": format_date_only(get_val("fileAssignedConsole")),
        "startDate": format_date_only(get_val("startDate")),
        "startTime": format_time_only(get_val("startTime")),
        "ticketNo": ticket_no,
        "permitType": normalize_permit_type(get_val("permitType")),
        "application": str(get_val("application") or "").strip(),
        "proposalCategory": str(get_val("proposalCategory") or "").strip(),
        "supportReason": str(get_val("supportReason") or "").strip(),
        "supportedBy": str(get_val("supportedBy") or "").strip(),
        "fileStatus": str(get_val("fileStatus") or "Pending").strip() or "Pending",
        "endDate": format_date_only(get_val("endDate")),
        "endTime": format_time_only(get_val("endTime")),
        "rawTotalHours": str(get_val("rawTotalHours") or "").strip(),
        "remarks": str(get_val("remarks") or "").strip(),
        "sla": str(get_val("sla") or "").strip(),
        "resubmissionCount": resub_val,
        "assignedTo": str(get_val("assignedTo") or "").strip(),
        "recordId": rec_id_raw or f"SCR-{100000 + r_idx}",
        "parentRecordId": str(get_val("parentRecordId") or "").strip(),
        "activityType": str(get_val("activityType") or "Initial").strip(),
        "createdAt": str(get_val("createdAt") or "").strip(),
        "updatedAt": str(get_val("updatedAt") or "").strip(),
        "createdBy": str(get_val("createdBy") or "").strip(),
        "updatedBy": str(get_val("updatedBy") or "").strip(),
    }

    evaluate_record_sla(rec, now_ms)
    return rec


def _read_from_sheet_store() -> Optional[List[Dict[str, Any]]]:
    global _cached_records, _cached_sheet_sync
    try:
        sheet_store.ensure_loaded()
        rows = sheet_store.get_rows()
    except Exception as exc:
        logger.warning("Google Sheet sync unavailable (%s); falling back to local CSV.", exc)
        return None

    if not rows:
        return None

    sync_mono = sheet_store._last_sync_mono
    if _cached_records is not None and _cached_sheet_sync == sync_mono:
        return _cached_records

    now_ms = int(time.time() * 1000)
    records: List[Dict[str, Any]] = []
    for idx, row_dict in enumerate(rows, start=1):
        lower_map = {str(k).strip().lower(): v for k, v in row_dict.items()}

        def get_val(field: str, _m: Dict[str, Any] = lower_map) -> Any:
            for alias in RECORD_HEADER_ALIASES.get(field, []):
                val = _m.get(alias.lower())
                if val not in (None, ""):
                    return val
            return ""

        row_num = int(row_dict.get("_row") or (idx + 1))
        rec = _normalize_record(get_val, row_num, idx, now_ms)
        if rec is not None:
            records.append(rec)

    _cached_records = records
    _cached_sheet_sync = sync_mono
    return _cached_records


def read_all_records() -> List[Dict[str, Any]]:
    global _cached_records, _cached_mtime
    with _store_lock:
        sheet_records = _read_from_sheet_store()
        if sheet_records is not None:
            return sheet_records

        if not CSV_FILE_PATH.exists():
            _cached_records = []
            _cached_mtime = None
            return []

        mtime = CSV_FILE_PATH.stat().st_mtime
        if _cached_records is not None and _cached_mtime == mtime:
            return _cached_records

        with CSV_FILE_PATH.open("r", encoding="utf-8-sig", newline="") as f:
            reader = csv.reader(f)
            rows = list(reader)

        if len(rows) <= 1:
            _cached_records = []
            _cached_mtime = mtime
            return []

        col_map = _build_header_index_map(rows[0])
        now_ms = int(time.time() * 1000)
        records: List[Dict[str, Any]] = []

        for r_idx in range(1, len(rows)):
            row = rows[r_idx]

            def get_val(field: str, _row: List[str] = row) -> Any:
                idx = col_map.get(field, -1)
                return _row[idx] if (idx != -1 and idx < len(_row)) else ""

            rec = _normalize_record(get_val, r_idx + 1, r_idx, now_ms)
            if rec is not None:
                records.append(rec)

        _cached_records = records
        _cached_mtime = mtime
        return _cached_records


def _write_all_records(records: List[Dict[str, Any]]) -> None:
    global _cached_records, _cached_mtime
    with _store_lock:
        CSV_FILE_PATH.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = CSV_FILE_PATH.with_suffix(".csv.tmp")
        headers = [hdr for _, hdr in CANONICAL_CSV_HEADERS]
        with tmp_path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(headers)
            for idx, rec in enumerate(records, start=2):
                rec["rowNumber"] = idx
                row = []
                for field, _ in CANONICAL_CSV_HEADERS:
                    if field == "rawTotalHours":
                        val = rec.get("totalHours") if rec.get("totalHours") not in ("", None) else rec.get("rawTotalHours", "")
                    else:
                        val = rec.get(field, "")
                    row.append("" if val is None else val)
                writer.writerow(row)
        tmp_path.replace(CSV_FILE_PATH)
        _cached_records = records
        _cached_mtime = CSV_FILE_PATH.stat().st_mtime


def can_access_record(user: Dict[str, Any], rec: Dict[str, Any]) -> bool:
    if not user or not user.get("permissions"):
        return False
    if user["permissions"].get("view_all_records"):
        return True

    u_name = str(user.get("displayName") or "").strip().lower()
    u_email = str(user.get("email") or "").strip().lower()
    assigned_ids = user.get("assignedApplicationIds") or []

    if (
        rec.get("recordId") in assigned_ids
        or rec.get("fileNo") in assigned_ids
        or (rec.get("ticketNo") and rec.get("ticketNo") in assigned_ids)
        or (rec.get("application") and rec.get("application") in assigned_ids)
    ):
        return True

    return (
        (bool(u_name) and str(rec.get("supportedBy") or "").strip().lower() == u_name)
        or (bool(u_name) and str(rec.get("assignedTo") or "").strip().lower() == u_name)
        or (bool(u_email) and str(rec.get("createdBy") or "").strip().lower() == u_email)
    )


def filter_records(records: List[Dict[str, Any]], filters: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    filters = filters or {}
    q = str(filters.get("query") or "").strip().lower()

    def _as_list(val: Any) -> List[str]:
        if not val:
            return []
        if isinstance(val, list):
            return [str(x) for x in val if x is not None and str(x) != ""]
        return [str(val)]

    pt_list = [normalize_permit_type(x) for x in _as_list(filters.get("permitType"))]
    app_list = _as_list(filters.get("application"))
    pc_list = _as_list(filters.get("proposalCategory"))
    sr_list = _as_list(filters.get("supportReason"))
    fs_list = _as_list(filters.get("fileStatus"))
    sla_list = _as_list(filters.get("sla"))
    sb_list = _as_list(filters.get("supportedBy"))
    at_list = _as_list(filters.get("assignedTo"))

    ticket_q = str(filters.get("ticketNo") or "").lower()
    file_q = str(filters.get("fileNo") or "").lower()
    rec_q = str(filters.get("recordId") or "").lower()
    start_date = str(filters.get("startDate") or "")
    end_date = str(filters.get("endDate") or "")
    start_time = str(filters.get("startTime") or "")
    end_time = str(filters.get("endTime") or "")

    out: List[Dict[str, Any]] = []
    for r in records:
        if q:
            hay = " ".join(
                [
                    str(r.get("recordId") or ""),
                    str(r.get("ticketNo") or ""),
                    str(r.get("fileNo") or ""),
                    str(r.get("supportedBy") or ""),
                    str(r.get("assignedTo") or ""),
                    str(r.get("remarks") or ""),
                    str(r.get("supportReason") or ""),
                ]
            ).lower()
            if q not in hay:
                continue
        if ticket_q and ticket_q not in str(r.get("ticketNo") or "").lower():
            continue
        if file_q and file_q not in str(r.get("fileNo") or "").lower():
            continue
        if rec_q and rec_q not in str(r.get("recordId") or "").lower():
            continue
        if pt_list and r.get("permitType") not in pt_list:
            continue
        if app_list and r.get("application") not in app_list:
            continue
        if pc_list and r.get("proposalCategory") not in pc_list:
            continue
        if sr_list and r.get("supportReason") not in sr_list:
            continue
        if fs_list and r.get("fileStatus") not in fs_list:
            continue
        if sla_list and r.get("sla") not in sla_list:
            continue
        if sb_list and r.get("supportedBy") not in sb_list:
            continue
        if at_list and r.get("assignedTo") not in at_list:
            continue

        r_start_date = r.get("startDate") or ""
        if start_date and (not r_start_date or r_start_date < start_date):
            continue
        if end_date and (not r_start_date or r_start_date > end_date):
            continue
        if start_time:
            r_t_start = r.get("startTime") or "00:00"
            if start_date:
                if r_start_date == start_date and r_t_start < start_time:
                    continue
            elif r_t_start < start_time:
                continue
        if end_time:
            r_t_end = r.get("startTime") or "00:00"
            if end_date:
                if r_start_date == end_date and r_t_end > end_time:
                    continue
            elif r_t_end > end_time:
                continue

        out.append(r)
    return out


def search_records(
    user: Dict[str, Any],
    payload: Optional[Dict[str, Any]] = None,
    preloaded_filtered: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    payload = payload or {}
    if preloaded_filtered is not None:
        filtered = list(preloaded_filtered)
    else:
        all_recs = read_all_records()
        accessible = [r for r in all_recs if can_access_record(user, r)]
        filtered = filter_records(accessible, payload)

    reverse = str(payload.get("sortDir") or "desc").lower() != "asc"
    filtered.sort(
        key=lambda r: (f"{r.get('startDate') or ''} {r.get('startTime') or ''}", int(r.get("sNo") or 0)),
        reverse=reverse,
    )

    page = max(1, int(payload.get("page") or 1))
    page_size = min(200, max(1, int(payload.get("pageSize") or 20)))

    if payload.get("groupByFile"):
        groups_map: Dict[str, List[Dict[str, Any]]] = {}
        group_keys: List[str] = []
        for rec in filtered:
            key = str(rec.get("fileNo") or rec.get("recordId") or "").strip().lower()
            if key not in groups_map:
                groups_map[key] = []
                group_keys.append(key)
            groups_map[key].append(rec)

        grouped_items: List[Dict[str, Any]] = []
        for k in group_keys:
            lst = groups_map[k]
            latest = lst[0]
            handlers: List[str] = []
            issues: List[str] = []
            max_resub = 0
            for item in lst:
                sb = item.get("supportedBy")
                if sb and sb not in handlers:
                    handlers.append(sb)
                sr = item.get("supportReason")
                if sr and sr not in issues:
                    issues.append(sr)
                rc = int(item.get("resubmissionCount") or 0)
                if rc > max_resub:
                    max_resub = rc

            grouped_items.append(
                {
                    "recordId": latest.get("recordId"),
                    "fileNo": latest.get("fileNo"),
                    "ticketNo": latest.get("ticketNo"),
                    "permitType": latest.get("permitType"),
                    "supportReason": latest.get("supportReason"),
                    "issues": issues,
                    "supportedBy": ", ".join(handlers) if handlers else latest.get("supportedBy"),
                    "handlers": handlers,
                    "startDate": latest.get("startDate"),
                    "resubmissionCount": max_resub,
                    "fileStatus": latest.get("fileStatus"),
                    "sla": latest.get("sla"),
                    "slaBreached": latest.get("slaBreached"),
                    "slaCompliant": latest.get("slaCompliant"),
                    "entryCount": len(lst),
                    "history": [
                        {
                            "recordId": h.get("recordId"),
                            "ticketNo": h.get("ticketNo"),
                            "supportReason": h.get("supportReason"),
                            "supportedBy": h.get("supportedBy"),
                            "startDate": h.get("startDate"),
                            "startTime": h.get("startTime"),
                            "endDate": h.get("endDate"),
                            "endTime": h.get("endTime"),
                            "totalHours": h.get("totalHours"),
                            "resubmissionCount": h.get("resubmissionCount") or 0,
                            "fileStatus": h.get("fileStatus"),
                            "sla": h.get("sla"),
                            "slaBreached": h.get("slaBreached"),
                            "slaCompliant": h.get("slaCompliant"),
                            "remarks": h.get("remarks"),
                        }
                        for h in lst
                    ],
                }
            )

        g_total = len(grouped_items)
        g_total_pages = max(1, math.ceil(g_total / page_size))
        g_items = grouped_items[(page - 1) * page_size : page * page_size]
        return {
            "items": g_items,
            "total": g_total,
            "page": page,
            "pageSize": page_size,
            "totalPages": g_total_pages,
        }

    total = len(filtered)
    total_pages = max(1, math.ceil(total / page_size))
    items = filtered[(page - 1) * page_size : page * page_size]
    return {
        "items": items,
        "total": total,
        "page": page,
        "pageSize": page_size,
        "totalPages": total_pages,
    }


def get_record_details(user: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    record_id = str((payload or {}).get("recordId") or "").strip()
    if not record_id:
        raise ValueError("Record ID is required.")

    all_recs = read_all_records()
    record = next((r for r in all_recs if r.get("recordId") == record_id), None)
    if not record:
        raise ValueError("Ticket not found.")
    if not can_access_record(user, record):
        raise ValueError("Access denied for this record.")

    root_id = record.get("parentRecordId") or record.get("recordId")
    norm_file_no = str(record.get("fileNo") or "").strip().lower()
    related = [
        r
        for r in all_recs
        if r.get("recordId") != record.get("recordId")
        and can_access_record(user, r)
        and (
            r.get("recordId") == root_id
            or r.get("parentRecordId") == root_id
            or (record.get("ticketNo") and r.get("ticketNo") == record.get("ticketNo"))
            or (norm_file_no and str(r.get("fileNo") or "").strip().lower() == norm_file_no)
        )
    ]

    return {
        "record": record,
        "relatedActivities": related,
        "auditLogs": get_audit_logs_for_record(record_id),
    }


def _sync_record_to_sheet_store(rec: Dict[str, Any], append_remote: bool = False) -> None:
    """Sync a newly created or updated record to Google Sheets and the in-memory sheet_store cache."""
    sheet_fields = {csv_col: rec.get(field, "") for field, csv_col in CANONICAL_CSV_HEADERS}
    if append_remote:
        try:
            res = sheet_store.append_row_to_sheet(fields=sheet_fields)
            if res.get("ok"):
                return
        except Exception as exc:
            logger.warning("Could not append to Google Sheet (%s); updating local sheet cache.", exc)
    sheet_store.upsert_local_row(sheet_fields)


def create_record(user: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    if not payload or not str(payload.get("fileNo") or "").strip():
        raise ValueError("File No. is required.")

    with _store_lock:
        all_recs = list(read_all_records())
        max_sno = max((int(r.get("sNo") or 0) for r in all_recs), default=0)
        now = _now_iso()
        norm_new_file_no = str(payload.get("fileNo") or "").strip().lower()
        existing_for_file = [
            r for r in all_recs if str(r.get("fileNo") or "").strip().lower() == norm_new_file_no
        ]
        auto_parent_id = str(payload.get("parentRecordId") or "").strip()
        auto_activity_type = str(payload.get("activityType") or "").strip()
        if existing_for_file:
            if not auto_parent_id:
                first_match = existing_for_file[0]
                auto_parent_id = first_match.get("parentRecordId") or first_match.get("recordId") or ""
            if not auto_activity_type or auto_activity_type == "Initial":
                auto_activity_type = f"Touch #{len(existing_for_file) + 1}"

        new_rec: Dict[str, Any] = {
            "sNo": max_sno + 1,
            "fileNo": str(payload.get("fileNo") or "").strip(),
            "fileSentDate": format_date_only(payload.get("fileSentDate")),
            "fileAssignedConsole": format_date_only(payload.get("fileAssignedConsole")),
            "startDate": format_date_only(payload.get("startDate")),
            "startTime": format_time_only(payload.get("startTime")),
            "ticketNo": str(payload.get("ticketNo") or "").strip(),
            "permitType": normalize_permit_type(payload.get("permitType")),
            "application": str(payload.get("application") or "").strip(),
            "proposalCategory": str(payload.get("proposalCategory") or "").strip(),
            "supportReason": str(payload.get("supportReason") or "").strip(),
            "supportedBy": str(payload.get("supportedBy") or user.get("displayName") or "").strip(),
            "fileStatus": str(payload.get("fileStatus") or "Pending").strip(),
            "endDate": format_date_only(payload.get("endDate")),
            "endTime": format_time_only(payload.get("endTime")),
            "rawTotalHours": "",
            "remarks": str(payload.get("remarks") or "").strip(),
            "sla": "",
            "resubmissionCount": int(payload.get("resubmissionCount") or 0),
            "assignedTo": str(payload.get("assignedTo") or "").strip(),
            "recordId": f"SCR-{str(int(time.time() * 1000))[-6:]}-{random.randint(100, 999)}",
            "parentRecordId": auto_parent_id,
            "activityType": auto_activity_type or "Initial",
            "createdAt": now,
            "updatedAt": now,
            "createdBy": user.get("email", ""),
            "updatedBy": user.get("email", ""),
        }

        evaluate_record_sla(new_rec, int(time.time() * 1000))
        all_recs.append(new_rec)
        _write_all_records(all_recs)
        _sync_record_to_sheet_store(new_rec, append_remote=True)
        append_audit_log(user, "CREATE", new_rec["fileNo"], new_rec["recordId"], "SUCCESS", "Created record")
        return new_rec


def update_record(user: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    record_id = str((payload or {}).get("recordId") or "").strip()
    if not record_id:
        raise ValueError("Record ID is required.")

    with _store_lock:
        all_recs = list(read_all_records())
        idx = next((i for i, r in enumerate(all_recs) if r.get("recordId") == record_id), None)
        if idx is None:
            raise ValueError("Record not found.")
        existing = all_recs[idx]
        if not can_access_record(user, existing):
            raise ValueError("Access denied for this record.")

        now = _now_iso()
        is_existing_resolved = str(existing.get("fileStatus") or "").lower() == "resolved"

        if not payload.get("directEdit") and (is_existing_resolved or payload.get("createLinkedActivity")):
            max_sno = max((int(r.get("sNo") or 0) for r in all_recs), default=0)
            linked: Dict[str, Any] = {
                "sNo": max_sno + 1,
                "fileNo": str(payload.get("fileNo") or existing.get("fileNo") or "").strip(),
                "fileSentDate": format_date_only(payload.get("fileSentDate", existing.get("fileSentDate"))),
                "fileAssignedConsole": format_date_only(
                    payload.get("fileAssignedConsole", existing.get("fileAssignedConsole"))
                ),
                "startDate": format_date_only(payload.get("startDate", existing.get("startDate"))),
                "startTime": format_time_only(payload.get("startTime", existing.get("startTime"))),
                "ticketNo": str(payload.get("ticketNo", existing.get("ticketNo")) or "").strip(),
                "permitType": normalize_permit_type(payload.get("permitType", existing.get("permitType"))),
                "application": str(payload.get("application", existing.get("application")) or "").strip(),
                "proposalCategory": str(payload.get("proposalCategory", existing.get("proposalCategory")) or "").strip(),
                "supportReason": str(payload.get("supportReason", existing.get("supportReason")) or "").strip(),
                "supportedBy": str(payload.get("supportedBy", existing.get("supportedBy")) or "").strip(),
                "fileStatus": str(payload.get("fileStatus") or "Pending").strip(),
                "endDate": format_date_only(payload.get("endDate", "")),
                "endTime": format_time_only(payload.get("endTime", "")),
                "rawTotalHours": "",
                "remarks": str(payload.get("remarks") or "").strip(),
                "sla": "",
                "resubmissionCount": int(payload.get("resubmissionCount", existing.get("resubmissionCount")) or 0),
                "assignedTo": str(payload.get("assignedTo", existing.get("assignedTo")) or "").strip(),
                "recordId": f"ACT-{str(int(time.time() * 1000))[-6:]}-{random.randint(100, 999)}",
                "parentRecordId": existing.get("parentRecordId") or existing.get("recordId") or "",
                "activityType": "Follow-up",
                "createdAt": now,
                "updatedAt": now,
                "createdBy": user.get("email", ""),
                "updatedBy": user.get("email", ""),
            }
            evaluate_record_sla(linked, int(time.time() * 1000))
            all_recs.append(linked)
            _write_all_records(all_recs)
            _sync_record_to_sheet_store(linked, append_remote=True)
            append_audit_log(
                user,
                "LINKED_ACTIVITY",
                linked["fileNo"],
                linked["recordId"],
                "SUCCESS",
                str(payload.get("modificationReason") or "Linked activity"),
            )
            return {"mode": "linked_activity_created", "record": linked}

        updated = dict(existing)
        for k, v in payload.items():
            if k in ("recordId", "rowNumber", "directEdit", "createLinkedActivity", "modificationReason"):
                continue
            updated[k] = v

        updated["permitType"] = normalize_permit_type(updated.get("permitType"))
        updated["startDate"] = format_date_only(updated.get("startDate"))
        updated["endDate"] = format_date_only(updated.get("endDate"))
        updated["fileSentDate"] = format_date_only(updated.get("fileSentDate"))
        updated["fileAssignedConsole"] = format_date_only(updated.get("fileAssignedConsole"))
        updated["startTime"] = format_time_only(updated.get("startTime"))
        updated["endTime"] = format_time_only(updated.get("endTime"))
        updated["resubmissionCount"] = int(updated.get("resubmissionCount") or 0)
        updated["updatedAt"] = now
        updated["updatedBy"] = user.get("email", "")

        evaluate_record_sla(updated, int(time.time() * 1000))
        all_recs[idx] = updated
        _write_all_records(all_recs)
        _sync_record_to_sheet_store(updated, append_remote=False)

        action_name = "STATUS_CHANGE" if existing.get("fileStatus") != updated.get("fileStatus") else "UPDATE"
        append_audit_log(
            user,
            action_name,
            str(updated.get("fileNo") or ""),
            str(updated.get("recordId") or ""),
            "SUCCESS",
            str(payload.get("modificationReason") or "Updated record"),
        )
        return {"mode": "updated_in_place", "record": updated}


def review_record(user: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    merged = dict(payload or {})
    merged["directEdit"] = True
    if not merged.get("modificationReason"):
        merged["modificationReason"] = f"Reviewed by {user.get('displayName', 'Portal')}"
    return update_record(user, merged)


def delete_record(user: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    record_id = str((payload or {}).get("recordId") or "").strip()
    if not record_id:
        raise ValueError("Record ID is required.")
    with _store_lock:
        all_recs = list(read_all_records())
        idx = next((i for i, r in enumerate(all_recs) if r.get("recordId") == record_id), None)
        if idx is None:
            raise ValueError("Record not found.")
        target = all_recs.pop(idx)
        _write_all_records(all_recs)
        append_audit_log(
            user,
            "DELETE",
            str(target.get("fileNo") or ""),
            record_id,
            "SUCCESS",
            "Deleted record",
        )
        return {"deleted": True, "recordId": record_id}


def export_report(user: Dict[str, Any], payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    all_recs = read_all_records()
    accessible = [r for r in all_recs if can_access_record(user, r)]
    filtered = filter_records(accessible, payload)
    append_audit_log(user, "EXPORT", "", "", "SUCCESS", f"Exported {len(filtered)} records")
    return {"records": filtered}
