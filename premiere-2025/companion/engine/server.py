# python · server.py · authenticated local companion · Windows · Python 3.10+
import argparse
import importlib.util
import json
import os
import re
from pathlib import Path
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
from captions import PRESETS, group_words
from render import fonts, preview, render
from transcribe import Transcriber, MODEL_PATH
from translate import Translator, MODEL_PATH as TRANSLATION_MODEL_PATH
from languages import WHISPER_CODES, TRANSLATION_CODES, language_list
from diagnostics import append_events

ROOT = Path(__file__).resolve().parent.parent
STATE = ROOT / "runtime"
OUTPUT = ROOT / "exports"
PORT = 47831
JOBS = {}
LOCK = threading.Lock()
POOL = ThreadPoolExecutor(max_workers=1, thread_name_prefix="legenda")
TRANSCRIBER = Transcriber()
TRANSLATOR = Translator()
def connection_token():
    # Reuse this project's existing secret so a companion restart does not
    # disconnect a panel that already chose connection.json.
    try:
        saved = json.loads((STATE / "connection.json").read_text(encoding="utf-8"))
        token = saved.get("token", "")
        if saved.get("url") == f"http://127.0.0.1:{PORT}" and isinstance(token, str) and re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token):
            return token
    except (OSError, ValueError, TypeError):
        pass
    return secrets.token_urlsafe(32)


TOKEN = connection_token()


def status():
    packages = {name: importlib.util.find_spec(name) is not None for name in ["av", "faster_whisper", "PIL", "numpy"]}
    return {"name": "Legenda Studio", "version": "0.3.7", "packages": packages,
            "modelReady": (MODEL_PATH / "model.bin").is_file(),
            "translationReady": (TRANSLATION_MODEL_PATH / "pytorch_model.bin").is_file(),
            "languages": language_list(WHISPER_CODES), "translationLanguages": language_list(TRANSLATION_CODES),
            "outputFolder": str(OUTPUT), "presets": PRESETS}


def job_snapshot(job_id):
    with LOCK:
        if job_id not in JOBS:
            raise ValueError("Job not found.")
        return dict(JOBS[job_id])


def create_job(kind, payload):
    with LOCK:
        if any(j["status"] in {"queued", "running"} for j in JOBS.values()):
            raise ValueError("Wait for the current job to finish.")
        # Retain output files; bound only the in-memory history.
        while len(JOBS) > 30:
            JOBS.pop(next(iter(JOBS)))
        job_id = secrets.token_hex(12)
        JOBS[job_id] = {"id": job_id, "status": "queued", "progress": 0, "message": "Queued…"}

    def progress(message, value):
        with LOCK:
            JOBS[job_id].update(message=message, progress=max(0, min(1, value)))

    def run():
        folder = OUTPUT / job_id
        try:
            with LOCK:
                JOBS[job_id]["status"] = "running"
            folder.mkdir(parents=True, exist_ok=False)
            if kind == "transcribe":
                result = TRANSCRIBER.run(payload, progress)
                result["cues"] = group_words(result["words"], payload.get("wordsPerCaption", 3))
            elif kind == "translate":
                result = TRANSLATOR.run(payload, progress)
            else:
                result = render(payload, folder, progress)
            (folder / "session.json").write_text(json.dumps({"input": payload, "result": result}, ensure_ascii=False, indent=2), encoding="utf-8")
            with LOCK:
                JOBS[job_id].update(status="done", result=result, progress=1, message="Done")
        except Exception as exc:
            with LOCK:
                JOBS[job_id].update(status="error", message=f"{type(exc).__name__}: {exc}")
    POOL.submit(run)
    return {"jobId": job_id}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        # No paths, transcript text or auth tokens in HTTP logs.
        pass

    def respond(self, code, value):
        data = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(data)

    def authorized(self):
        # Host check rejects DNS rebinding; tokens authorize every data route.
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.respond(403, {"error": "Invalid host."})
            return False
        expected = "Bearer " + TOKEN
        if not secrets.compare_digest(self.headers.get("Authorization", ""), expected):
            self.respond(401, {"error": "Unauthorized connection. Choose connection.json in the panel."})
            return False
        return True

    def do_OPTIONS(self):
        self.respond(200, {})

    def do_GET(self):
        if not self.authorized():
            return
        try:
            path = urlparse(self.path).path
            if path == "/v1/status":
                self.respond(200, status())
            elif path == "/v1/fonts":
                self.respond(200, {"fonts": list(fonts())})
            elif path.startswith("/v1/jobs/"):
                self.respond(200, job_snapshot(path.rsplit("/", 1)[-1]))
            else:
                self.respond(404, {"error": "Route not found."})
        except Exception as exc:
            self.respond(400, {"error": str(exc)})

    def do_POST(self):
        if not self.authorized():
            self.close_connection = True
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 4_000_000:
                self.close_connection = True
                self.respond(413, {"error": "Request is too large."})
                return
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError("Invalid request.")
            path = urlparse(self.path).path
            if path == "/v1/diagnostics":
                self.respond(200, append_events(payload))
            elif path == "/v1/group":
                self.respond(200, {"cues": group_words(payload["words"], payload.get("count", 3))})
            elif path == "/v1/preview":
                self.respond(200, preview(payload))
            elif path in {"/v1/transcribe", "/v1/translate", "/v1/render"}:
                self.respond(202, create_job(path.rsplit("/", 1)[-1], payload))
            else:
                self.respond(404, {"error": "Route not found."})
        except Exception as exc:
            self.respond(400, {"error": str(exc)})


def main():
    STATE.mkdir(exist_ok=True)
    OUTPUT.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    connection = {"url": f"http://127.0.0.1:{PORT}", "token": TOKEN}
    (STATE / "connection.json").write_text(json.dumps(connection), encoding="utf-8")
    print(f"Legenda Studio — local engine at {connection['url']}", flush=True)
    print(f"In the panel, click Connect and choose: {STATE / 'connection.json'}", flush=True)
    print("CTRL+C stops the engine. Startup does not download anything.", flush=True)
    try:
        server.serve_forever(poll_interval=0.3)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        POOL.shutdown(wait=True, cancel_futures=True)


if __name__ == "__main__":
    main()
