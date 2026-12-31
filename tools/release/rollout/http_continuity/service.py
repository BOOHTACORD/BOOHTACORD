"""Private rollout fixture. Deliberately leave upstream ports closed at startup."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import sys
import time


class Application(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(sys.argv[2].encode())

    def do_POST(self):
        body = self.rfile.read(int(self.headers['Content-Length']))
        print('drop' if self.path == '/api/drop' else 'accepted', flush=True)
        if self.path == '/api/drop':
            self.close_connection = True
            return
        self.send_response(200)
        self.end_headers()
        if self.path == '/api/held':
            self.wfile.write(sys.argv[2].encode() + b':')
        self.wfile.write(body)


if __name__ == '__main__':
    if sys.argv[2] == 'after':
        time.sleep(2)
    ThreadingHTTPServer(('', int(sys.argv[1])), Application).serve_forever()
