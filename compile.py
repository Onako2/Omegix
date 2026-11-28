#!/usr/bin/env python3

import re
from pathlib import Path

ROOT = Path(__file__).parent

# .env
env = {}
for line in (ROOT / ".env").read_text().splitlines():
    line = line.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    key, value = line.split("=", 1)
    env[key.strip()] = value.strip()

# src
html = (ROOT / "base.html").read_text()
css = (ROOT / "main.css").read_text()
js = (ROOT / "moodle.js").read_text()
js += "\n" + (ROOT / "omegix.js").read_text()

# placeholder
for key, value in env.items():
    html = html.replace("{" + key + "}", value)
    css = css.replace("{" + key + "}", value)
    js = js.replace("{" + key + "}", value)

# css/js
html = html.replace('<link rel="stylesheet" href="main.css">', "")
html = html.replace('<script src="moodle.js"></script>', "")
html = html.replace('<script src="omegix.js"></script>', "")
html = re.sub(r"<style>.*?</style>", lambda m: f"<style>{css}</style>", html, count=1, flags=re.S)
html = re.sub(r"<script>.*?</script>", lambda m: f"<script>{js}</script>", html, count=1, flags=re.S)

(ROOT / "index.html").write_text(html)
print("wrote", ROOT / "index.html")
