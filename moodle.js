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

  // 1) Preferred: the inline M.cfg object.
  const cfg = parseMcfg(html);
  if (cfg && cfg.sesskey != null && cfg.userId != null && cfg.contextInstanceId != null) {
    return {
      sesskey: String(cfg.sesskey),
      userId: cfg.userId,
      contextInstanceId: cfg.contextInstanceId,
    };
  }

  alert("Fallback!!")

  // 2) Fallbacks per field, in order of reliability.

  // sesskey: hidden form field <input name="sesskey" value="..."> or quoted attr.
  let sesskey = null;
  let sessMatch = html.match(/(?:name|value)\s*=\s*["']sesskey["']\s*[> ]\s*["']([^"']+)["']/i);
  if (sessMatch) sesskey = sessMatch[1];
  if (!sesskey) {
    sessMatch = html.match(/["']sesskey["']\s*[:=]\s*["']([^"']+)["']/i);
    if (sessMatch) sesskey = sessMatch[1];
  }

  // userId: body class `u-\d+` (Moodle user id) or any `data-userid="123"`.
  let userId = null;
  const bodyMatch = html.match(/(?:^|\s)u-(\d+)(?:\s|$)/);
  if (bodyMatch) userId = Number(bodyMatch[1]);
  if (userId == null) {
    const dataMatch = html.match(/\bdata-userid\s*=\s*["'](\d+)["']/i);
    if (dataMatch) userId = Number(dataMatch[1]);
  }

  // contextInstanceId: the course module id equals the context instance id.
  // Body class `cmid-\d+`, or a module URL `?id=\d+` on a mod_* page, or
  // the cmid attribute on the activity board wrapper.
  let contextInstanceId = null;
  const cmidMatch = html.match(/\bcmid-(\d+)\b/);
  if (cmidMatch) contextInstanceId = Number(cmidMatch[1]);
  if (contextInstanceId == null) {
    const urlMatch = html.match(/mod\/[^"']+id=(\d+)/);
    if (urlMatch) contextInstanceId = Number(urlMatch[1]);
  }

  if (sesskey == null || userId == null || contextInstanceId == null) {
    const missing = [];
    if (!sesskey) missing.push('sesskey');
    if (userId == null) missing.push('userId');
    if (contextInstanceId == null) missing.push('contextInstanceId');
    throw new Error(`Could not extract ${missing.join(', ')} from the HTML`);
  }

  return {
    sesskey,
    userId,
    contextInstanceId,
  };
}

// Browser convenience: expose on the global scope.
if (typeof window !== 'undefined') {
  window.extractMoodleIds = extractMoodleIds;
}
