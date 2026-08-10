#!/usr/bin/env python3
"""E2E용 로컬 OTP 조회 서버 (.maestro/README.md 참조)

왜 필요한가
-----------
흐름 01은 이메일 OTP를 통과해야 하는데, 로컬 스택에는 메일 캐처가 없고
Supabase CLI 2.112는 `[auth.email.test_otp]`(고정 코드)를 지원하지 않는다.
GoTrue는 OTP를 `sha224(email + otp)` 해시로만 저장하므로 평문을 읽을 수 없다.

그래서 해시에서 6자리를 역산한다. 후보가 100만 개뿐이라 0.3초면 끝난다.
**로컬 개발 DB에 대해서만 동작한다** — 원격 DB에는 접근하지 않는다.

이 방식의 중요한 성질: 앱에는 어떤 인증 우회도 넣지 않는다. 앱은 실제
signInWithOtp → verifyOtp 경로를 그대로 통과하고, 이 서버는 사람이 메일함에서
코드를 확인하는 동작을 대신할 뿐이다.

사용
----
    python3 .maestro/otp-server.py &
    curl 'http://127.0.0.1:8474/otp?email=e2e@pawcket.test'
    → {"otp": "499739"}
"""
import hashlib
import json
import os
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

PORT = int(os.environ.get("E2E_OTP_PORT", "8474"))

# 접속 경로 두 가지 — 로컬은 docker exec, CI는 psql이 붙는 DATABASE_URL.
# CI에서는 컨테이너 이름이 프로젝트마다 달라 docker exec에 기댈 수 없다.
DB_CONTAINER = os.environ.get("SUPABASE_DB_CONTAINER", "supabase_db_pawcket")
DATABASE_URL = os.environ.get("DATABASE_URL")


def fetch_token_hash(email: str) -> str | None:
    """로컬 DB에서 최근 OTP 해시를 읽는다."""
    sql = (
        "select coalesce(nullif(recovery_token,''), nullif(confirmation_token,'')) "
        f"from auth.users where email = '{email}';"
    )
    argv = (
        ["psql", DATABASE_URL, "-A", "-t", "-c", sql]
        if DATABASE_URL
        else ["docker", "exec", "-i", DB_CONTAINER, "psql", "-U", "postgres",
              "-d", "postgres", "-A", "-t", "-c", sql]
    )
    try:
        out = subprocess.run(argv, capture_output=True, text=True, timeout=15)
    except Exception:
        return None
    value = out.stdout.strip()
    return value or None


def crack(email: str, token_hash: str) -> str | None:
    """sha224(email + otp) 역산 — 6자리라 완전 탐색이 가능하다."""
    prefix = email.encode()
    for i in range(1_000_000):
        otp = f"{i:06d}"
        if hashlib.sha224(prefix + otp.encode()).hexdigest() == token_hash:
            return otp
    return None


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802 (BaseHTTPRequestHandler 규약)
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            return self._json({"ok": True})
        if parsed.path != "/otp":
            return self._json({"error": "use /otp?email=..."}, 404)

        email = (parse_qs(parsed.query).get("email") or [""])[0]
        if not email:
            return self._json({"error": "email required"}, 400)

        token_hash = fetch_token_hash(email)
        if not token_hash:
            return self._json({"error": "no pending otp for this email"}, 404)

        otp = crack(email, token_hash)
        if not otp:
            # 해시 방식이 바뀌었거나 이메일이 다른 경우
            return self._json({"error": "otp not recoverable", "hash": token_hash}, 500)
        return self._json({"otp": otp})

    def _json(self, body: dict, status: int = 200) -> None:
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *_args) -> None:
        pass  # 요청 로그로 콘솔을 채우지 않는다


if __name__ == "__main__":
    print(f"OTP 서버 시작 — http://127.0.0.1:{PORT}/otp?email=...", file=sys.stderr)
    HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
