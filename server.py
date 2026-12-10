import base64
import binascii
import csv
import hashlib
import json
import os
import posixpath
import re
import secrets
import threading
import uuid
import zipfile
import xml.etree.ElementTree as ET
from io import BytesIO, StringIO
from http.cookies import SimpleCookie
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

from dsa.data_structures import LinkedList, Stack, Queue, BinarySearchTree, AVLTree, MinHeap
from dsa.algorithms import (
    linear_search,
    binary_search,
    merge_sort,
    quick_sort,
    inorder_traversal,
    level_order_traversal,
    greedy_suggest_adviser,
    divide_and_conquer_closest_slots,
    dp_weighted_interval_scheduling,
    exhaustive_conflict_free_slots,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("EASE_DB_PATH", os.path.join(BASE_DIR, "data", "ease_db.json"))
STATIC_DIR = os.path.join(BASE_DIR, "static")
TEMPLATES_DIR = os.path.join(BASE_DIR, "templates")
SCHOOL_EMAIL_DOMAIN = "@g.batstate-u.edu.ph"
MAX_APPOINTMENTS_PER_HOUR = 5
PASSWORD_HASH_ITERATIONS = 310000

# In-memory DSA structures synchronized with JSON DB
ACTION_STACK = Stack()
WAITLIST_QUEUE = Queue()
APPOINTMENT_LOCK = threading.Lock()
SESSION_LOCK = threading.Lock()
SESSIONS = {}


def make_student_username(name, sr_code):
    name = str(name or "").strip()
    if "," in name:
        name = name.split(",", 1)[1].strip()
    first_name = name.split()[0] if name else ""
    sr_digits = "".join(character for character in str(sr_code or "") if character.isdigit())
    if not first_name or len(sr_digits) < 3:
        return ""
    return f"{first_name.lower()}{sr_digits[-3:]}"


def hash_password(password):
    salt = secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PASSWORD_HASH_ITERATIONS
    )
    return "pbkdf2_sha256${}${}${}".format(
        PASSWORD_HASH_ITERATIONS,
        base64.urlsafe_b64encode(salt).decode("ascii"),
        base64.urlsafe_b64encode(derived).decode("ascii"),
    )


def verify_password(user, password):
    if not isinstance(password, str):
        return False
    encoded = user.get("password_hash")
    if not encoded:
        legacy_password = user.get("password", "")
        return bool(legacy_password) and secrets.compare_digest(str(legacy_password), password)
    try:
        algorithm, iterations, salt, expected = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        derived = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            base64.urlsafe_b64decode(salt.encode("ascii")),
            int(iterations),
        )
        return secrets.compare_digest(
            base64.urlsafe_b64encode(derived).decode("ascii"), expected
        )
    except (ValueError, TypeError, binascii.Error):
        return False


def public_user(user):
    return {
        key: value for key, value in user.items()
        if key not in ("password", "password_hash")
    }


def _new_database():
    email = os.environ.get("EASE_ADMIN_EMAIL", "").strip().lower()
    password = os.environ.get("EASE_ADMIN_PASSWORD", "")
    if not email or len(password) < 12:
        raise RuntimeError(
            "A new database requires EASE_ADMIN_EMAIL and an EASE_ADMIN_PASSWORD "
            "of at least 12 characters."
        )
    return {
        "users": [{
            "id": f"admin-{uuid.uuid4().hex[:8]}",
            "role": "admin",
            "name": "Administrator",
            "username": email,
            "email": email,
            "password_hash": hash_password(password),
            "status": "Active",
            "theme": "light",
            "avatar": "",
        }],
        "appointments": [],
        "availability": [],
        "periods": [],
        "notifications": [],
        "valid_emails": [],
        "roster": [],
    }


