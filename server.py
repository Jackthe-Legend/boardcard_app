"""
Board - Team print shop server
Runs with plain Python (no extra packages needed).
Usage:  python server.py
"""
import sqlite3, json, time, os, mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app.db")
PUBLIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")
PORT = 8000

def now(): return time.time()

def db():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c

def init():
    c = db()
    c.executescript("""
    CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      pass TEXT NOT NULL,
      role TEXT DEFAULT 'member',
      created_at REAL
    );
    CREATE TABLE IF NOT EXISTS cards(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id TEXT NOT NULL,
      title TEXT NOT NULL,
      client TEXT DEFAULT '',
      desc TEXT DEFAULT '',
      size TEXT DEFAULT '',
      material TEXT DEFAULT '',
      print_method TEXT DEFAULT '',
      assignee TEXT DEFAULT '',
      labels TEXT DEFAULT '[]',
      due TEXT DEFAULT '',
      done INTEGER DEFAULT 0,
      done_at REAL,
      created_by TEXT DEFAULT '',
      created_at REAL,
      updated_at REAL
    );
    """)
    c.commit()
    c.close()

def user_dict(r):
    return {"id": r["id"], "name": r["name"], "role": r["role"]}

def card_dict(r):
    return {
        "id": r["id"], "list_id": r["list_id"], "title": r["title"],
        "client": r["client"], "desc": r["desc"], "size": r["size"],
        "material": r["material"], "print_method": r["print_method"],
        "assignee": r["assignee"], "labels": json.loads(r["labels"] or "[]"),
        "due": r["due"], "done": bool(r["done"]),
        "done_at": r["done_at"], "created_by": r["created_by"],
        "created_at": r["created_at"], "updated_at": r["updated_at"],
    }

# ---------------- API handlers ----------------

def api_register(d):
    name = (d.get("name") or "").strip()
    pw = d.get("pass") or ""
    if not name or not pw:
        return 400, {"error": "نام و رمز الزامی است"}
    if len(pw) < 4:
        return 400, {"error": "رمز حداقل ۴ کاراکتر باشد"}
    c = db()
    try:
        c.execute("INSERT INTO users(name,pass,role,created_at) VALUES(?,?,?,?)",
                  (name, pw, "member", now()))
        c.commit()
    except sqlite3.IntegrityError:
        c.close()
        return 400, {"error": "این نام قبلاً ثبت شده است"}
    r = c.execute("SELECT * FROM users WHERE name=?", (name,)).fetchone()
    c.close()
    return 200, {"user": user_dict(r)}

def api_login(d):
    name = (d.get("name") or "").strip()
    pw = d.get("pass") or ""
    c = db()
    r = c.execute("SELECT * FROM users WHERE name=? AND pass=?", (name, pw)).fetchone()
    c.close()
    if not r:
        return 401, {"error": "نام یا رمز اشتباه است"}
    return 200, {"user": user_dict(r)}

def api_users():
    c = db()
    rows = c.execute("SELECT * FROM users ORDER BY name").fetchall()
    c.close()
    return 200, {"users": [user_dict(r) for r in rows]}

def api_get_cards():
    c = db()
    rows = c.execute("SELECT * FROM cards").fetchall()
    c.close()
    return 200, {"cards": [card_dict(r) for r in rows]}

