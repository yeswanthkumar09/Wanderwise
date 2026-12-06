"""Authenticated internal HTTP server for Wanderwise Python Intelligence Service."""

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from app.itinerary_optimizer import optimize_itinerary_day
from app.routing_optimizer import optimize_route
from app.scoring import score_destinations
from app.similarity import find_similar_destinations

SERVICE_TOKEN = os.environ.get("PYTHON_INTELLIGENCE_TOKEN", "wanderwise_internal_dev_secret_key")


class IntelligenceHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, body: dict) -> None:
        raw = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _check_auth(self) -> bool:
        token = self.headers.get("X-Internal-Service-Token", "")
        if not SERVICE_TOKEN or token != SERVICE_TOKEN:
            self._send_json(401, {"success": False, "error": "UNAUTHORIZED_INTERNAL_CALL"})
            return False
        return True

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 2_000_000:
            raise ValueError("Invalid payload size")
        raw = self.rfile.read(length)
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("Payload must be a JSON object")
        return data

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {"success": True, "service": "wanderwise-intelligence", "status": "ok"})
            return
        self._send_json(404, {"success": False, "error": "NOT_FOUND"})

    def do_POST(self) -> None:
        if not self._check_auth():
            return
        try:
            payload = self._read_json()
        except Exception as exc:
            self._send_json(400, {"success": False, "error": "INVALID_JSON", "message": str(exc)})
            return

        if self.path == "/internal/recommendations/score":
            self._send_json(200, {"success": True, "data": score_destinations(payload)})
        elif self.path == "/internal/recommendations/similar":
            self._send_json(200, {"success": True, "data": find_similar_destinations(payload)})
        elif self.path == "/internal/routing/optimize":
            self._send_json(200, {"success": True, "data": optimize_route(payload)})
        elif self.path == "/internal/itinerary/optimize":
            self._send_json(200, {"success": True, "data": optimize_itinerary_day(payload)})
        else:
            self._send_json(404, {"success": False, "error": "NOT_FOUND"})

    def log_message(self, format: str, *args) -> None:
        return


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), IntelligenceHandler)
    print(f"Wanderwise Python Intelligence listening on http://127.0.0.1:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
