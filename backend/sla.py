import math
import re
import time
from datetime import datetime
from typing import Any, Dict, Optional


def parse_raw_duration_hours(raw: Any) -> Optional[float]:
    if raw is None or raw == "":
        return None
    if isinstance(raw, (int, float)) and not math.isnan(raw):
        return round(float(raw), 2)
    s = str(raw).strip().lower()
    if not s:
        return None

    hr_min_match = re.match(
        r"^(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours|h)\s+(\d+(?:\.\d+)?)\s*(?:min|mins|m)",
        s,
    )
    if hr_min_match:
        hrs = float(hr_min_match.group(1)) + float(hr_min_match.group(2)) / 60.0
        return round(hrs, 2)

    min_match = re.match(r"^(\d+(?:\.\d+)?)\s*(?:min|mins|m)", s)
    if min_match:
        return round(float(min_match.group(1)) / 60.0, 2)

    hr_match = re.match(r"^(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours|h)", s)
    if hr_match:
        return round(float(hr_match.group(1)), 2)

    try:
        num = float(s)
        if not math.isnan(num) and num >= 0:
            return round(num, 2)
    except ValueError:
        pass
    return None


def classify_sla_band(hours: Optional[float]) -> Dict[str, Any]:
    if hours is None or math.isnan(hours):
        return {"label": "End Date & Time required", "compliant": None}
    if hours < 2:
        return {"label": "Less than 2 hours", "compliant": True}
    if hours < 4:
        return {"label": "2 to 4 hours", "compliant": True}
    if hours <= 8:
        return {"label": "4 to 8 hours", "compliant": True}
    return {"label": "More than 8 hours", "compliant": False}


def compute_sla_score(hours: Optional[float]) -> Optional[float]:
    if hours is None or math.isnan(hours):
        return None
    h = max(0.0, float(hours))
    if h < 2:
        return 100.0
    if h < 4:
        return round(90.0 - ((h - 2.0) / 2.0) * 15.0, 1)
    if h <= 8:
        return round(75.0 - ((h - 4.0) / 4.0) * 25.0, 1)
    return max(0.0, round(40.0 - (h - 8.0) * 1.5, 1))


def _parse_dt(date_str: str, time_str: str) -> Optional[datetime]:
    if not date_str:
        return None
    t = time_str or "00:00"
    if len(t) == 5:
        t = f"{t}:00"
    try:
        return datetime.fromisoformat(f"{date_str}T{t}")
    except ValueError:
        return None


def evaluate_record_sla(rec: Dict[str, Any], now_ms: Optional[int] = None) -> Dict[str, Any]:
    status_norm = str(rec.get("fileStatus") or "").strip().lower()
    support_hours: Optional[float] = None
    sent_to_end_hours: Optional[float] = None
    computed_hours: Optional[float] = None

    if status_norm == "resolved":
        start_date = rec.get("startDate") or ""
        end_date = rec.get("endDate") or ""
        start_time = rec.get("startTime") or ""
        end_time = rec.get("endTime") or ""
        file_sent_date = rec.get("fileSentDate") or ""

        if start_date and end_date:
            start_dt = _parse_dt(start_date, start_time or "00:00")
            end_dt = _parse_dt(end_date, end_time or "00:00")
            if start_dt and end_dt and end_dt >= start_dt:
                support_hours = round((end_dt - start_dt).total_seconds() / 3600.0, 2)

        if file_sent_date and end_date:
            sent_time = start_time if (file_sent_date == start_date and start_time) else "09:00"
            sent_dt = _parse_dt(file_sent_date, sent_time)
            end_dt_sent = _parse_dt(end_date, end_time or "18:00")
            if sent_dt and end_dt_sent and end_dt_sent >= sent_dt:
                sent_to_end_hours = round((end_dt_sent - sent_dt).total_seconds() / 3600.0, 2)

        if support_hours is not None and sent_to_end_hours is not None:
            computed_hours = max(support_hours, sent_to_end_hours)
        elif sent_to_end_hours is not None:
            computed_hours = sent_to_end_hours
        elif support_hours is not None:
            computed_hours = support_hours

        if computed_hours is None and rec.get("rawTotalHours") not in (None, ""):
            computed_hours = parse_raw_duration_hours(rec.get("rawTotalHours"))

    sla_label = rec.get("fileStatus") or "Pending"
    sla_compliant: Optional[bool] = None
    sla_score: Optional[float] = None

    if status_norm == "resolved":
        band = classify_sla_band(computed_hours)
        sla_label = band["label"]
        sla_compliant = band["compliant"]
        sla_score = compute_sla_score(computed_hours)

        existing_sla = str(rec.get("sla") or "").strip()
        if existing_sla and (computed_hours is None or sla_label == "End Date & Time required"):
            sla_label = existing_sla
            low_label = existing_sla.lower()
            sla_compliant = "more than 8" not in low_label
            if "less than 2" in low_label:
                sla_score = 100.0
            elif "2 to 4" in low_label:
                sla_score = 82.5
            elif "4 to 8" in low_label:
                sla_score = 62.5
            elif "more than 8" in low_label:
                sla_score = 25.0
            else:
                sla_score = 100.0 if sla_compliant else 0.0

    pending_aging_hours: Optional[float] = None
    if status_norm != "resolved" and (rec.get("startDate") or rec.get("fileSentDate")):
        aging_base_date = rec.get("fileSentDate") or rec.get("startDate") or ""
        aging_base_time = (
            rec.get("startTime")
            if (aging_base_date == rec.get("startDate") and rec.get("startTime"))
            else "09:00"
        )
        s_dt = _parse_dt(aging_base_date, aging_base_time)
        if s_dt:
            now_s = (now_ms / 1000.0) if now_ms is not None else time.time()
            pending_aging_hours = max(0.0, round((now_s - s_dt.timestamp()) / 3600.0, 2))

    rec["supportHours"] = support_hours if (status_norm == "resolved" and support_hours is not None) else ""
    rec["sentToEndHours"] = sent_to_end_hours if (status_norm == "resolved" and sent_to_end_hours is not None) else ""
    rec["totalHours"] = computed_hours if (status_norm == "resolved" and computed_hours is not None) else ""
    rec["computedHours"] = computed_hours
    rec["sla"] = sla_label
    rec["slaCompliant"] = sla_compliant
    rec["slaScore"] = sla_score
    rec["slaBreached"] = (sla_compliant is False) if status_norm == "resolved" else False
    rec["pendingAgingHours"] = pending_aging_hours
    return rec