def api_create_card(d):
    title = (d.get("title") or "").strip()
    if not title:
        return 400, {"error": "عنوان الزامی است"}
    c = db()
    cur = c.execute(
        """INSERT INTO cards(list_id,title,client,desc,size,material,print_method,
           assignee,labels,due,done,created_by,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (d.get("list_id", "todo"), title, d.get("client", ""), d.get("desc", ""),
         d.get("size", ""), d.get("material", ""), d.get("print_method", ""),
         d.get("assignee", ""), json.dumps(d.get("labels", []), ensure_ascii=False),
         d.get("due", ""), 1 if d.get("done") else 0,
         d.get("created_by", ""), now(), now()))
    cid = cur.lastrowid
    c.commit()
    r = c.execute("SELECT * FROM cards WHERE id=?", (cid,)).fetchone()
    c.close()
    return 200, {"card": card_dict(r)}

def api_update_card(cid, d):
    fields = ["title", "client", "desc", "size", "material", "print_method",
              "assignee", "due", "done", "list_id"]
    sets, vals = [], []
    for f in fields:
        if f in d:
            v = d[f]
            if f == "done":
                v = 1 if v else 0
                sets.append("done_at=?")
                vals.append(now() if v else None)
            sets.append(f + "=?")
            vals.append(v)
    if "labels" in d:
        sets.append("labels=?")
        vals.append(json.dumps(d["labels"], ensure_ascii=False))
    if not sets:
        return 400, {"error": "چیزی برای بروزرسانی نیست"}
    sets.append("updated_at=?")
    vals.append(now())
    vals.append(cid)
    c = db()
    c.execute("UPDATE cards SET %s WHERE id=?" % ", ".join(sets), vals)
    c.commit()
    r = c.execute("SELECT * FROM cards WHERE id=?", (cid,)).fetchone()
    c.close()
    if not r:
        return 404, {"error": "کارت یافت نشد"}
    return 200, {"card": card_dict(r)}

def api_delete_card(cid):
    c = db()
    c.execute("DELETE FROM cards WHERE id=?", (cid,))
    c.commit()
    c.close()
    return 200, {"ok": True}

def api_stats():
    c = db()
    rows = c.execute(
        """SELECT u.name,
               SUM(CASE WHEN c.done=1 THEN 1 ELSE 0 END) as done_count,
               SUM(CASE WHEN c.done=0 THEN 1 ELSE 0 END) as todo_count
           FROM users u
           LEFT JOIN cards c ON c.assignee = u.name
           GROUP BY u.name ORDER BY u.name""").fetchall()
    c.close()
    return 200, {"stats": [
        {"name": r["name"], "done": r["done_count"] or 0, "todo": r["todo_count"] or 0}
        for r in rows]}

ROUTES = {
    ("POST", "/api/register"): api_register,
    ("POST", "/api/login"): api_login,
    ("GET", "/api/users"): lambda d: api_users(),
    ("GET", "/api/cards"): lambda d: api_get_cards(),
    ("POST", "/api/cards"): api_create_card,
    ("GET", "/api/stats"): lambda d: api_stats(),
}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print("%s - %s" % (self.address_string(), fmt % args))

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        data = body if isinstance(body, bytes) else json.dumps(
            body, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _read_json(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(n) if n else b"{}"
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return {}

    def _serve_static(self, path):
        if path == "/":
            path = "/index.html"
        fname = os.path.normpath(path.lstrip("/"))
        if fname.startswith(".."):
            return self._send(403, {"error": "forbidden"})
        full = os.path.join(PUBLIC, fname)
        if not os.path.isfile(full):
            return self._send(404, {"error": "not found"})
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if fname.endswith(".js"):
            ctype = "text/javascript; charset=utf-8"
        elif fname.endswith(".css"):
            ctype = "text/css; charset=utf-8"
        elif fname.endswith(".html"):
            ctype = "text/html; charset=utf-8"
        with open(full, "rb") as f:
            self._send(200, f.read(), ctype)

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            cid = None
            parts = path.strip("/").split("/")
            if len(parts) == 3 and parts[1] == "cards":
                try:
                    cid = int(parts[2])
                except ValueError:
                    return self._send(400, {"error": "bad id"})
                return self._handle_api("DELETE", path, {}, cid)
            fn = ROUTES.get(("GET", path))
            if not fn:
                return self._send(404, {"error": "not found"})
            code, body = fn({})
            return self._send(code, body)
        return self._serve_static(path)

    def do_POST(self):
        path = urlparse(self.path).path
        d = self._read_json()
        fn = ROUTES.get(("POST", path))
        if not fn:
            return self._send(404, {"error": "not found"})
        code, body = fn(d)
        return self._send(code, body)

    def do_PUT(self):
        path = urlparse(self.path).path
        parts = path.strip("/").split("/")
        if len(parts) == 3 and parts[1] == "cards":
            try:
                cid = int(parts[2])
            except ValueError:
                return self._send(400, {"error": "bad id"})
            d = self._read_json()
            code, body = api_update_card(cid, d)
            return self._send(code, body)
        return self._send(404, {"error": "not found"})

    def do_DELETE(self):
        return self.do_GET()

if __name__ == "__main__":
    init()
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print("=" * 46)
    print("  Server running on port %d" % PORT)
    print("  Open in browser:  http://localhost:%d" % PORT)
    print("  Keep this window open. Ctrl+C to stop.")
    print("=" * 46)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
