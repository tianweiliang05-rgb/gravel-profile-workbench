"""Optional local preview server. The app also works by opening index.html."""
import argparse
import ai_proxy_server as proxy
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser

class WorkbenchServer(ThreadingHTTPServer):
    # Browsers request multiple local scripts and styles at the same time.
    request_queue_size = 64

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    handler=proxy.GravelAnalyzerHandler
    for port in range(args.port,min(65536,args.port+35)):
        try:
            server=WorkbenchServer(('127.0.0.1',port),handler)
            break
        except OSError:
            continue
    else:
        raise SystemExit('No free port. Open index.html directly.')
    proxy.PORT=port
    url=f'http://127.0.0.1:{port}/index.html'
    print(f'Gravel Profile Workbench 5.6.0: {url}',flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__=='__main__':
    main()
