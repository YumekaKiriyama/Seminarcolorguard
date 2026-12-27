#!/bin/zsh
cd "$(dirname "$0")" || exit 1
python3 - <<'PY'
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import webbrowser
with ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler) as server:
    url='http://127.0.0.1:%d/index.html'%server.server_port
    print(url,'終了するには Control+C')
    webbrowser.open(url)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
PY
