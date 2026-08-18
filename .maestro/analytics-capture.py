#!/usr/bin/env python3
"""계측 수집기 — 앱이 실제로 보내는 PostHog 페이로드를 받아 적는다.

태소노미에 이벤트를 등록하는 것과 그 이벤트가 실제로 나가는 것은 다른 이야기다.
운영 PostHog 없이 후자를 확인하려고 둔 것으로, 앱이 보내는 요청을 그대로 받아
이벤트 이름과 속성을 출력한다.

  python3 .maestro/analytics-capture.py &        # 127.0.0.1:9010
  # apps/mobile/.env.local:
  #   EXPO_PUBLIC_POSTHOG_KEY=phc_local_capture
  #   EXPO_PUBLIC_POSTHOG_HOST=http://localhost:9010
  # → Metro 재시작(EXPO_PUBLIC_*는 번들 시점에 인라인된다) 후 흐름 실행

수집 결과는 stdout과 /tmp/pawcket-analytics.jsonl에 남는다.
"""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer

OUT = '/tmp/pawcket-analytics.jsonl'


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802 (BaseHTTPRequestHandler 규약)
        length = int(self.headers.get('Content-Length', 0))
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            payload = {'_raw': raw.decode('utf-8', 'replace')}
        # PostHog는 단건(capture)과 묶음(batch) 두 형태로 보낸다
        events = payload.get('batch') or [payload]
        with open(OUT, 'a') as f:
            for e in events:
                if not isinstance(e, dict):
                    continue
                f.write(json.dumps(e, ensure_ascii=False) + '\n')
                print(f"[capture] {e.get('event')} {json.dumps(e.get('properties', {}), ensure_ascii=False)[:400]}",
                      flush=True)
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(b'{"status":1}')

    def do_GET(self):  # noqa: N802
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'ok')

    def log_message(self, *_args):
        pass  # 요청 로그는 위 [capture] 줄로 충분하다


if __name__ == '__main__':
    print('analytics capture on 127.0.0.1:9010 →', OUT, flush=True)
    HTTPServer(('127.0.0.1', 9010), Handler).serve_forever()
