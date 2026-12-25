import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
CSV_FILE_PATH = Path(
    os.environ.get("CSV_FILE_PATH", str(PROJECT_ROOT / "Scny-rpt - Sheet1.csv"))
).resolve()
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_TIMEZONE = "Asia/Kolkata"

SYSTEM_RECORD_COLUMNS = [
    "Record ID",
    "Parent Record ID",
    "Activity Type",
    "Created At",
    "Updated At",
    "Created By",
    "Updated By",
]

RECORD_HEADER_ALIASES: Dict[str, List[str]] = {
    "sNo": ["S.No", "S.No.", "SNo"],
    "fileNo": ["File No.", "File No"],
    "fileSentDate": ["File Sent to Scrutiny Date"],
    "fileAssignedConsole": ["File Assigned to Scrutiny Console"],
    "startDate": ["Start Date"],
    "startTime": ["Start Time"],
    "ticketNo": ["Ticket No./Tracker No.", "Ticket No.", "Tracker No."],
    "permitType": ["Permit Type"],
    "application": ["Application"],
    "proposalCategory": ["Proposal Category"],
    "supportReason": ["Scruitny Support Reason", "Scrutiny Support Reason"],
    "supportedBy": ["Supported By"],
    "fileStatus": ["File Status"],
    "endDate": ["End Date"],
    "endTime": ["End Time"],
    "rawTotalHours": ["Total Hours"],
    "remarks": ["Remarks"],
    "sla": ["Time Taken (SLA)"],
    "resubmissionCount": ["File Rubmission Count", "File Resubmission Count"],
    "assignedTo": ["Assigned to", "Assigned To"],
    "recordId": ["Record ID"],
    "parentRecordId": ["Parent Record ID"],
    "activityType": ["Activity Type"],
    "createdAt": ["Created At"],
    "updatedAt": ["Updated At"],
    "createdBy": ["Created By"],
    "updatedBy": ["Updated By"],
}

CANONICAL_CSV_HEADERS = [
    ("sNo", "S.No"),
    ("fileNo", "File No."),
    ("fileSentDate", "File Sent to Scrutiny Date"),
    ("fileAssignedConsole", "File Assigned to Scrutiny Console"),
    ("startDate", "Start Date"),
    ("startTime", "Start Time"),
    ("ticketNo", "Ticket No./Tracker No."),
    ("permitType", "Permit Type"),
    ("application", "Application"),
    ("proposalCategory", "Proposal Category"),
    ("supportReason", "Scruitny Support Reason"),
    ("supportedBy", "Supported By"),
    ("fileStatus", "File Status"),
    ("endDate", "End Date"),
    ("endTime", "End Time"),
    ("rawTotalHours", "Total Hours"),
    ("remarks", "Remarks"),
    ("sla", "Time Taken (SLA)"),
    ("resubmissionCount", "File Rubmission Count"),
    ("assignedTo", "Assigned to"),
    ("recordId", "Record ID"),
    ("parentRecordId", "Parent Record ID"),
    ("activityType", "Activity Type"),
    ("createdAt", "Created At"),
    ("updatedAt", "Updated At"),
    ("createdBy", "Created By"),
    ("updatedBy", "Updated By"),
]

ROLE_PERMISSIONS: Dict[str, Dict[str, bool]] = {
    "super_admin": {
        "create_records": True,
        "edit_records": True,
        "delete_records": True,
        "view_assigned_records": True,
        "view_all_records": True,
        "review_records": True,
        "export_records": True,
        "manage_users": True,
        "view_audit_logs": True,
    },
    "administrator": {
        "create_records": True,
        "edit_records": True,
        "delete_records": True,
        "view_assigned_records": True,
        "view_all_records": True,
        "review_records": True,
        "export_records": True,
        "manage_users": False,
        "view_audit_logs": True,
    },
    "scrutiny_officer": {
        "create_records": True,
        "edit_records": True,
        "delete_records": False,
        "view_assigned_records": True,
        "view_all_records": False,
        "review_records": False,
        "export_records": True,
        "manage_users": False,
        "view_audit_logs": False,
    },
    "reviewer": {
        "create_records": False,
        "edit_records": False,
        "delete_records": False,
        "view_assigned_records": True,
        "view_all_records": True,
        "review_records": False,
        "export_records": True,
        "manage_users": False,
        "view_audit_logs": False,
    },
    "read_only": {
        "create_records": False,
        "edit_records": False,
        "delete_records": False,
        "view_assigned_records": True,
        "view_all_records": True,
        "review_records": False,
        "export_records": True,
        "manage_users": False,
        "view_audit_logs": False,
    },
}

