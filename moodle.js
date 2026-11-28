// Tested on bycs.de

// we need sessions <3
function readMcfgText(html) {
  const marker = /M\.cfg\s*=\s*\{/;
  const m = marker.exec(html);
  if (!m) return null;

  let depth = 0;
  let inString = false;
  let quote = '';
  let esc = false;
  let start = m.index;

  for (let i = m.index; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === quote) {
        inString = false;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const text = html.slice(start, i + 1);
        // Validate before trusting it.
        try {
          JSON.parse(text);
          return text;
        } catch (_) {
          return null;
        }
      }
    }
  }
  return null;
}

// Parse the `M.cfg` object from the HTML
function parseMcfg(html) {
  const text = readMcfgText(html);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}

// moodle ids
function extractMoodleIds(html) {
  if (typeof html !== 'string' || html.length === 0) {
    throw new TypeError('extractMoodleIds(html) expects a non-empty HTML string');
  }

  const cfg = parseMcfg(html);
  if (cfg && cfg.sesskey != null && cfg.userId != null && cfg.contextInstanceId != null) {
    return {
      sesskey: String(cfg.sesskey),
      userId: cfg.userId,
      contextInstanceId: cfg.contextInstanceId,
    };
  }
}

// Browser convenience: expose on the global scope.
if (typeof window !== 'undefined') {
  window.extractMoodleIds = extractMoodleIds;
}
