"""Local preview bridge between the teacher UI and a local model runtime.

This server never exposes model URLs or credentials to the browser. Bind only to
loopback. It is not a production server and must not be exposed to the internet.
"""

import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request

from .blueprint import build_blueprint, preflight_blueprint
from .core import ValidationError
from .generation import generate_slot
from .local_generate import _local_open, local_blueprint_proposer, local_generator

ORIGIN = "http://localhost:3000"
ALLOWED_HOSTS = {"localhost:8765", "127.0.0.1:8765"}
MAX_BODY = 256_000
_guard = threading.BoundedSemaphore(1)


def runtime_status(model, transport=_local_open):
    """Check configured model availability; local runtime must also be offline-managed."""
    if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,127}", model) or "cloud" in model.casefold():
        return {"available": False, "reason": "Configure a locally installed model using QGE_LOCAL_MODEL."}
    try:
        request = Request("http://127.0.0.1:11434/api/tags")
        with transport(request, timeout=2) as response:
            result = json.load(response)
        entries = result.get("models", [])
        found = next((item for item in entries if isinstance(item, dict) and (item.get("model") == model or item.get("name") == model)), None)
        if not found or found.get("remote_model") or found.get("remote_host"):
            return {"available": False, "reason": "Configured local model is not installed or is remote."}
        return {"available": True, "reason": "Local model available; network isolation remains the operator's responsibility."}
    except Exception:
        return {"available": False, "reason": "Local model runtime is not available."}


def dispatch(path, body, model, *, suggest=local_blueprint_proposer, generate=local_generator):
    """Process a validated JSON request; no persistence or approval actions."""
    if not isinstance(body, dict):
        raise ValidationError("request must be an object")
    if path == "/suggest":
        if set(body) != {"request"}:
            raise ValidationError("invalid suggestion request")
        result = build_blueprint(body["request"], lambda payload: suggest(payload, model=model))
        result["preflight"] = preflight_blueprint(result)
        return result
    if path == "/generate-slot":
        if set(body) - {"plan", "slot_id", "feedback", "previous_item"}:
            raise ValidationError("invalid generation request")
        feedback = body.get("feedback")
        if feedback is not None and (not isinstance(feedback, str) or not feedback.strip() or len(feedback) > 1000):
            raise ValidationError("feedback must be a non-empty string of at most 1000 characters")
        previous = body.get("previous_item")
        if previous is not None:
            if not isinstance(previous, dict):
                raise ValidationError("previous item must be an object")
            previous = {key: previous[key] for key in ("question", "answer", "quote", "options") if key in previous}
        result = generate_slot(body.get("plan"), body.get("slot_id"), lambda req: generate(req, model=model),
                               max_repairs=1, initial_feedback=[feedback] if feedback else [], previous_item=previous)
        return {"item": result.item, "errors": result.errors, "attempts": result.attempts, "status": result.status}
    raise ValidationError("unknown operation")


class Handler(BaseHTTPRequestHandler):
    server_version = "QGE-Local/1"

    def setup(self):
        super().setup()
        self.connection.settimeout(5)

    def log_message(self, format, *args):
        # Source material and tokens must not be written to console logs.
        pass

    def _trusted(self):
        return self.headers.get("Origin") == ORIGIN and self.headers.get("Host") in ALLOWED_HOSTS

    def _send(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        if self._trusted():
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Vary", "Origin")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        if not self._trusted() or self.path not in ("/suggest", "/generate-slot"):
            return self._send(403, {"error": "Forbidden"})
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "POST")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.end_headers()

    def do_GET(self):
        if not self._trusted():
            return self._send(403, {"error": "Forbidden"})
        if self.path != "/health":
            return self._send(404, {"error": "Not found"})
        self._send(200, runtime_status(os.environ.get("QGE_LOCAL_MODEL", "")))

    def do_POST(self):
        if not self._trusted():
            return self._send(403, {"error": "Forbidden"})
        if self.path not in ("/suggest", "/generate-slot"):
            return self._send(404, {"error": "Not found"})
        if self.headers.get("Transfer-Encoding"):
            return self._send(400, {"error": "Transfer encoding is not supported"})
        if self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
            return self._send(415, {"error": "JSON required"})
        try:
            size = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return self._send(400, {"error": "Content length required"})
        if not 0 < size <= MAX_BODY:
            return self._send(413, {"error": "Request too large"})
        try:
            body = json.loads(self.rfile.read(size))
        except (ValueError, UnicodeError, TimeoutError):
            return self._send(400, {"error": "Invalid or incomplete JSON"})
        model = os.environ.get("QGE_LOCAL_MODEL", "")
        if not runtime_status(model)["available"]:
            return self._send(503, {"error": "Local model is not available."})
        if not _guard.acquire(blocking=False):
            return self._send(429, {"error": "Local model is busy."})
        try:
            self._send(200, dispatch(self.path, body, model))
        except (ValidationError, ValueError, TypeError):
            self._send(400, {"error": "Invalid request or suggestion. Check source and blueprint."})
        except Exception:
            self._send(502, {"error": "Local generation failed."})
        finally:
            _guard.release()


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    print("Local question engine listening at http://127.0.0.1:8765", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
