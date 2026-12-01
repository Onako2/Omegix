// Tested on bycs.de

let moodleId = null;

// we need sessions <3
function readMcfgText(html) {
  const marker = /M\.cfg\s*=\s*[{]/;
  const m = marker.exec(html);
  if (!m) return null;

  let depth = 0;
  let inString = false;
  let quote = '';
  let esc = false;
  let start = m.index + m[0].length - 1;

  for (let i = start; i < html.length; i++) {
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
  moodleId = cfg;
  if (cfg && cfg.sesskey != null && cfg.userId != null && cfg.contextInstanceId != null) {
    return {
      sesskey: String(cfg.sesskey),
      userId: cfg.userId,
      contextInstanceId: cfg.contextInstanceId,
    };
  }
}

async function getMoodleUserName(userId) {
  const id = String(userId);
  try {
    const profileUrl = new URL("{OMEGIX_MOODLE}user/profile.php", window.location.href);
    profileUrl.searchParams.set("id", id);
    const response = await fetch(profileUrl.toString(), {
      credentials: "include",
      method: "GET",
      mode: "cors",
    });
    if (!response.ok) throw new Error(`Profile request failed: ${response.status}`);

    const html = await response.text();
    const profile = new DOMParser().parseFromString(html, "text/html");
    return profile.querySelector(".page-header-headings h1")?.textContent?.trim() || null;
  } catch (error) {
    console.warn(`Could not load Moodle profile for user ${id}:`, error);
    return null;
  }
}

// create a simple text post (this isn't a linux iso platform)
function createPost(heading, content, userId = moodleId.userId, userName = moodleId.userName) {
  const body = new URLSearchParams({
    id: "0",
    columnid: "{OMEGIX_MOODLE_COLUMN_ID}",
    ownerid: String(userId),
    userid: String(userId),
    username: userName || moodleId.userName || "",
    groupid: "",
    sesskey: moodleId.sesskey,
    _qf__mod_board_local_form_note_edit: "1",
    heading: heading,
    content: content,
    mediatype: "0",
  }).toString();
  const url = "{OMEGIX_MOODLE}mod/board/note_create_ajax.php";
  return fetch(url, {
    'credentials': 'include',
    'method': 'POST',
    'mode': 'cors',
    'headers': {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'Accept': 'application/json, text/javascript, */*; q=0.01'
    },
    'body': body
  }).then(response => {
    return response.text().then(parseResult);
  }).catch(ex => {
    alert("Omegix Error " + ex);
  });
}

// Getting entire board
function getBoard(activityId) {
  const info = [
    {
      index: 0,
      methodname: "mod_board_get_board",
      args: {
        id: String(activityId),
        ownerid: 0,
        groupid: 0,
      },
    },
  ];
  const sesskey = moodleId.sesskey;
  const url = "{OMEGIX_MOODLE}lib/ajax/service.php?sesskey=" + sesskey + "&info=mod_board_get_board";
  return fetch(url, {
    'credentials': 'include',
    'method': 'POST',
    'mode': 'cors',
    'headers': {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/javascript, */*; q=0.01'
    },
    body: JSON.stringify(info)
  }).then(smth => {
    let json = smth.json().then(j => stripHtml(j));
    return json.then(getBoardResult);
  }).catch(ex => {
    alert("Omegix Error " + ex);
  });
}

// We do not need HTML tags :D
function stripHtml(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/\\</g, '</')    // Moodle escapes </ as \</
    .replace(/[<>]/g, '');    // remove all tag delimiters to prevent tag re-formation
}

function parseResult(raw) {
  const parsed = parseJson(raw);
  if (!parsed) return { error: true, errorcode: null, data: null, raw: raw };
  const result = Array.isArray(parsed) && parsed.length ? parsed[0] : parsed;
  return {
    error: result.error != null ? !!result.error : true,
    errorcode: result.errorcode != null ? String(result.errorcode) : null,
    data: result.data != null ? result.data : null,
    raw: raw,
  };
}

// True if a parsed Moodle result is an error response.
function isError(result) {
  if (result == null) return true;
  if (Array.isArray(result)) return result.length ? !!result[0].error : true;
  return !!result.error;
}

function getBoardResult(json) {
  if (!Array.isArray(json) || !json.length) return { error: true, errorcode: null, data: null };
  const entry = json[0];
  return {
    error: entry.error != null ? !!entry.error : true,
    errorcode: entry.errorcode != null ? String(entry.errorcode) : null,
    data: entry.data != null ? entry.data : null,
  };
}

function getColumn(result, columnId) {
  const columns = result && Array.isArray(result.data) ? result.data : (Array.isArray(result) ? result : null);
  if (!Array.isArray(columns)) return { error: true, errorcode: null, data: null };
  const column = columns.find(c => c != null && c.id != null && String(c.id) === String(columnId));
  if (!column) return { error: true, errorcode: "column not found", data: null };
  return { error: false, errorcode: null, data: column };
}

// Parse a JSON string, returning null if it is not valid JSON.
function parseJson(raw) {
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

// TODO: TEST, NOT TESTED YET!!!
function submitAssignment(assignmentId, itemid, text, opts) {
  opts = opts || {};
  const body = "lastmodified=" + (opts.lastmodified != null ? opts.lastmodified : 0) +
    "&id=" + (opts.id != null ? opts.id : assignmentId) +
    "&userid=" + (opts.userid != null ? opts.userid : moodleId.userId) +
    "&action=savesubmission&" +
    "sesskey=" + (opts.sesskey != null ? opts.sesskey : moodleId.sesskey) +
    "&_qf__mod_assign_submission_form=1&" +
    "mform_isexpanded_id_submissionheader=1&" +
    "onlinetext_editor%5Btext%5D=" + formEncode(text) +
    "&onlinetext_editor%5Bformat%5D=" + 1 +
    "&onlinetext_editor%5Bitemid%5D=" + itemid +
    "&submitbutton=" + formEncode("Änderungen speichern");
  return fetch("{OMEGIX_MOODLE}mod/assign/view.php", {
    'credentials': 'include',
    'method': 'POST',
    'mode': 'cors',
    'headers': {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    },
    'body': body
  }).then(smth => {
    return parseResult(smth.text());
  }).catch(ex => {
    alert("Omegix Error " + ex);
  });
}

function formEncode(value) {
  const encoded = encodeURIComponent(String(value));
  return encoded.replace(/%2F/g, '/').replace(/%20/g, '+');
}

function extractSubmissionIds(html) {
  const cfg = parseMcfg(html) || {};
  const pageUrl = typeof document !== 'undefined' ? document.URL : '';
  const m = /mod\/assign\/view\.php\?id=(\d+)/.exec(pageUrl);
  const assignmentId = m ? Number(m[1]) : null;
  return {
    assignmentId: assignmentId,
    itemid: extractEditorItemId(html),
    userid: cfg.userId != null ? cfg.userId : null,
    sesskey: cfg.sesskey != null ? cfg.sesskey : null,
  };
}

function extractEditorItemId(html) {
  const m = /onlinetext_editor\[itemid\][\"']\s*value\s*=\s*[\"']?\s*(\d+)/.exec(html);
  return m ? Number(m[1]) : null;
}

function submitAssignmentFromPage(text) {
  const ids = extractSubmissionIds(typeof document !== 'undefined' ? document.documentElement.outerHTML : '');
  if (ids.assignmentId == null) return parseResult("assignmentId not found on page");
  if (ids.itemid == null) return parseResult("submission header itemid not found on page");
  return submitAssignment(ids.assignmentId, ids.itemid, text, {
    userid: ids.userid,
    sesskey: ids.sesskey,
  });
}
