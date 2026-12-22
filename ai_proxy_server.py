from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, unquote, urlparse
from urllib.request import Request, urlopen
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

import cellpose_bridge
import relay_credential


APP_DIR = Path(__file__).resolve().parent
PORT = int(os.environ.get("GRAVEL_ANALYZER_PORT", "8765"))
OPENAI_IMAGE_EDIT_URL = "https://api.openai.com/v1/images/edits"
AI_RESULTS_DIR = APP_DIR / "AI识别结果"
LOCAL_CREDENTIAL_MARKER = "Bearer __GRAVEL_LOCAL_CREDENTIAL__"
RELAY_IMAGE_EDIT_URL = "https://api.qiuqiutoken.net/v1/images/edits"


class GravelAnalyzerHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(APP_DIR), **kwargs)

    def same_origin(self):
        host = self.headers.get("Host", "")
        allowed = {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}
        return host in allowed and self.headers.get("Origin", f"http://{host}") == f"http://{host}"

    def send_head(self):
        # Git metadata, local configuration and model files sit beside the web app.
        path = Path(self.translate_path(self.path)).resolve()
        if path.parent == APP_DIR and (path.name == "index.html" or path.name == "research.css" or path.suffix == ".js"):
            return super().send_head()
        for name, suffixes in (("vendor", {".js"}), ("examples", {".json"}), ("AI识别结果", {".png", ".jpg", ".jpeg", ".webp"})):
            if path.parent == APP_DIR / name and path.suffix.lower() in suffixes:
                return super().send_head()
        if urlparse(self.path).path == "/":
            self.path = "/index.html"
            return super().send_head()
        self.send_error(404)
        return None

    def end_headers(self):
        if self.same_origin() and self.headers.get("Origin"):
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        super().end_headers()

    def do_OPTIONS(self):
        if not self.same_origin():
            self.send_error(403)
            return
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        if not self.same_origin():
            self.send_error(403)
            return
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        if path == "/cellpose/status":
            try:
                self.send_json(cellpose_bridge.status())
            except Exception as exc:
                self.send_json_error(500, f"Cellpose status failed: {exc}")
            return
        if path == "/__health":
            try:
                relay_ready = bool(relay_credential.read_relay_api_key())
            except Exception:
                relay_ready = False
            payload = {
                "ok": True,
                "service": "gravel-analyzer-ai-proxy",
                "port": PORT,
                "app_dir": str(APP_DIR),
                "relay_credential_configured": relay_ready,
                "time": int(time.time()),
            }
            self.send_json(payload)
            return
        if path == "/relay/model-check":
            try:
                check = relay_credential.probe_models()
                self.send_json({k: check.get(k) for k in
                                ("credential_present", "http_status", "gpt_image_2_listed",
                                 "model_count", "connection_error_type")})
            except Exception as exc:
                self.send_json_error(500, f"Relay model check failed: {type(exc).__name__}")
            return
        super().do_GET()

    def do_POST(self):
        if not self.same_origin():
            self.send_error(403)
            return
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        if path == "/openai/v1/images/edits":
            self.proxy_openai_image_edit()
            return
        if path == "/proxy-json":
            self.proxy_json_request()
            return
        if path == "/save-ai-result":
            self.save_ai_result()
            return
        if path == "/cellpose/segment":
            self.cellpose_segment()
            return
        self.send_error(404, "Unknown API path")

    def read_body(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0:
            return b""
        return self.rfile.read(length)

    def proxy_openai_image_edit(self):
        auth = self.headers.get("Authorization", "")
        try:
            upstream_url = self.image_edit_upstream_url()
        except ValueError as exc:
            self.send_json_error(400, str(exc))
            return
        if auth == LOCAL_CREDENTIAL_MARKER:
            origin = self.headers.get("Origin", "")
            fetch_site = self.headers.get("Sec-Fetch-Site", "")
            allowed_origins = {f"http://127.0.0.1:{PORT}", f"http://localhost:{PORT}"}
            if upstream_url != RELAY_IMAGE_EDIT_URL:
                self.send_json_error(403, "Stored relay credential is restricted to its image-edit endpoint")
                return
            if origin and origin not in allowed_origins:
                self.send_json_error(403, "Cross-origin use of stored credential is not allowed")
                return
            if fetch_site and fetch_site not in ("same-origin", "none"):
                self.send_json_error(403, "Cross-site use of stored credential is not allowed")
                return
            try:
                key = relay_credential.read_relay_api_key()
            except Exception:
                key = None
            if not key:
                self.send_json_error(401, "Relay credential is not configured for this Windows user")
                return
            auth = "Bearer " + key
        if not auth.startswith("Bearer "):
            self.send_json_error(401, "Missing Authorization Bearer API key")
            return

        body = self.read_body()
        if not body:
            self.send_json_error(400, "Empty request body")
            return

        proxied = self.proxy_with_curl(upstream_url, auth, self.headers.get("Content-Type", "multipart/form-data"), body)
        if proxied:
            return

        req = Request(
            upstream_url,
            data=body,
            method="POST",
            headers={
                "Authorization": auth,
                "Content-Type": self.headers.get("Content-Type", "multipart/form-data"),
                "User-Agent": "curl/8.0 gravel-analyzer-proxy",
                "Accept": "application/json",
            },
        )
        try:
            with urlopen(req, timeout=180) as resp:
                payload = resp.read()
                self.send_response(resp.status)
                self.send_header("Content-Type", resp.headers.get("Content-Type", "application/json"))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(payload)
        except HTTPError as exc:
            payload = exc.read()
            self.send_response(exc.code)
            self.send_header("Content-Type", exc.headers.get("Content-Type", "application/json"))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)
        except URLError as exc:
            self.send_json_error(502, f"Image edit request failed: {exc.reason}")
        except Exception as exc:
            self.send_json_error(500, f"Proxy error: {exc}")

    def proxy_with_curl(self, upstream_url, auth, content_type, body):
        curl = shutil.which("curl.exe") or shutil.which("curl")
        if not curl:
            return False
        try:
            with tempfile.TemporaryDirectory() as tmp:
                tmp_path = Path(tmp)
                body_file = tmp_path / "request.bin"
                response_file = tmp_path / "response.bin"
                header_file = tmp_path / "headers.txt"
                config_file = tmp_path / "curl.conf"
                body_file.write_bytes(body)
                config_file.write_text(
                    "\n".join([
                        f'url = "{upstream_url}"',
                        'request = "POST"',
                        f'header = "Authorization: {auth}"',
                        f'header = "Content-Type: {content_type}"',
                        'header = "Accept: application/json"',
                        f'data-binary = "@{body_file.as_posix()}"',
                        f'output = "{response_file.as_posix()}"',
                        f'dump-header = "{header_file.as_posix()}"',
                        'write-out = "%{http_code}"',
                        "silent",
                        "show-error",
                        "location",
                        "max-time = 240",
                    ]),
                    encoding="utf-8",
                )
                completed = subprocess.run(
                    [curl, "-K", str(config_file)],
                    capture_output=True,
                    text=True,
                    timeout=260,
                )
                if completed.returncode != 0:
                    return False
                status_text = completed.stdout.strip()[-3:]
                if not status_text.isdigit():
                    return False
                payload = response_file.read_bytes() if response_file.exists() else b""
                content_type_out = self.content_type_from_headers(header_file) or "application/json"
                self.send_response(int(status_text))
                self.send_header("Content-Type", content_type_out)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(payload)
                return True
        except Exception:
            return False

    def content_type_from_headers(self, header_file):
        if not header_file.exists():
            return ""
        content_type = ""
        for line in header_file.read_text(encoding="iso-8859-1", errors="ignore").splitlines():
            if line.lower().startswith("content-type:"):
                content_type = line.split(":", 1)[1].strip()
        return content_type

    def image_edit_upstream_url(self):
        parsed = urlparse(self.path)
        values = parse_qs(parsed.query or "")
        upstream = values.get("upstream", [""])[0].strip()
        if not upstream:
            return OPENAI_IMAGE_EDIT_URL
        upstream = unquote(upstream)
        target = urlparse(upstream)
        if target.scheme != "https" or not target.netloc:
            raise ValueError("Upstream image edit URL must be an https URL")
        clean = upstream.rstrip("/")
        if clean.endswith("/v1"):
            clean += "/images/edits"
        elif not clean.endswith("/v1/images/edits"):
            clean += "/v1/images/edits"
        return clean

    def proxy_json_request(self):
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            self.send_json_error(401, "Missing Authorization Bearer API key")
            return
        body = self.read_body()
        if not body:
            self.send_json_error(400, "Empty request body")
            return
        parsed = urlparse(self.path)
        values = parse_qs(parsed.query or "")
        upstream = unquote(values.get("upstream", [""])[0].strip())
        target = urlparse(upstream)
        if target.scheme != "https" or not target.netloc:
            self.send_json_error(400, "Upstream JSON URL must be an https URL")
            return
        proxied = self.proxy_json_with_curl(upstream, auth, body)
        if proxied:
            return
        req = Request(
            upstream,
            data=body,
            method="POST",
            headers={
                "Authorization": auth,
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "curl/8.0 gravel-analyzer-proxy",
            },
        )
        try:
            with urlopen(req, timeout=240) as resp:
                payload = resp.read()
                self.send_response(resp.status)
                self.send_header("Content-Type", resp.headers.get("Content-Type", "application/json"))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(payload)
        except HTTPError as exc:
            payload = exc.read()
            self.send_response(exc.code)
            self.send_header("Content-Type", exc.headers.get("Content-Type", "application/json"))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)
        except Exception as exc:
            self.send_json_error(500, f"JSON proxy error: {exc}")

    def proxy_json_with_curl(self, upstream_url, auth, body):
        curl = shutil.which("curl.exe") or shutil.which("curl")
        if not curl:
            return False
        try:
            with tempfile.TemporaryDirectory() as tmp:
                tmp_path = Path(tmp)
                body_file = tmp_path / "request.json"
                response_file = tmp_path / "response.bin"
                header_file = tmp_path / "headers.txt"
                config_file = tmp_path / "curl.conf"
                body_file.write_bytes(body)
                config_file.write_text(
                    "\n".join([
                        f'url = "{upstream_url}"',
                        'request = "POST"',
                        f'header = "Authorization: {auth}"',
                        'header = "Content-Type: application/json"',
                        'header = "Accept: application/json"',
                        f'data-binary = "@{body_file.as_posix()}"',
                        f'output = "{response_file.as_posix()}"',
                        f'dump-header = "{header_file.as_posix()}"',
                        'write-out = "%{http_code}"',
                        "silent",
                        "show-error",
                        "location",
                        "max-time = 240",
                    ]),
                    encoding="utf-8",
                )
                completed = subprocess.run([curl, "-K", str(config_file)], capture_output=True, text=True, timeout=260)
                if completed.returncode != 0:
                    return False
                status_text = completed.stdout.strip()[-3:]
                if not status_text.isdigit():
                    return False
                payload = response_file.read_bytes() if response_file.exists() else b""
                content_type_out = self.content_type_from_headers(header_file) or "application/json"
                self.send_response(int(status_text))
                self.send_header("Content-Type", content_type_out)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(payload)
                return True
        except Exception:
            return False

    def save_ai_result(self):
        try:
            raw = self.read_body()
            if not raw:
                self.send_json_error(400, "Empty request body")
                return
            data = json.loads(raw.decode("utf-8"))
            filename = self.safe_filename(data.get("filename") or "AI_redline.png")
            if not filename.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                filename += ".png"
            data_url = data.get("dataUrl") or ""
            match = re.match(r"^data:image/(png|jpeg|jpg|webp);base64,(.+)$", data_url, re.I | re.S)
            if not match:
                self.send_json_error(400, "Expected image dataUrl")
                return
            ext = "jpg" if match.group(1).lower() in ("jpeg", "jpg") else match.group(1).lower()
            if not filename.lower().endswith(f".{ext}"):
                filename = re.sub(r"\.[^.]+$", "", filename) + f".{ext}"
            AI_RESULTS_DIR.mkdir(parents=True, exist_ok=True)
            target = self.unique_path(AI_RESULTS_DIR / filename)
            target.write_bytes(base64.b64decode(match.group(2)))
            rel_url = "/AI识别结果/" + quote(target.name)
            self.send_json({
                "ok": True,
                "filename": target.name,
                "path": str(target),
                "url": rel_url,
            })
        except Exception as exc:
            self.send_json_error(500, f"Save AI result failed: {exc}")


    def cellpose_segment(self):
        try:
            raw = self.read_body()
            if not raw:
                self.send_json_error(400, "Empty request body")
                return
            payload = json.loads(raw.decode("utf-8"))
            result = cellpose_bridge.segment(payload)
            self.send_json(result)
        except json.JSONDecodeError:
            self.send_json_error(400, "Invalid JSON request")
        except (ValueError, RuntimeError) as exc:
            self.send_json_error(400, str(exc))
        except Exception as exc:
            self.send_json_error(500, f"Cellpose segmentation failed: {exc}")

    def safe_filename(self, value):
        name = Path(str(value)).name.strip() or "AI_redline.png"
        return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name)

    def unique_path(self, path):
        if not path.exists():
            return path
        stem = path.stem
        suffix = path.suffix
        for index in range(1, 10000):
            candidate = path.with_name(f"{stem}_{index:03d}{suffix}")
            if not candidate.exists():
                return candidate
        raise RuntimeError("Too many duplicate AI result files")

    def send_json_error(self, status, message):
        self.send_json({"error": {"message": message}}, status)

    def send_json(self, data, status=200):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)


def main():
    os.chdir(APP_DIR)
    server = ThreadingHTTPServer(("127.0.0.1", PORT), GravelAnalyzerHandler)
    print(f"Gravel analyzer server: http://127.0.0.1:{PORT}/index.html", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    try:
        main()
    except OSError as exc:
        print(f"Failed to start server on 127.0.0.1:{PORT}: {exc}", file=sys.stderr)
        sys.exit(1)