DEFAULT_DROPDOWNS: Dict[str, List[str]] = {
    "Permit Type": ["Building Permission", "Layout Permission", "Occupancy Permission"],
    "Application": ["APDPMS2.0", "APDPMS 1.0"],
    "Proposal Category": [
        "Low rise building Single Building",
        "Low rise building Mutiple Building",
        "Layout Application (< =25 acres)",
        "Group development (>=4000 sqm (net plot area) , <=24 m height)",
        "High Rise Building",
    ],
    "Scrutiny Support Reason": [
        "Scrutiny Passed, Printing Failed",
        "File Not Responding/ Scrutiny Stuck",
        "Scrutiny Failed Details",
        "PDF Editing",
        "Fatal Error during Scrutiny",
    ],
    "File Status": ["Resolved", "Pending", "In Progress", "On Hold"],
}

SLA_BANDS = [
    {"key": "UNDER_2H", "label": "Less than 2 hours", "minHours": 0, "maxHours": 2, "compliant": True},
    {"key": "2_TO_4H", "label": "2 to 4 hours", "minHours": 2, "maxHours": 4, "compliant": True},
    {"key": "4_TO_8H", "label": "4 to 8 hours", "minHours": 4, "maxHours": 8, "compliant": True},
    {"key": "OVER_8H", "label": "More than 8 hours", "minHours": 8, "maxHours": None, "compliant": False},
]


def normalize_permit_type(val: Any) -> str:
    s = str(val or "").strip()
    if not s:
        return ""
    lower = s.lower()
    if lower in ("bp", "building", "building permission", "building permit"):
        return "Building Permission"
    if lower in ("lp", "layout", "layout permission", "layout approval"):
        return "Layout Permission"
    if lower in ("oc", "occupancy", "occupancy permission", "occupancy certificate"):
        return "Occupancy Permission"
    return s


def normalize_role(role: Any) -> str:
    r = str(role or "").strip().lower()
    if r in ("admin", "super admin", "super_admin"):
        return "super_admin"
    if r in ("owner", "administrator"):
        return "administrator"
    if r in (
        "team",
        "user",
        "support engineer",
        "support_engineer",
        "it support",
        "scrutiny officer",
        "scrutiny_officer",
    ):
        return "scrutiny_officer"
    if r in ("reviewer", "viewer", "read only", "read_only"):
        return "reviewer"
    return "reviewer"


def get_permissions_for_role(role: Any) -> Dict[str, bool]:
    norm = normalize_role(role)
    return ROLE_PERMISSIONS.get(norm, ROLE_PERMISSIONS["read_only"])


def format_date_only(val: Any) -> str:
    if not val:
        return ""
    s = str(val).strip()
    if not s:
        return ""
    if re.match(r"^\d{4}-\d{2}-\d{2}", s):
        return s[:10]
    for fmt in ("%d-%b-%y", "%d-%b-%Y", "%d/%m/%Y", "%d-%m-%Y", "%m/%d/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).strftime("%Y-%m-%d")
    except ValueError:
        return s


def format_time_only(val: Any) -> str:
    if not val:
        return ""
    s = str(val).strip()
    if not s:
        return ""
    m = re.match(r"^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$", s, re.IGNORECASE)
    if m:
        hh = int(m.group(1))
        mm = m.group(2)
        ap = m.group(3).upper()
        if ap == "PM" and hh < 12:
            hh += 12
        if ap == "AM" and hh == 12:
            hh = 0
        return f"{hh:02d}:{mm}"
    m2 = re.match(r"^(\d{1,2}):(\d{2})", s)
    if m2:
        hh = int(m2.group(1))
        mm = m2.group(2)
        return f"{hh:02d}:{mm}"
    return s