def load_db():
    if not os.path.exists(DB_PATH):
        data = _new_database()
        save_db(data)
        return data
    with open(DB_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    changed = False
    if "valid_emails" not in data:
        data["valid_emails"] = sorted({
            u.get("email", "").strip().lower()
            for u in data["users"]
            if u.get("role") in ("student", "adviser")
            and u.get("email", "").strip().lower().endswith(SCHOOL_EMAIL_DOMAIN)
        })
        changed = True
    if "roster" not in data:
        data["roster"] = []
        changed = True
    for user in data["users"]:
        if user.get("role") != "student":
            continue
        email = user.get("email", "").strip().lower()
        if "@" not in email:
            continue
        sr_code = email.split("@", 1)[0]
        username = make_student_username(user.get("name"), sr_code)
        if not username:
            continue
        previous_username = user.get("username", "")
        if previous_username and previous_username.lower() != username:
            aliases = user.setdefault("username_aliases", [])
            if previous_username not in aliases:
                aliases.append(previous_username)
                changed = True
        if user.get("student_id") != sr_code:
            user["student_id"] = sr_code
            changed = True
        if previous_username != username:
            user["username"] = username
            changed = True
    if changed:
        save_db(data)
    return data


def save_db(data):
    directory = os.path.dirname(DB_PATH)
    if directory:
        os.makedirs(directory, exist_ok=True)
    with open(DB_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def parse_time_to_min(t_str):
    try:
        dt = datetime.strptime(t_str.strip(), "%I:%M %p")
        return dt.hour * 60 + dt.minute
    except Exception:
        return 480


def parse_clock_minutes(value, inferred_period=""):
    match = re.fullmatch(r"\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*", str(value), re.IGNORECASE)
    if not match:
        raise ValueError("Invalid time.")
    hour = int(match.group(1))
    minute = int(match.group(2) or 0)
    meridiem = (match.group(3) or inferred_period).upper()
    if minute > 59 or hour > 24 or (hour == 24 and minute):
        raise ValueError("Invalid time.")
    if meridiem:
        if hour < 1 or hour > 12:
            raise ValueError("Invalid time.")
        hour = hour % 12 + (12 if meridiem == "PM" else 0)
    elif hour == 24:
        hour = 0
    return hour * 60 + minute


_TIME_RANGE_RE = re.compile(
    r"(?P<start>(?:[01]?\d|2[0-3])(?::[0-5]\d)?\s*(?:AM|PM)?)"
    r"\s*(?:-|–|—|\bto\b)\s*"
    r"(?P<end>(?:[01]?\d|2[0-3])(?::[0-5]\d)?\s*(?:AM|PM)?)",
    re.IGNORECASE
)
_TIME_TOKEN_RE = re.compile(
    r"(?<!\d)(?:[01]?\d|2[0-3])(?::[0-5]\d)?\s*(?:AM|PM)?(?!\w)",
    re.IGNORECASE
)


def _schedule_days(prefix):
    aliases = {
        "m": (0,), "mon": (0,), "monday": (0,),
        "t": (1,), "tu": (1,), "tue": (1,), "tues": (1,), "tuesday": (1,),
        "w": (2,), "wed": (2,), "wednesday": (2,),
        "th": (3,), "thu": (3,), "thur": (3,), "thurs": (3,), "thursday": (3,),
        "r": (3,),
        "f": (4,), "fri": (4,), "friday": (4,),
        "sa": (5,), "sat": (5,), "saturday": (5,),
        "su": (6,), "sun": (6,), "sunday": (6,),
        "mw": (0, 2), "mwf": (0, 2, 4), "wf": (2, 4),
        "tth": (1, 3), "tr": (1, 3), "tuth": (1, 3), "tue thu": (1, 3),
        "mtwrf": (0, 1, 2, 3, 4), "mtwf": (0, 1, 2, 4), "twtf": (1, 2, 3, 4),
    }
    days = set()
    for token in re.findall(r"[A-Za-z]+", prefix.lower()):
        days.update(aliases.get(token, ()))
    return sorted(days)


def _parse_schedule_time_range(match):
    return _parse_schedule_time_values(match.group("start"), match.group("end"))


def _parse_schedule_time_values(start_text, end_text):
    start_text, end_text = start_text.strip(), end_text.strip()
    start_period = re.search(r"(AM|PM)\s*$", start_text, re.IGNORECASE)
    end_period = re.search(r"(AM|PM)\s*$", end_text, re.IGNORECASE)
    start = parse_clock_minutes(start_text, end_period.group(1) if end_period else "")
    end = parse_clock_minutes(end_text, start_period.group(1) if start_period else "")
    if end <= start and not start_period and not end_period and end < 12 * 60:
        end += 12 * 60
    if end <= start:
        raise ValueError("End time must be after start time.")
    return start, end


def parse_class_schedule_text(text):
    meetings = []
    issues = []
    for line_number, line in enumerate(str(text or "").splitlines(), 1):
        match = _TIME_RANGE_RE.search(line)
        if match:
            start_text, end_text = match.group("start"), match.group("end")
            prefix = line[:match.start()]
        else:
            times = [
                token for token in _TIME_TOKEN_RE.finditer(line)
                if ":" in token.group() or re.search(r"(AM|PM)", token.group(), re.IGNORECASE)
            ]
            if len(times) < 2:
                continue
            start_text, end_text = times[0].group(), times[1].group()
            prefix = line[:times[0].start()]
        days = _schedule_days(prefix)
        if not days:
            end_position = match.end() if match else times[1].end()
            days = _schedule_days(line[end_position:])
        if not days:
            issues.append(f"Line {line_number}: no weekday was recognized.")
            continue
        try:
            start_min, end_min = _parse_schedule_time_values(start_text, end_text)
        except ValueError:
            issues.append(f"Line {line_number}: invalid class time range.")
            continue
        meetings.extend({
            "day": day,
            "start_min": start_min,
            "end_min": end_min
        } for day in days)
    unique = {
        (item["day"], item["start_min"], item["end_min"]): item
        for item in meetings
    }
    return list(unique.values()), issues


def _xlsx_schedule_text(sheets):
    lines = []
    day_headers = {"day", "days", "weekday", "weekdays", "class day", "days of week"}
    start_headers = {"start", "start time", "from", "time start"}
    end_headers = {"end", "end time", "to", "time end"}

    def time_cell(value):
        text = str(value or "").strip()
        try:
            numeric = float(text)
            if 0 <= numeric < 1:
                minute = round(numeric * 24 * 60)
                return f"{(minute // 60) % 24:02d}:{minute % 60:02d}"
        except ValueError:
            pass
        return text

    for _, rows in sheets:
        header_index = None
        columns = {}
        for index, row in enumerate(rows[:10]):
            headings = [re.sub(r"\s+", " ", str(value or "").strip().lower()) for value in row]
            day_col = next((i for i, value in enumerate(headings) if value in day_headers), None)
            start_col = next((i for i, value in enumerate(headings) if value in start_headers), None)
            end_col = next((i for i, value in enumerate(headings) if value in end_headers), None)
            if day_col is not None and start_col is not None and end_col is not None:
                header_index = index
                columns = {"day": day_col, "start": start_col, "end": end_col}
                break
        if header_index is not None:
            for row in rows[header_index + 1:]:
                values = [str(value or "").strip() for value in row]
                required = max(columns.values())
                if len(values) <= required:
                    continue
                start = time_cell(values[columns["start"]])
                end = time_cell(values[columns["end"]])
                if start and end and values[columns["day"]]:
                    lines.append(f'{values[columns["day"]]} {start} - {end}')
        else:
            for row in rows:
                values = [time_cell(value) for value in row if str(value or "").strip()]
                if values:
                    time_columns = [
                        index for index, value in enumerate(values)
                        if re.fullmatch(r"(?:[01]?\d|2[0-3])(?::[0-5]\d)?\s*(?:AM|PM)?", value, re.IGNORECASE)
                    ]
                    if len(time_columns) >= 2:
                        first, second = time_columns[:2]
                        prefix = " ".join(values[:first])
                        suffix = " ".join(values[second + 1:])
                        lines.append(f"{prefix} {values[first]} - {values[second]} {suffix}".strip())
                    else:
                        lines.append(" ".join(values))
    return "\n".join(lines)


def _docx_schedule_text(content):
    with zipfile.ZipFile(BytesIO(content)) as document:
        if sum(item.file_size for item in document.infolist()) > 50 * 1024 * 1024:
            raise ValueError("The document is too large to read.")
        root = ET.fromstring(document.read("word/document.xml"))
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    lines = []
    for row in root.findall(".//w:tr", ns):
        cells = []
        for cell in row.findall("./w:tc", ns):
            cells.append(" ".join(
                "".join(node.itertext()).strip()
                for node in cell.findall(".//w:p", ns)
            ))
        if cells:
            lines.append(" - ".join(cell for cell in cells if cell))
    if not lines:
        lines = [
            "".join(node.itertext()).strip()
            for node in root.findall(".//w:p", ns)
        ]
    return "\n".join(line for line in lines if line)


def _class_schedule_conflict(student, date, start_min, end_min):
    weekday = datetime.strptime(date, "%Y-%m-%d").weekday()
    return any(
        meeting.get("day") == weekday
        and start_min < meeting.get("end_min", 0)
        and end_min > meeting.get("start_min", 0)
        for meeting in student.get("class_schedule", [])
    )


def _available_slot(db, adviser_id, date, time, duration, ignore_appointment_id=None):
    try:
        start_min = parse_clock_minutes(time)
    except ValueError:
        return False
    end_min = start_min + duration
    capacity = 0
    for item in db.get("availability", []):
        if item.get("adviser_id") != adviser_id or item.get("date") != date or item.get("status") != "Open":
            continue
        try:
            availability_start = parse_clock_minutes(item.get("start_time", ""))
            if start_min < availability_start:
                continue
            if (start_min - availability_start) % duration:
                continue
            if end_min > parse_clock_minutes(item.get("end_time", "")):
                continue
        except ValueError:
            continue
        try:
            capacity += max(0, int(item.get("capacity", 1)))
        except (TypeError, ValueError):
            capacity += 1
    if capacity <= 0:
        return False
    booked = sum(
        1 for appointment in db.get("appointments", [])
        if (ignore_appointment_id is None or appointment.get("id") != ignore_appointment_id)
        and appointment.get("adviser_id") == adviser_id
        and appointment.get("date") == date
        and appointment.get("status") != "Cancelled"
        and parse_time_to_min(appointment.get("time", "")) == start_min
    )
    return booked < min(capacity, MAX_APPOINTMENTS_PER_HOUR)


def _availability_slot_starts(item, slot_length):
    try:
        start = parse_clock_minutes(item.get("start_time", ""))
        end = parse_clock_minutes(item.get("end_time", ""))
    except ValueError:
        return []
    if end <= start:
        return []
    return list(range(start, end - slot_length + 1, slot_length))


def _availability_overlaps(availability, proposed):
    proposed_start = parse_clock_minutes(proposed["start_time"])
    proposed_end = parse_clock_minutes(proposed["end_time"])
    for item in availability:
        if (
            item.get("adviser_id") != proposed["adviser_id"]
            or item.get("date") != proposed["date"]
            or item.get("status") != "Open"
        ):
            continue
        try:
            existing_start = parse_clock_minutes(item.get("start_time", ""))
            existing_end = parse_clock_minutes(item.get("end_time", ""))
        except ValueError:
            continue
        if proposed_start < existing_end and proposed_end > existing_start:
            return True
    return False


def _exceeds_hourly_slot_limit(availability, proposed, slot_length):
    slots_by_hour = {}
    for item in availability:
        if item.get("adviser_id") != proposed["adviser_id"] or item.get("date") != proposed["date"]:
            continue
        if item.get("status") != "Open":
            continue
        for minute in _availability_slot_starts(item, slot_length):
            slots_by_hour.setdefault(minute // 60, set()).add(minute)
    proposed_slots_by_hour = {}
    for minute in _availability_slot_starts(proposed, slot_length):
        proposed_slots_by_hour.setdefault(minute // 60, set()).add(minute)
    if any(
        len(slots_by_hour.get(hour, set())) >= MAX_APPOINTMENTS_PER_HOUR
        and proposed_slots
        for hour, proposed_slots in proposed_slots_by_hour.items()
    ):
        return True
    for hour, proposed_slots in proposed_slots_by_hour.items():
        slots_by_hour.setdefault(hour, set()).update(proposed_slots)
    return any(len(slots) > MAX_APPOINTMENTS_PER_HOUR for slots in slots_by_hour.values())


def appointment_period_id(appointment, periods):
    if appointment.get("period_id"):
        return appointment["period_id"]
    date = appointment.get("date", "")
    period = next((
        p for p in periods
        if p.get("start_date", "") <= date <= p.get("end_date", "")
    ), None)
    return period["id"] if period else None


def _assigned_adviser_for_appointment(db, appointment):
    student = next(
        (user for user in db["users"] if user.get("id") == appointment.get("student_id")),
        None
    )
    adviser_id = (student or {}).get("adviser_id") or appointment.get("adviser_id")
    adviser = next(
        (user for user in db["users"] if user.get("id") == adviser_id and user.get("role") == "adviser"),
        None
    )
    adviser_name = adviser.get("name") if adviser else (
        appointment.get("adviser_name") if adviser_id == appointment.get("adviser_id") else "Assigned adviser unavailable"
    )
    return adviser_id, adviser_name or "Assigned adviser unavailable"


def valid_school_email(email):
    email = (email or "").strip().lower()
    return email.count("@") == 1 and email.endswith(SCHOOL_EMAIL_DOMAIN) and bool(email.split("@")[0])


def date_label_for(date):
    return datetime.strptime(date, "%Y-%m-%d").strftime("%a, %b. %d, %Y").replace(" 0", " ")


def parse_xlsx_sheets(content):
    with zipfile.ZipFile(BytesIO(content)) as workbook:
        if sum(item.file_size for item in workbook.infolist()) > 50 * 1024 * 1024:
            raise ValueError("The workbook is too large to import.")
        main_ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
        rel_ns = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
        package_ns = "{http://schemas.openxmlformats.org/package/2006/relationships}"
        shared_strings = []
        if "xl/sharedStrings.xml" in workbook.namelist():
            root = ET.fromstring(workbook.read("xl/sharedStrings.xml"))
            shared_strings = ["".join(item.itertext()) for item in root.findall(f"{main_ns}si")]

        workbook_root = ET.fromstring(workbook.read("xl/workbook.xml"))
        relationships = ET.fromstring(workbook.read("xl/_rels/workbook.xml.rels"))
        targets = {
            item.get("Id"): item.get("Target")
            for item in relationships.findall(f"{package_ns}Relationship")
        }
        sheets = []
        for sheet in workbook_root.findall(f".//{main_ns}sheet"):
            target = targets.get(sheet.get(f"{rel_ns}id"))
            if not target:
                continue
            worksheet_path = posixpath.normpath(
                target.lstrip("/") if target.startswith("/") else posixpath.join("xl", target)
            )
            root = ET.fromstring(workbook.read(worksheet_path))
            rows = []
            for row in root.findall(f".//{main_ns}sheetData/{main_ns}row"):
                values = {}
                for cell in row.findall(f"{main_ns}c"):
                    match = re.match(r"([A-Z]+)", cell.get("r", ""))
                    if not match:
                        continue
                    column = 0
                    for letter in match.group(1):
                        column = column * 26 + ord(letter) - ord("A") + 1
                    value_node = cell.find(f"{main_ns}v")
                    if cell.get("t") == "inlineStr":
                        value = "".join(cell.find(f"{main_ns}is").itertext())
                    elif value_node is None:
                        value = ""
                    elif cell.get("t") == "s":
                        value = shared_strings[int(value_node.text)]
                    else:
                        value = value_node.text or ""
                    values[column - 1] = value
                rows.append([values.get(index, "") for index in range(max(values, default=-1) + 1)])
            sheets.append((sheet.get("name", ""), rows))
        return sheets


def parse_roster_rows(sheets):
    accepted = []
    issues = []
    aliases = {
        "name": {"name", "full name", "student name", "adviser name", "advisor name"},
        "email": {"email", "email address", "gsuite", "gsuite email", "school email"},
    }

    for sheet_name, rows in sheets:
        header_index = next((
            index for index, row in enumerate(rows)
            if any(str(value).strip().lower() in aliases["email"] for value in row)
        ), None)
        if header_index is None:
            issues.append(f"{sheet_name or 'Sheet'}: missing an Email column.")
            continue
        headers = [str(value).strip().lower() for value in rows[header_index]]
        columns = {
            key: next((index for index, header in enumerate(headers) if header in values), None)
            for key, values in aliases.items()
        }
        if columns["name"] is None:
            issues.append(f"{sheet_name or 'Sheet'}: missing a Name column.")
            continue
        for row_number, row in enumerate(rows[header_index + 1:], header_index + 2):
            if not any(str(value).strip() for value in row):
                continue

            def value_for(key):
                index = columns[key]
                return str(row[index]).strip() if index is not None and index < len(row) else ""

            name, email = value_for("name"), value_for("email").lower()
            if not name or not valid_school_email(email):
                issues.append(f"{sheet_name or 'Sheet'} row {row_number}: provide a name and a valid @g.batstate-u.edu.ph email.")
                continue
            accepted.append({"name": name, "email": email})
    return accepted, issues


def create_appointment(body):
    db = load_db()
    stu = next((u for u in db["users"] if u["id"] == body.get("student_id")), None)
    adv = next((u for u in db["users"] if u["id"] == body.get("adviser_id")), None)
    if not stu or stu.get("role") != "student" or not adv or adv.get("role") != "adviser" or adv.get("status") != "Active":
        return {"error": "Invalid student or adviser."}, 400
    period = next((p for p in db["periods"] if p.get("status") == "Open"), None)
    if not period:
        return {"error": "There is no open evaluation period for booking."}, 400
    date = body.get("date", "")
    try:
        datetime.strptime(date, "%Y-%m-%d")
    except (TypeError, ValueError):
        return {"error": "Choose a valid appointment date."}, 400
    if not period.get("start_date", "") <= date <= period.get("end_date", ""):
        return {"error": "Choose a date within the open semester's evaluation period."}, 400
    today = datetime.now().strftime("%Y-%m-%d")
    if date < today:
        return {"error": "Choose an appointment date that has not passed."}, 400
    has_semester_appointment = any(
        a.get("student_id") == stu["id"]
        and appointment_period_id(a, db["periods"]) == period["id"]
        and a.get("status") != "Cancelled"
        for a in db["appointments"]
    )
    if has_semester_appointment:
        return {"error": "You already have an appointment for this semester. Ask your adviser to reschedule it if needed."}, 409
    try:
        time = body.get("time", "")
        start_min = parse_clock_minutes(time)
        duration = max(1, int(period.get("slot_length", 30)))
    except (TypeError, ValueError):
        return {"error": "Choose a valid appointment time."}, 400
    if not _available_slot(db, adv["id"], date, time, duration):
        return {"error": "That adviser slot is no longer available. Choose another available time."}, 409
    booked_this_hour = sum(
        1 for appointment in db["appointments"]
        if appointment.get("adviser_id") == adv["id"]
        and appointment.get("date") == date
        and appointment.get("status") != "Cancelled"
        and parse_time_to_min(appointment.get("time", "")) // 60 == start_min // 60
    )
    if booked_this_hour >= MAX_APPOINTMENTS_PER_HOUR:
        return {"error": "This adviser has reached the limit of 5 appointments for that hour. Choose another time."}, 409
    if date == today and start_min <= datetime.now().hour * 60 + datetime.now().minute:
        return {"error": "Choose an appointment time that has not passed."}, 400
    if _class_schedule_conflict(stu, date, start_min, start_min + duration):
        return {"error": "That time conflicts with a class in your uploaded schedule. Choose another slot."}, 409
    apt_id = f"APT-{uuid.uuid4().int % 9000 + 1000}"
    new_apt = {
        "id": apt_id,
        "qr_token": f"EASE-QR-{stu.get('student_id', '00-00000')}-{apt_id[-4:]}",
        "student_id": stu["id"],
        "student_sr": stu.get("student_id", "N/A"),
        "student_name": stu["name"],
        "student_course": stu.get("course", "BS CpE"),
        "student_type": stu.get("student_type", "Regular"),
        "student_year_level": stu.get("year_level", ""),
        "adviser_id": adv["id"],
        "adviser_name": adv["name"],
        "purpose": "Pre-enrollment Evaluation",
        "date": date,
        "date_label": body.get("date_label") or date_label_for(date),
        "time": time,
        "time_range": f"{time} - +30m",
        "status": "Active",
        "period_id": period["id"],
        "notes": body.get("notes", "Pre-enrollment Evaluation")
    }
    db["appointments"].insert(0, new_apt)
    db["notifications"].insert(0, {
        "id": f"n-{uuid.uuid4().hex[:6]}",
        "user_id": stu["id"],
        "title": "Appointment Confirmed",
        "message": f"Your Pre-enrollment Evaluation with {adv['name']} on {new_apt['date_label']} at {new_apt['time']} is confirmed.",
        "time": "Just now",
        "read": False
    })
    ACTION_STACK.push({"action": "book", "apt_id": apt_id})
    save_db(db)
    return {"appointment": new_apt}, 201


def build_indexes(db):
    """Builds BST (by SR-code/ID) and AVLTree (by appointment ID) from JSON."""
    user_bst = BinarySearchTree()
    for u in db["users"]:
        key = u.get("student_id") or u.get("faculty_id") or u.get("admin_id") or u["id"]
        user_bst.insert(str(key).upper(), u)

    apt_avl = AVLTree()
    for a in db["appointments"]:
        apt_avl.insert(a["id"], a)

    notif_ll = LinkedList()
    for n in db["notifications"]:
        notif_ll.append(n)

    return user_bst, apt_avl, notif_ll


class EASERequestHandler(BaseHTTPRequestHandler):
    def _send_json(self, payload, status=200, headers=None):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def _is_admin_session(self, db):
        user = self._session_user(db)
        return bool(user and user.get("role") == "admin" and user.get("status") == "Active")

    def _session_user_id(self):
        cookie = SimpleCookie()
        cookie.load(self.headers.get("Cookie", ""))
        morsel = cookie.get("ease_session")
        if not morsel:
            return None
        with SESSION_LOCK:
            return SESSIONS.get(morsel.value)

    def _session_user(self, db):
        user_id = self._session_user_id()
        return next((
            user for user in db["users"]
            if user.get("id") == user_id and user.get("status") == "Active"
        ), None)

    def _send_file(self, filepath, content_type):
        if not os.path.exists(filepath):
            self.send_error(404, "File not found")
            return
        with open(filepath, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.end_headers()
        self.wfile.write(data)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/" or path == "/index.html":
            return self._send_file(os.path.join(TEMPLATES_DIR, "index.html"), "text/html; charset=utf-8")
        if path.startswith("/static/"):
            rel = path[len("/static/"):]
            fp = os.path.join(STATIC_DIR, rel)
            ctype = "text/css" if rel.endswith(".css") else "application/javascript" if rel.endswith(".js") else "application/octet-stream"
            return self._send_file(fp, ctype)

        db = load_db()
        user_bst, apt_avl, notif_ll = build_indexes(db)

        if path == "/api/session":
            actor = self._session_user(db)
            return self._send_json({"user": public_user(actor) if actor else None})

        if path == "/api/state":
            actor = self._session_user(db)
            if not actor or actor.get("status") != "Active":
                return self._send_json({"error": "Sign-in is required to view application data."}, 401)
            role = actor.get("role")
            if role == "admin":
                visible_users = db["users"]
                visible_apts = db["appointments"]
                visible_availability = db["availability"]
                visible_notifications = db["notifications"]
                valid_emails = db["valid_emails"]
                roster = db["roster"]
            elif role == "adviser":
                assigned_ids = {
                    user.get("id") for user in db["users"]
                    if user.get("role") == "student" and user.get("adviser_id") == actor["id"]
                }
                assigned_ids.update(
                    appointment.get("student_id") for appointment in db["appointments"]
                    if appointment.get("adviser_id") == actor["id"]
                )
                visible_users = [
                    user for user in db["users"]
                    if user.get("id") == actor["id"]
                    or (user.get("id") in assigned_ids and user.get("role") == "student")
                ]
                visible_apts = [
                    appointment for appointment in db["appointments"]
                    if appointment.get("adviser_id") == actor["id"]
                ]
                visible_availability = [
                    item for item in db["availability"] if item.get("adviser_id") == actor["id"]
                ]
                visible_notifications = [
                    item for item in db["notifications"] if item.get("user_id") == actor["id"]
                ]
                valid_emails = []
                roster = []
            elif role == "student":
                visible_users = [actor] + [
                    user for user in db["users"]
                    if user.get("role") == "adviser" and user.get("status") == "Active"
                ]
                visible_apts = [
                    appointment for appointment in db["appointments"]
                    if appointment.get("student_id") == actor["id"]
                ]
                active_adviser_ids = {
                    user.get("id") for user in db["users"]
                    if user.get("role") == "adviser" and user.get("status") == "Active"
                }
                visible_availability = [
                    item for item in db["availability"]
                    if item.get("adviser_id") in active_adviser_ids and item.get("status") == "Open"
                ]
                visible_notifications = [
                    item for item in db["notifications"] if item.get("user_id") == actor["id"]
                ]
                valid_emails = []
                roster = []
            else:
                return self._send_json({"error": "This account cannot view application data."}, 403)

            # Sort appointments with Merge Sort (Divide & Conquer)
            sorted_apts = merge_sort(visible_apts, key=lambda a: (a["date"], parse_time_to_min(a["time"])))
            # Sort users by name using Quick Sort
            sorted_users = quick_sort(visible_users, key=lambda u: u.get("name", "").lower())
            # Greedy adviser suggestion using MinHeap
            advisers = [u for u in visible_users if u.get("role") == "adviser"]
            students = [u for u in visible_users if u.get("role") == "student"]
            suggestion = greedy_suggest_adviser(advisers, students)
            suggested = ({
                **suggestion,
                "adviser": public_user(suggestion["adviser"])
            } if suggestion else None)
            # DP optimal schedule preview for advisers
            intervals = [
                {
                    "id": a["id"],
                    "student_name": a["student_name"],
                    "start_min": parse_time_to_min(a["time"]),
                    "end_min": parse_time_to_min(a["time"]) + 30,
                    "weight": 2 if a.get("student_type") == "Irregular" else 1,
                }
                for a in sorted_apts if a["status"] in ("Active", "Pending")
            ]
            dp_plan = dp_weighted_interval_scheduling(intervals)

            return self._send_json({
                "users": [public_user(user) for user in sorted_users],
                "appointments": sorted_apts,
                "availability": visible_availability,
                "periods": db["periods"],
                "valid_emails": valid_emails,
                "roster": roster,
                "notifications": visible_notifications,
                "dsa_meta": {
                    "suggested_adviser": suggested,
                    "avl_inorder_count": len(sorted_apts),
                    "bst_level_order_count": len(sorted_users),
                    "dp_optimal_weight": dp_plan["total_weight"],
                    "stack_history_size": len(ACTION_STACK.to_list()),
                    "waitlist_size": len(WAITLIST_QUEUE.to_list()),
                }
            })

        if path == "/api/recommendations":
            actor = self._session_user(db)
            if not actor or actor.get("role") != "student" or actor.get("id") != qs.get("student_id", [""])[0]:
                return self._send_json({"error": "Student sign-in is required for recommendations."}, 403)
            period = next((item for item in db["periods"] if item.get("status") == "Open"), None)
            student = actor
            adviser_id = qs.get("adviser_id", [""])[0]
            try:
                target_min = parse_clock_minutes(qs.get("time", ["8:00 AM"])[0])
            except ValueError:
                target_min = 480
            target_date = qs.get("date", [datetime.now().strftime("%Y-%m-%d")])[0]
            if not period:
                return self._send_json({"recommendations": []})
            try:
                target_day = datetime.strptime(target_date, "%Y-%m-%d").date()
            except ValueError:
                target_day = datetime.now().date()
            slot_length = max(1, int(period.get("slot_length", 30)))
            today = datetime.now().strftime("%Y-%m-%d")
            candidates = []
            advisers = [
                user for user in db["users"]
                if user.get("role") == "adviser" and user.get("status") == "Active"
                and (not adviser_id or user.get("id") == adviser_id)
            ]
            for adviser in advisers:
                for item in db["availability"]:
                    if (item.get("adviser_id") != adviser["id"] or item.get("status") != "Open"
                            or not period.get("start_date", "") <= item.get("date", "") <= period.get("end_date", "")
                            or item.get("date", "") < today):
                        continue
                    try:
                        start = parse_clock_minutes(item.get("start_time", ""))
                        end = parse_clock_minutes(item.get("end_time", ""))
                    except ValueError:
                        continue
                    for minute in range(start, end - slot_length + 1, slot_length):
                        time = datetime.strptime(f"{minute // 60:02d}:{minute % 60:02d}", "%H:%M").strftime("%I:%M %p").lstrip("0")
                        if not _available_slot(db, adviser["id"], item["date"], time, slot_length):
                            continue
                        if student and _class_schedule_conflict(student, item["date"], minute, minute + slot_length):
                            continue
                        day = datetime.strptime(item["date"], "%Y-%m-%d").date()
                        distance = abs((day - target_day).days) * 1440 + abs(minute - target_min)
                        candidates.append({
                            "date": item["date"],
                            "date_label": date_label_for(item["date"]),
                            "time": time,
                            "time_min": minute,
                            "status": "Open",
                            "adviser_id": adviser["id"],
                            "adviser_name": adviser["name"],
                            "_distance": distance
                        })
            candidates.sort(key=lambda slot: (slot["_distance"], slot["date"], slot["time_min"]))
            for candidate in candidates:
                candidate.pop("_distance", None)
            return self._send_json({"recommendations": candidates[:4]})

        if path == "/api/qr/lookup":
            scanner = next(
                (user for user in db["users"] if user.get("id") == self._session_user_id()),
                None
            )
            if not scanner or scanner.get("role") != "adviser" or scanner.get("status") != "Active":
                return self._send_json({"error": "Active adviser sign-in is required to scan appointment QR codes."}, 403)
            code = qs.get("code", [""])[0].strip().upper()
            if not code:
                return self._send_json({"error": "Please enter an SR-code or scan a QR code."}, 400)
            # Search by QR token or SR-code or Appointment ID using AVL/BST + Linear Search
            apt = apt_avl.search(code)
            if not apt:
                matches = linear_search(
                    db["appointments"],
                    lambda a: a["qr_token"].upper() == code
                    or a["student_sr"].upper() == code
                    or a["id"].upper() == code
                )
                # Prefer Active/Pending appointment first
                active_matches = [m for m in matches if m["status"] in ("Active", "Pending")]
                apt = active_matches[0] if active_matches else (matches[0] if matches else None)
            if not apt:
                # Fallback: check BST for student SR-code
                stu = user_bst.search(code)
                if stu:
                    assigned_id = stu.get("adviser_id")
                    assigned_adviser = next(
                        (user for user in db["users"] if user.get("id") == assigned_id and user.get("role") == "adviser"),
                        None
                    )
                    if assigned_id and assigned_id != scanner["id"]:
                        return self._send_json({
                            "invalid": True,
                            "message": "Invalid QR: only the assigned adviser may evaluate this student.",
                            "assigned_adviser": assigned_adviser.get("name") if assigned_adviser else "Assigned adviser unavailable"
                        })
                    return self._send_json({"student_only": public_user(stu), "appointment": None})
                return self._send_json({"error": f"No appointment or student found for '{code}'."}, 404)
            assigned_id, assigned_name = _assigned_adviser_for_appointment(db, apt)
            if assigned_id != scanner["id"]:
                return self._send_json({
                    "invalid": True,
                    "message": "Invalid QR: only the assigned adviser may evaluate this student.",
                    "assigned_adviser": assigned_name
                })
            return self._send_json({"appointment": apt, "assigned_adviser": assigned_name})

        self.send_error(404, "Endpoint not found")

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        if path in ("/api/admin/import-users", "/api/student/class-schedule"):
            try:
                body_size = int(self.headers.get("Content-Length", 0))
            except ValueError:
                return self._send_json({"error": "Invalid upload size."}, 400)
            if body_size > 15 * 1024 * 1024:
                return self._send_json({"error": "Upload must be 10 MB or smaller."}, 413)
        body = self._read_json_body()
        db = load_db()

        if path == "/api/login":
            ident = str(body.get("identifier") or "").strip().lower()
            pwd = body.get("password") or ""
            # Binary Search on sorted emails/usernames or linear search
            matches = linear_search(
                db["users"],
                lambda u: (
                    u.get("email", "").lower() == ident
                    or u.get("username", "").lower() == ident
                    or any(alias.lower() == ident for alias in u.get("username_aliases", []))
                ) and verify_password(u, pwd)
            )
            if not matches:
                return self._send_json({"error": "Invalid username/email or password."}, 401)
            user = matches[0]
            if user.get("status") != "Active":
                message = "Your account is still pending admin approval." if user.get("status") == "Pending" else "This account is not active."
                return self._send_json({"error": message}, 403)
            token = secrets.token_urlsafe(32)
            with SESSION_LOCK:
                SESSIONS[token] = user["id"]
            secure_cookie = "; Secure" if os.environ.get("RENDER") or os.environ.get("EASE_COOKIE_SECURE") == "true" else ""
            return self._send_json(
                {"user": public_user(user)},
                headers={"Set-Cookie": f"ease_session={token}; HttpOnly; SameSite=Strict; Path=/{secure_cookie}"}
            )

        if path == "/api/logout":
            cookie = SimpleCookie()
            cookie.load(self.headers.get("Cookie", ""))
            morsel = cookie.get("ease_session")
            if morsel:
                with SESSION_LOCK:
                    SESSIONS.pop(morsel.value, None)
            secure_cookie = "; Secure" if os.environ.get("RENDER") or os.environ.get("EASE_COOKIE_SECURE") == "true" else ""
            return self._send_json(
                {"ok": True},
                headers={"Set-Cookie": f"ease_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0{secure_cookie}"}
            )

        if path == "/api/password-reset":
            return self._send_json({
                "error": "For account security, contact an administrator to reset your password."
            }, 403)

        if path == "/api/register":
            role = body.get("role", "student")
            email = (body.get("email") or "").strip().lower()
            password = body.get("password")
            if role not in ("student", "adviser"):
                return self._send_json({"error": "Choose a valid account type."}, 400)
            if not isinstance(password, str) or len(password) < 12:
                return self._send_json({"error": "Use a password with at least 12 characters."}, 400)
            if not valid_school_email(email):
                return self._send_json({"error": f"Use an email address ending in {SCHOOL_EMAIL_DOMAIN}."}, 400)
            if email not in db["valid_emails"]:
                return self._send_json({"error": "This email is not on the administrator's approved email list."}, 403)
            if any(u["email"].lower() == email for u in db["users"]):
                return self._send_json({"error": "Email is already registered."}, 400)
            roster_entry = next((
                item for item in db["roster"]
                if item.get("email", "").lower() == email
            ), None)
            uid = f"{role[:3]}-{uuid.uuid4().hex[:6]}"
            new_user = {
                "id": uid,
                "role": role,
                "name": (roster_entry or {}).get("name") or body.get("name", "").strip(),
                "username": email.split("@")[0],
                "email": email,
                "password_hash": hash_password(password),
                "phone": body.get("phone", ""),
                "status": "Active",
                "theme": "light",
                "avatar": ""
            }
            if role == "student":
                sr_code = email.split("@", 1)[0]
                student_username = make_student_username(new_user["name"], sr_code)
                if not student_username:
                    return self._send_json({"error": "Student email must contain an SR-Code with at least three digits before the @ sign."}, 400)
                new_user.update({
                    "student_id": sr_code,
                    "course": body.get("course", "BS CpE"),
                    "year_level": body.get("year_level") or (roster_entry or {}).get("year_level") or "1st Year",
                    "student_type": body.get("student_type", "Regular"),
                    "section": (roster_entry or {}).get("section", ""),
                    "college": "College of Engineering - Alangilan Campus",
                    "adviser_id": "",
                    "evaluated": False,
                    "email_notif": True,
                    "sms_notif": False,
                })
                new_user["username"] = student_username
            else:
                new_user.update({
                    "faculty_id": body.get("faculty_id") or f"FAC-{uuid.uuid4().int % 9000 + 1000}",
                    "department": body.get("department", "Department of Computer Engineering"),
                    "availability_label": "Available Every Friday 10:00 AM - 5:00 PM",
                })
            db["users"].append(new_user)
            if roster_entry:
                roster_entry.update({"role": role, "name": new_user["name"]})
                if role == "student":
                    roster_entry["year_level"] = new_user["year_level"]
                else:
                    roster_entry.pop("year_level", None)
                    roster_entry.pop("section", None)
            save_db(db)
            return self._send_json({"user": public_user(new_user), "message": "Registration successful. You can now sign in."}, 201)

        if path == "/api/valid-emails":
            if not self._is_admin_session(db):
                return self._send_json({"error": "Administrator sign-in is required to manage valid emails."}, 403)
            email = (body.get("email") or "").strip().lower()
            if not valid_school_email(email):
                return self._send_json({"error": f"Enter a valid email ending in {SCHOOL_EMAIL_DOMAIN}."}, 400)
            if email in db["valid_emails"]:
                return self._send_json({"error": "This email is already on the valid email list."}, 400)
            db["valid_emails"].append(email)
            db["valid_emails"].sort()
            for user in db["users"]:
                if user.get("email", "").lower() == email and user.get("role") in ("student", "adviser"):
                    user["status"] = "Active"
            save_db(db)
            return self._send_json({"valid_emails": db["valid_emails"]}, 201)

        if path == "/api/admin/import-users":
            if not self._is_admin_session(db):
                return self._send_json({"error": "Administrator sign-in is required to import users."}, 403)
            if not (body.get("filename") or "").lower().endswith(".xlsx"):
                return self._send_json({"error": "Upload an Excel workbook with an .xlsx extension."}, 400)
            try:
                content = base64.b64decode(body.get("content") or "", validate=True)
                if len(content) > 10 * 1024 * 1024:
                    return self._send_json({"error": "Workbook upload must be 10 MB or smaller."}, 413)
                sheets = parse_xlsx_sheets(content)
                imported, issues = parse_roster_rows(sheets)
            except (binascii.Error, ValueError, KeyError, IndexError, AttributeError, TypeError, zipfile.BadZipFile, ET.ParseError):
                return self._send_json({"error": "Could not read this Excel workbook. Check that it is a valid .xlsx file."}, 400)
            if not imported:
                return self._send_json({
                    "error": f"No valid users were found in the workbook. {' '.join(issues[:5])}",
                    "issues": issues[:100]
                }, 400)

            unique_rows = []
            seen_emails = set()
            for entry in imported:
                if entry["email"] in seen_emails:
                    issues.append(f"{entry['email']}: duplicate email in workbook; later row ignored.")
                    continue
                seen_emails.add(entry["email"])
                existing_user = next((u for u in db["users"] if u.get("email", "").lower() == entry["email"]), None)
                existing_roster = next((r for r in db["roster"] if r.get("email", "").lower() == entry["email"]), None)
                if (entry.get("role") and existing_user and existing_user.get("role") != entry["role"]) or (
                    entry.get("role") and existing_roster and existing_roster.get("role") != entry["role"]
                ):
                    issues.append(f"{entry['email']}: role conflicts with an existing user; row ignored.")
                    continue
                unique_rows.append(entry)

            if not unique_rows:
                return self._send_json({
                    "error": f"No new users could be imported. {' '.join(issues[:5])}",
                    "issues": issues[:100]
                }, 400)
            for entry in unique_rows:
                if entry["email"] not in db["valid_emails"]:
                    db["valid_emails"].append(entry["email"])
                roster_entry = next((
                    item for item in db["roster"]
                    if item.get("email", "").lower() == entry["email"]
                ), None)
                if roster_entry:
                    roster_entry.clear()
                    roster_entry.update(entry)
                else:
                    db["roster"].append(entry)
                user = next((u for u in db["users"] if u.get("email", "").lower() == entry["email"]), None)
                if user:
                    user["name"] = entry["name"]
                    user["status"] = "Active"
                    if entry.get("role") == "student":
                        user["year_level"] = entry["year_level"]
                        user["section"] = entry["section"]
            db["valid_emails"].sort()
            save_db(db)
            return self._send_json({
                "imported_count": len(unique_rows),
                "issues": issues[:100]
            })

        if path == "/api/student/class-schedule":
            student = self._session_user(db)
            if not student or student.get("role") != "student" or body.get("student_id") != student["id"]:
                return self._send_json({"error": "Student sign-in is required to upload a class schedule."}, 403)
            filename = os.path.basename(str(body.get("filename") or "schedule")).strip()
            extension = os.path.splitext(filename)[1].lower()
            allowed = {".pdf", ".docx", ".xlsx", ".csv", ".txt", ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"}
            if extension not in allowed:
                return self._send_json({"error": "Use a PDF, DOCX, XLSX, CSV, TXT, or common image file."}, 400)
            try:
                if isinstance(body.get("extracted_text"), str):
                    text = body["extracted_text"]
                else:
                    content = base64.b64decode(body.get("content") or "", validate=True)
                    if len(content) > 10 * 1024 * 1024:
                        return self._send_json({"error": "Schedule files must be 10 MB or smaller."}, 413)
                    if extension == ".xlsx":
                        text = _xlsx_schedule_text(parse_xlsx_sheets(content))
                    elif extension == ".docx":
                        text = _docx_schedule_text(content)
                    elif extension == ".csv":
                        rows = list(csv.reader(StringIO(content.decode("utf-8-sig"))))
                        text = _xlsx_schedule_text([("CSV schedule", rows)])
                    elif extension == ".txt":
                        text = content.decode("utf-8-sig")
                    else:
                        return self._send_json({"error": "This file needs browser text extraction before upload."}, 400)
                meetings, issues = parse_class_schedule_text(text)
            except (binascii.Error, UnicodeDecodeError, ValueError, KeyError, IndexError, AttributeError, TypeError, zipfile.BadZipFile, ET.ParseError):
                return self._send_json({"error": "Could not read this schedule file. Check that the file is valid and try again."}, 400)
            if not meetings:
                detail = " ".join(issues[:3])
                return self._send_json({
                    "error": "No class meetings were recognized. Include weekday(s) and a start–end time on each schedule row."
                    + (f" {detail}" if detail else "")
                }, 400)
            if body.get("preview"):
                return self._send_json({
                    "class_schedule": meetings,
                    "class_schedule_file": filename,
                    "warnings": issues[:10]
                })
            student["class_schedule"] = meetings
            student["class_schedule_file"] = filename
            student["class_schedule_updated_at"] = datetime.now().isoformat(timespec="seconds")
            save_db(db)
            return self._send_json({
                "class_schedule": meetings,
                "class_schedule_file": filename,
                "class_schedule_updated_at": student["class_schedule_updated_at"],
                "warnings": issues[:10]
            })

        if path == "/api/appointments":
            actor = self._session_user(db)
            if not actor or actor.get("role") != "student" or body.get("student_id") != actor.get("id"):
                return self._send_json({"error": "Student sign-in is required to book an appointment."}, 403)
            with APPOINTMENT_LOCK:
                payload, status = create_appointment(body)
            return self._send_json(payload, status)

        if path == "/api/availability":
            actor = self._session_user(db)
            if not actor or actor.get("role") != "adviser" or actor.get("status") != "Active":
                return self._send_json({"error": "Active adviser sign-in is required to manage availability."}, 403)
            if body.get("adviser_id") != actor.get("id"):
                return self._send_json({"error": "You can only manage your own availability."}, 403)
            date = body.get("date", "")
            start_time = body.get("start_time", "")
            end_time = body.get("end_time", "")
            try:
                capacity = int(body.get("capacity", 1))
            except (TypeError, ValueError):
                return self._send_json({"error": "Choose between 1 and 5 concurrent bookings per time."}, 400)
            if not 1 <= capacity <= MAX_APPOINTMENTS_PER_HOUR:
                return self._send_json({"error": "Choose between 1 and 5 concurrent bookings per time."}, 400)
            try:
                datetime.strptime(date, "%Y-%m-%d")
                start = parse_clock_minutes(start_time)
                end = parse_clock_minutes(end_time)
            except (TypeError, ValueError):
                return self._send_json({"error": "Choose a valid date and availability time range."}, 400)
            if end <= start:
                return self._send_json({"error": "The end time must be after the start time."}, 400)

            with APPOINTMENT_LOCK:
                db = load_db()
                period = next((p for p in db["periods"] if p.get("status") == "Open"), None)
                slot_length = max(1, int((period or {}).get("slot_length", 30)))
                availability = {
                    "id": f"av-{uuid.uuid4().hex[:6]}",
                    "adviser_id": body.get("adviser_id"),
                    "date": date,
                    "date_label": body.get("date_label", date),
                    "start_time": start_time,
                    "end_time": end_time,
                    "capacity": capacity,
                    "status": "Open"
                }
                if not _availability_slot_starts(availability, slot_length):
                    return self._send_json({"error": "This time range does not contain an appointment slot."}, 400)
                if _availability_overlaps(db["availability"], availability):
                    return self._send_json({
                        "error": "This availability overlaps an existing open slot for that date."
                    }, 409)
                if _exceeds_hourly_slot_limit(db["availability"], availability, slot_length):
                    return self._send_json({
                        "error": "Advisers can open no more than 5 appointment slots per hour."
                    }, 400)
                db["availability"].append(availability)
                save_db(db)
            return self._send_json({"availability": availability}, 201)

        if path == "/api/periods":
            if not self._is_admin_session(db):
                return self._send_json({"error": "Administrator sign-in is required to manage evaluation periods."}, 403)
            per = {
                "id": f"per-{uuid.uuid4().hex[:6]}",
                "name": body.get("name", "New Evaluation Period"),
                "start_date": body.get("start_date", "2026-11-01"),
                "end_date": body.get("end_date", "2026-12-01"),
                "slot_length": int(body.get("slot_length", 30)),
                "status": "Upcoming"
            }
            db["periods"].insert(0, per)
            save_db(db)
            return self._send_json({"period": per}, 201)

        self.send_error(404, "Endpoint not found")

    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path
        body = self._read_json_body()
        db = load_db()

        if path == "/api/profile":
            uid = body.get("id")
            actor = self._session_user(db)
            if not actor or actor.get("id") != uid:
                return self._send_json({"error": "You can only update your own profile."}, 403)
            user = next((u for u in db["users"] if u["id"] == uid), None)
            if not user:
                return self._send_json({"error": "User not found."}, 404)
            if "email" in body and body["email"] is not None:
                email = body["email"].strip().lower()
                if not valid_school_email(email):
                    return self._send_json({"error": f"Use an email address ending in {SCHOOL_EMAIL_DOMAIN}."}, 400)
                if user.get("role") in ("student", "adviser") and email not in db["valid_emails"]:
                    return self._send_json({"error": "This email is not on the administrator's approved email list."}, 403)
            previous_username = user.get("username", "")
            student_login = None
            student_sr_code = None
            if user.get("role") == "student":
                profile_email = (body.get("email") or user.get("email", "")).strip().lower()
                profile_name = str(body.get("name", user.get("name", ""))).strip()
                student_sr_code = profile_email.split("@", 1)[0]
                student_login = make_student_username(profile_name, student_sr_code)
                if not student_login:
                    return self._send_json({"error": "Use a name and a school email with an SR-Code containing at least three digits before the @ sign."}, 400)
            for field in ["name", "username", "email", "phone", "department", "admin_id", "faculty_id", "student_id", "course", "year_level", "student_type", "theme", "avatar", "email_notif", "sms_notif"]:
                if field in body and body[field] is not None:
                    user[field] = body[field].strip().lower() if field == "email" else body[field]
            if student_login is not None:
                if previous_username and previous_username.lower() != student_login.lower():
                    aliases = user.setdefault("username_aliases", [])
                    if previous_username not in aliases:
                        aliases.append(previous_username)
                user["username"] = student_login
                user["student_id"] = student_sr_code
            if body.get("new_password"):
                if not isinstance(body["new_password"], str) or len(body["new_password"]) < 12:
                    return self._send_json({"error": "Use a password with at least 12 characters."}, 400)
                user["password_hash"] = hash_password(body["new_password"])
                user.pop("password", None)
            save_db(db)
            return self._send_json({"user": public_user(user)})

        if path == "/api/appointments/status":
            apt_id = body.get("id")
            status = body.get("status")
            if status not in ("Completed", "Incomplete", "Cancelled"):
                return self._send_json({"error": "Choose a valid appointment outcome."}, 400)
            apt = next((a for a in db["appointments"] if a["id"] == apt_id), None)
            if not apt:
                return self._send_json({"error": "Appointment not found."}, 404)
            actor = self._session_user(db)
            if status in ("Completed", "Incomplete"):
                assigned_id, assigned_name = _assigned_adviser_for_appointment(db, apt)
                if not actor or actor.get("role") != "adviser" or actor.get("status") != "Active":
                    return self._send_json({"error": "Active adviser sign-in is required to evaluate appointments."}, 403)
                if actor.get("id") != assigned_id:
                    return self._send_json({
                        "error": f"Only the assigned adviser, {assigned_name}, may evaluate this student.",
                        "assigned_adviser": assigned_name
                    }, 403)
            elif not actor or actor.get("role") != "student" or actor.get("id") != apt.get("student_id"):
                return self._send_json({"error": "Only the student who owns this appointment may cancel it."}, 403)
            apt["status"] = status
            if status in ("Completed", "Incomplete"):
                apt["evaluation_result"] = "Complete" if status == "Completed" else "Incomplete"
                db["notifications"].insert(0, {
                    "id": f"n-{uuid.uuid4().hex[:6]}",
                    "user_id": apt["student_id"],
                    "title": f"Evaluation {apt['evaluation_result']}",
                    "message": f"Your adviser marked your evaluation as {apt['evaluation_result'].lower()}.",
                    "time": "Just now",
                    "read": False
                })
            if status == "Completed":
                stu = next((u for u in db["users"] if u["id"] == apt["student_id"]), None)
                if stu:
                    stu["evaluated"] = True
            elif status == "Incomplete":
                stu = next((u for u in db["users"] if u["id"] == apt["student_id"]), None)
                if stu:
                    stu["evaluated"] = False
            save_db(db)
            return self._send_json({"appointment": apt})

        if path == "/api/appointments/reschedule":
            apt = next((a for a in db["appointments"] if a["id"] == body.get("id")), None)
            if not apt:
                return self._send_json({"error": "Appointment not found."}, 404)
            actor = self._session_user(db)
            assigned_id, _ = _assigned_adviser_for_appointment(db, apt)
            if not actor or not (
                (actor.get("role") == "student" and actor.get("id") == apt.get("student_id"))
                or (actor.get("role") == "adviser" and actor.get("id") == assigned_id)
            ):
                return self._send_json({"error": "Only the student or assigned adviser may reschedule this appointment."}, 403)
            if apt.get("status") != "Incomplete":
                return self._send_json({"error": "Only an incomplete evaluation can be rescheduled."}, 400)
            date = body.get("date", "")
            time = body.get("time", "")
            try:
                datetime.strptime(date, "%Y-%m-%d")
                datetime.strptime(time, "%I:%M %p")
            except (TypeError, ValueError):
                return self._send_json({"error": "Choose a valid date and time."}, 400)
            period_id = appointment_period_id(apt, db["periods"])
            period = next((p for p in db["periods"] if p["id"] == period_id), None)
            if not period or not period.get("start_date", "") <= date <= period.get("end_date", ""):
                return self._send_json({"error": "Choose a new date within the appointment's semester."}, 400)
            apt["date"] = date
            apt["date_label"] = date_label_for(date)
            apt["time"] = time
            apt["time_range"] = f"{time} - +30m"
            apt["period_id"] = period_id
            apt["status"] = "Active"
            db["notifications"].insert(0, {
                "id": f"n-{uuid.uuid4().hex[:6]}",
                "user_id": apt["student_id"],
                "title": "Appointment Rescheduled",
                "message": f"Your incomplete evaluation has been rescheduled with {apt['adviser_name']} to {apt['date_label']} at {apt['time']}.",
                "time": "Just now",
                "read": False
            })
            save_db(db)
            return self._send_json({"appointment": apt})

        if path == "/api/users/approve":
            if not self._is_admin_session(db):
                return self._send_json({"error": "Administrator sign-in is required to approve users."}, 403)
            uid = body.get("id")
            user = next((u for u in db["users"] if u["id"] == uid), None)
            if not user:
                return self._send_json({"error": "User not found."}, 404)
            user["status"] = "Active"
            save_db(db)
            return self._send_json({"user": public_user(user)})

        if path == "/api/users/assign":
            if not self._is_admin_session(db):
                return self._send_json({"error": "Administrator sign-in is required to assign advisers."}, 403)
            stu = next((u for u in db["users"] if u["id"] == body.get("student_id")), None)
            adviser = next((u for u in db["users"] if u.get("id") == body.get("adviser_id")), None)
            if not stu or stu.get("role") != "student":
                return self._send_json({"error": "Student not found."}, 404)
            if body.get("adviser_id") and (not adviser or adviser.get("role") != "adviser"):
                return self._send_json({"error": "Choose a valid adviser."}, 400)
            stu["adviser_id"] = body.get("adviser_id", "")
            save_db(db)
            return self._send_json({"user": public_user(stu)})

        if path == "/api/periods/status":
            if not self._is_admin_session(db):
                return self._send_json({"error": "Administrator sign-in is required to manage evaluation periods."}, 403)
            pid = body.get("id")
            new_status = body.get("status")
            if new_status not in ("Open", "Closed", "Upcoming"):
                return self._send_json({"error": "Choose a valid evaluation period status."}, 400)
            per = next((p for p in db["periods"] if p["id"] == pid), None)
            if not per:
                return self._send_json({"error": "Evaluation period not found."}, 404)
            if new_status == "Open":
                for p in db["periods"]:
                    if p["status"] == "Open":
                        p["status"] = "Closed"
            per["status"] = new_status
            save_db(db)
            if not self._session_user(db):
                return self._send_json({"error": "Sign-in is required to view periods."}, 401)
            return self._send_json({"periods": db["periods"]})

        if path == "/api/notifications/read":
            uid = body.get("user_id")
            actor = self._session_user(db)
            if not actor or actor.get("id") != uid:
                return self._send_json({"error": "You can only update your own notifications."}, 403)
            for n in db["notifications"]:
                if n["user_id"] == uid:
                    n["read"] = True
            save_db(db)
            return self._send_json({"ok": True})

        self.send_error(404, "Endpoint not found")

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        db = load_db()

        if path == "/api/availability":
            av_id = qs.get("id", [""])[0]
            actor = self._session_user(db)
            availability = next((item for item in db["availability"] if item.get("id") == av_id), None)
            if not availability:
                return self._send_json({"error": "Availability slot not found."}, 404)
            if not actor or not (
                actor.get("role") == "admin"
                or (actor.get("role") == "adviser" and actor.get("id") == availability.get("adviser_id"))
            ):
                return self._send_json({"error": "You can only remove your own availability."}, 403)
            db["availability"] = [a for a in db["availability"] if a["id"] != av_id]
            save_db(db)
            return self._send_json({"ok": True})

        if path == "/api/valid-emails":
            if not self._is_admin_session(db):
                return self._send_json({"error": "Administrator sign-in is required to manage valid emails."}, 403)
            email = qs.get("email", [""])[0].strip().lower()
            db["valid_emails"] = [item for item in db["valid_emails"] if item != email]
            save_db(db)
            return self._send_json({"valid_emails": db["valid_emails"]})

        self.send_error(404, "Endpoint not found")


if __name__ == "__main__":
    if not os.path.exists(DB_PATH):
        load_db()
    port = int(os.environ.get("PORT", 8000))
    server = ThreadingHTTPServer(("0.0.0.0", port), EASERequestHandler)
    print(f"EASE Multi-User App running on port {port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
