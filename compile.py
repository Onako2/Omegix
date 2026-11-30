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
moodle = (ROOT / "moodle.js").read_text()
omegix = (ROOT / "omegix.js").read_text()

# placeholder
for key, value in env.items():
    html = html.replace("{" + key + "}", value)
    css = css.replace("{" + key + "}", value)
    moodle = moodle.replace("{" + key + "}", value)
    omegix = omegix.replace("{" + key + "}", value)

(ROOT / "build").mkdir(parents=True, exist_ok=True)
(ROOT / "build/index.html").write_text(html)
print("wrote", ROOT / "build/index.html")
(ROOT / "build/main.css").write_text(css)
print("wrote", ROOT / "build/main.css")
(ROOT / "build/moodle.js").write_text(moodle)
print("wrote", ROOT / "build/moodle.js")
(ROOT / "build/omegix.js").write_text(omegix)
print("wrote", ROOT / "build/omegix.js")
