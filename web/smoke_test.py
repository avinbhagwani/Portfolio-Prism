"""
Build-time check: start the site exactly as the container will, request a
few pages the way Cloud Run does, and fail the image build if any of them
errors. A broken build then never replaces the live revision.

    python -m web.smoke_test
"""

import subprocess
import sys
import time
import urllib.error
import urllib.request

PORT = 8099
PATHS = ["/", "/prism.css", "/factor/", "/api/indices", "/factor-analysis"]
HEADERS = {"X-Forwarded-For": "203.0.113.7, 169.254.1.1",
           "X-Forwarded-Proto": "https",
           "X-Cloud-Trace-Context": "0123456789abcdef0123456789abcdef/1;o=1"}


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def main():
    server = subprocess.Popen([sys.executable, "-m", "uvicorn", "web.server:app",
                               "--host", "127.0.0.1", "--port", str(PORT),
                               "--proxy-headers", "--forwarded-allow-ips=*",
                               "--lifespan", "on"])
    opener = urllib.request.build_opener(_NoRedirect)
    failed = []
    try:
        for _ in range(120):
            if server.poll() is not None:
                sys.exit(f"smoke test: server exited with code {server.returncode}")
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/favicon.svg", timeout=2)
                break
            except OSError:
                time.sleep(0.5)
        for path in PATHS:
            req = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}", headers=HEADERS)
            try:
                status = opener.open(req, timeout=60).status
            except urllib.error.HTTPError as e:
                status = e.code
            except OSError as e:
                status = repr(e)
            print(f"smoke test: {path} -> {status}", flush=True)
            if status not in (200, 301):
                failed.append(path)
    finally:
        server.terminate()
        server.wait(10)
    if failed:
        sys.exit(f"smoke test failed: {', '.join(failed)}")
    print("smoke test passed")


if __name__ == "__main__":
    main()
