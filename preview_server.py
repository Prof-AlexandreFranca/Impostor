from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).parent

class SpaHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        clean = path.split('?', 1)[0].split('#', 1)[0].lstrip('/')
        candidate = (ROOT / clean).resolve()
        try:
            candidate.relative_to(ROOT.resolve())
        except ValueError:
            return str(ROOT / 'index.html')
        if candidate.is_file():
            return str(candidate)
        return str(ROOT / 'index.html')

if __name__ == '__main__':
    ThreadingHTTPServer(('0.0.0.0', 3000), SpaHandler).serve_forever()
