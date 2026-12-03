"""LibSearch local server. Requires Python 3.10+ and no external packages."""
import argparse
import json
from mimetypes import guess_type
from shutil import copyfileobj
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from http.cookies import SimpleCookie, CookieError
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "dist"
BOOKS = {book[0]: book[5] for book in json.loads((WEB / "books.json").read_text(encoding="utf-8"))}
DATABASE = ROOT / "libsearch.sqlite3"
REPORTS = ROOT / "docs" / "labs"
REPORT_PATH = re.compile(r"/reports/(LibSearch-(?:LZ-(?:0[1-9]|1[0-5])\.docx|Word-LZ-01-15\.zip)|evidence/(?:financial-model\.xlsx|LibSearch-defense\.pptx|forecast\.ipynb|throughput\.csv))")


def connect():
    return sqlite3.connect(DATABASE, timeout=10)


def initialize():
    with closing(connect()) as db, db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS reservations (
                session TEXT NOT NULL,
                book_id INTEGER NOT NULL,
                created TEXT NOT NULL,
                PRIMARY KEY (session, book_id)
            )
        """)


def state(db, session):
    stock = BOOKS.copy()
    for book_id, used in db.execute("SELECT book_id, COUNT(*) FROM reservations GROUP BY book_id"):
        if book_id in stock:
            stock[book_id] = max(0, stock[book_id] - used)
    reservations = dict(db.execute(
        "SELECT book_id, created FROM reservations WHERE session = ?", (session,)
    ))
    return {"stock": stock, "reservations": reservations}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def session(self):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", ""))
            token = cookie["libsearch"].value if "libsearch" in cookie else ""
            if re.fullmatch(r"[a-f0-9]{48}", token):
                return token, False
        except CookieError:
            pass
        return secrets.token_hex(24), True

    def respond(self, status, data, session=None):
        payload = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        if session:
            self.send_header("Set-Cookie", f"libsearch={session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        path = urlsplit(self.path).path
        report = REPORT_PATH.fullmatch(path)
        if report:
            self.send_report(REPORTS / report[1])
        elif path in {"/", "/index.html", "/project.html"}:
            page = "project.html" if path == "/project.html" else "index.html"
            content = (WEB / page).read_text(encoding="utf-8")
            payload = content.replace("<head>", '<head><meta name="libsearch-server" content="sqlite">', 1).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        elif path == "/api/state":
            session, new = self.session()
            with closing(connect()) as db:
                db.execute("BEGIN")
                self.respond(200, state(db, session), session if new else None)
        elif path in {"/app.js", "/style.css", "/books.json", "/hero.jpg", "/project.css", "/project.js", "/project.json", "/evidence.json"}:
            super().do_GET()
        else:
            self.send_error(404)

    def send_report(self, path):
        try:
            report = path.open("rb")
        except FileNotFoundError:
            self.send_error(404)
            return
        with report:
            self.send_response(200)
            self.send_header("Content-Type", guess_type(path.name)[0] or "application/octet-stream")
            self.send_header("Content-Disposition", f'attachment; filename="{path.name}"')
            self.send_header("Content-Length", str(path.stat().st_size))
            self.end_headers()
            copyfileobj(report, self.wfile)

    def change(self, cancel):
        match = re.fullmatch(r"/api/reservations/([0-9]{1,9})", urlsplit(self.path).path)
        if not match or int(match[1]) not in BOOKS:
            self.respond(404, {"message": "Кітап табылмады."})
            return
        origin = self.headers.get("Origin")
        if self.headers.get("Sec-Fetch-Site") == "cross-site" or (
            origin and origin != f"http://{self.headers.get('Host')}"
        ):
            self.respond(403, {"message": "Сұрауға рұқсат жоқ."})
            return
        book_id = int(match[1])
        session, new = self.session()
        try:
            with closing(connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                old = state(db, session)
                if cancel:
                    db.execute("DELETE FROM reservations WHERE session = ? AND book_id = ?", (session, book_id))
                elif book_id in old["reservations"] or old["stock"][book_id] < 1:
                    self.respond(409, {"message": "Бұл кітапты қазір брондау мүмкін емес.", "state": old})
                    return
                else:
                    created = datetime.now(timezone.utc).isoformat()
                    db.execute("INSERT INTO reservations VALUES (?, ?, ?)", (session, book_id, created))
                updated = state(db, session)
            self.respond(200, {"state": updated}, session if new else None)
        except sqlite3.Error:
            self.respond(503, {"message": "Бронды сақтау мүмкін болмады. Қайталап көр."})

    def do_POST(self):
        self.change(cancel=False)

    def do_DELETE(self):
        self.change(cancel=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    initialize()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        print(f"LibSearch: http://127.0.0.1:{args.port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
