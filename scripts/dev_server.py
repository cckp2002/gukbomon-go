# -*- coding: utf-8 -*-
"""
내 컴퓨터에서 앱을 열어 볼 때 쓰는 아주 작은 웹 서버 (개발용).
  실행:  python scripts/dev_server.py        →  브라우저에서 http://localhost:8765 열기
- 파일을 고치고 새로고침하면 바로 반영되도록 캐시를 끈다.
- 카메라·GPS는 https 또는 localhost에서만 동작하므로, 내 컴퓨터에서는 localhost로 열면 된다.
"""
import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


Handler.extensions_map.update({".json": "application/json", ".svg": "image/svg+xml", ".js": "text/javascript"})

if __name__ == "__main__":
    # 브라우저가 파일 여러 개를 동시에 요청하므로 여러 줄기(스레드)로 처리한다
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    with http.server.ThreadingHTTPServer(("", PORT), Handler) as httpd:
        print(f"국보몬 GO 개발 서버: http://localhost:{PORT}  (끄려면 Ctrl+C)")
        httpd.serve_forever()
