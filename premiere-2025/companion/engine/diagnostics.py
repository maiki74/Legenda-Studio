# python · diagnostics.py · local JSONL diagnostics · Windows · Python 3.10+
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import threading

LOG_FOLDER = Path(__file__).resolve().parent.parent / "runtime" / "logs"
LOCK = threading.Lock()

def append_events(payload):
    entries = payload.get("entries")
    if not isinstance(entries, list) or not 1 <= len(entries) <= 50:
        raise ValueError("Send 1 to 50 diagnostic events.")
    lines = []
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("Invalid diagnostic event.")
        event = entry.get("event", "")
        if not isinstance(event, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", event):
            raise ValueError("Invalid event name.")
        record = {"receivedAt": datetime.now(timezone.utc).isoformat(), **{
            k:entry[k] for k in ["time", "sessionId", "version", "event", "details"] if k in entry}}
        line = json.dumps(record, ensure_ascii=False)
        if len(line) > 12000:
            raise ValueError("Diagnostic event is too large.")
        lines.append(line)
    with LOCK:
        LOG_FOLDER.mkdir(parents=True, exist_ok=True)
        with (LOG_FOLDER / "panel.jsonl").open("a", encoding="utf-8") as stream:
            stream.write("\n".join(lines)+"\n")
    return {"accepted": len(lines)}
