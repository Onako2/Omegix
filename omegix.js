let entries = null;
let calendarSlots = [];
let calendarWeekStart = null;   // Monday (UTC midnight) of the week currently displayed
let baseWeekStart = null;       // Monday of the earliest bookable week (current week)
let maxWeeksAhead = 4;          // replaced at build time from OMEGIX_MAX_WEEKS_AHEAD
class BookEntry {
    constructor(action, id, comment, time, userId, userName) {
        this.action = action;
        this.id = id;
        this.comment = comment;
        this.time = time;
        this.userId = userId;
        this.userName = userName;
    }
}

function fillEntries() {
    return getBoard("{OMEGIX_MOODLE_BOARD_ACTIVITY_ID}")
        .then(async colResult => {
            const columnResult = getColumn(colResult, "{OMEGIX_MOODLE_COLUMN_ID}");
            if (columnResult.error) {
                throw new Error(columnResult.errorcode || "Booking column unavailable");
            }

            const notes = Array.isArray(columnResult.data.notes) ? columnResult.data.notes.slice() : [];
            notes.sort((a, b) => Number(a.timecreated || 0) - Number(b.timecreated || 0));
            const activeEntries = [];

            for (const note of notes) {
                const entry = parseEntry(note.content, note.userid);
                if (entry) applyHistoryEntry(entry, activeEntries);
            }

            entries = activeEntries;
            // Resolve display names for every active entry so any week we switch to
            // can render owner names without another round-trip.
            await Promise.all([...new Set(activeEntries.map(entry => entry.userId))].map(async userId => {
                const userName = await getMoodleUserName(userId);
                for (const entry of activeEntries) {
                    if (entry.userId === userId) entry.userName = userName;
                }
            }));
            renderEntries();
            return entries;
        })
        .catch(error => {
            console.error("fillEntries failed:", error);
            return null;
        });
}


function parseEntry(input, userId) {
    if (typeof input !== "string") {
        return null;
    }

    const noteText = new DOMParser().parseFromString(input, "text/html").body.textContent.trim();
    const splitted = noteText.split(";");
    if (splitted.length !== 6) {
        return null;
    }

    const action = splitted[0].trim();
    const id = splitted[1].trim();
    const time = splitted[3].trim();
    if ((action !== "CREATE" && action !== "DELETE") || !isUuid(id) || userId == null || !isValidTimeKey(time)) {
        return null;
    }

    const recordedUserId = splitted[4].trim();
    if (recordedUserId !== String(userId)) return null;

    let comment;
    let userName;
    try {
        comment = decodeURIComponent(splitted[2]);
        userName = decodeURIComponent(splitted[5]).trim();
    } catch (_) {
        return null;
    }

    if (!comment.trim() || comment.includes("<") || comment.includes(">") || !userName) {
        return null;
    }
    return new BookEntry(action, id, comment.trim(), time, String(userId), userName);
}

function applyHistoryEntry(entry, activeEntries) {
    if (entry.action === "DELETE") {
        const index = activeEntries.findIndex(active => active.id === entry.id && active.userId === entry.userId);
        if (index >= 0) activeEntries.splice(index, 1);
        return;
    }

    if (!isCurrentOrFutureTime(entry.time) || activeEntries.some(active => active.time === entry.time)) {
        return;
    }
    if (activeEntries.filter(active => active.userId === entry.userId).length >= 8) {
        return;
    }
    activeEntries.push(entry);
}

function isValidTimeKey(time) {
    const match = /^(\d{4})-W(\d{2})-D([1-5])-S(\d{1,2})$/.exec(time);
    return Boolean(match && Number(match[2]) >= 1 && Number(match[2]) <= 53 && Number(match[4]) < 100);
}

function isCurrentOrFutureTime(time) {
    const match = /^(\d{4})-W(\d{2})-D([1-5])-S(\d{1,2})$/.exec(time);
    if (!match) return false;

    const slotDate = getIsoWeekMonday(Number(match[1]), Number(match[2]));
    slotDate.setUTCDate(slotDate.getUTCDate() + Number(match[3]) - 1);
    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    return slotDate.getTime() >= todayUtc;
}

function getIsoWeekMonday(year, week) {
    const januaryFourth = new Date(Date.UTC(year, 0, 4));
    const mondayOffset = (januaryFourth.getUTCDay() + 6) % 7;
    januaryFourth.setUTCDate(januaryFourth.getUTCDate() - mondayOffset + (week - 1) * 7);
    return januaryFourth;
}

function getIsoWeekInfo(date) {
    const thursday = new Date(date.getTime());
    thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
    const year = thursday.getUTCFullYear();
    const firstThursday = new Date(Date.UTC(year, 0, 4));
    firstThursday.setUTCDate(firstThursday.getUTCDate() + 3 - ((firstThursday.getUTCDay() + 6) % 7));
    const week = 1 + Math.round((thursday - firstThursday) / 604800000);
    return { year, week };
}

function getTimeKey(day, slot) {
    const week = getIsoWeekInfo(calendarWeekStart);
    return `${week.year}-W${String(week.week).padStart(2, "0")}-D${day}-S${slot}`;
}

function renderEntries() {
    const calendar = document.getElementById("calendar");
    if (!calendar || !Array.isArray(entries)) return;

    for (const cell of calendar.querySelectorAll("[data-time-key]")) {
        cell.classList.remove("cal-claimed", "cal-claimed-noverif");
        cell.classList.add("cal-unclaimed");
        const spans = cell.querySelectorAll(".marquee-item");
        for (const span of spans) span.textContent = "";

        const booking = entries.find(entry => entry.time === cell.dataset.timeKey);
        if (!booking) continue;

        cell.classList.remove("cal-unclaimed");
        cell.classList.add("cal-claimed");
        const ownerName = booking.userName || `User ${booking.userId}`;
        const owner = booking.userId === String(moodleId.userId) ? `${ownerName} (you)` : ownerName;
        const label = `${owner} - ${booking.comment}`;
        for (const span of spans) span.textContent = label;
    }
}

let dialogManager = null;

function getDialogManager() {
    if (typeof document === "undefined") return null;
    if (!dialogManager) {
        dialogManager = document.createElement("div");
        dialogManager.classList.add("dialog-overlay");
        dialogManager.style.display = "none";
        document.body.appendChild(dialogManager);
    }
    return dialogManager;
}

function openDialog(type, message, options) {
    options = options || {};
    const overlay = getDialogManager();
    if (!overlay) return { value: null, cancel: false };

    overlay.innerHTML = "";
    overlay._result = { value: null, cancel: false };
    overlay._resolve = null;

    const box = document.createElement("div");
    box.classList.add("dialog-box");
    if (type === "confirm") box.classList.add("dialog-confirm");

    const header = document.createElement("div");
    header.classList.add("dialog-header");

    const title = document.createElement("span");
    title.classList.add("dialog-title");
    title.textContent = options.title || (type === "confirm" ? "Confirm" : "Omegix");

    const closeBtn = document.createElement("button");
    closeBtn.classList.add("dialog-close");
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.setAttribute("type", "button");
    closeBtn.textContent = "\u00d7";

    header.appendChild(title);
    header.appendChild(closeBtn);
    box.appendChild(header);

    const body = document.createElement("div");
    body.classList.add("dialog-body");

    const messageEl = document.createElement("p");
    messageEl.classList.add("dialog-message");
    messageEl.style.margin = "0 0 16px 0";
    messageEl.textContent = message;
    body.appendChild(messageEl);

    if (type === "prompt" && options.input) {
        const input = document.createElement("input");
        input.classList.add("dialog-input");
        input.type = typeof options.input === "string" ? options.input : "text";
        input.value = options.value || "";
        overlay._input = input;
        body.appendChild(input);
    }

    box.appendChild(body);

    const footer = document.createElement("div");
    footer.classList.add("dialog-footer");

    const okBtn = document.createElement("button");
    okBtn.classList.add("dialog-btn");
    if (type === "confirm") okBtn.classList.add("dialog-btn-ok");
    okBtn.setAttribute("type", "button");
    okBtn.textContent = options.okText || (type === "confirm" ? "Cancel" : "OK");
    okBtn.addEventListener("click", function () {
        closeDialog(overlay, overlay._result, false);
    });

    let cancelBtn = null;
    if (type !== "confirm") {
        cancelBtn = document.createElement("button");
        cancelBtn.classList.add("dialog-btn");
        cancelBtn.setAttribute("type", "button");
        cancelBtn.textContent = options.cancelText || "Cancel";
        cancelBtn.addEventListener("click", function () {
            closeDialog(overlay, overlay._result, true);
        });
    }
    footer.appendChild(okBtn);
    if (cancelBtn) footer.appendChild(cancelBtn);
    box.appendChild(footer);

    closeBtn.addEventListener("click", function () {
        closeDialog(overlay, overlay._result, true);
    });
    overlay.addEventListener("click", function (e) {
        if (e.target === overlay) closeDialog(overlay, overlay._result, true);
    });

    overlay.appendChild(box);
    overlay.style.display = "flex";

    if (type === "prompt" && options.input && options.autofocus !== false) {
        requestAnimationFrame(function () {
            const input = box.querySelector(".dialog-input");
            if (!input) return;
            input.focus();
            input.addEventListener("keydown", function (e) {
                if (e.key === "Enter") {
                    e.preventDefault();
                    closeDialog(overlay, overlay._result, false);
                }
            });
        });
    }

    return new Promise(function (resolve) {
        overlay._resolve = resolve;
    });
}

function closeDialog(overlay, result, cancel) {
    const manager = getDialogManager();
    if (manager === overlay && overlay._resolve) {
        if (result && result.value == null && overlay._input) {
            result.value = overlay._input.value;
        }
        overlay._resolve({ value: result.value, cancel: cancel });
    }
    overlay.style.display = "none";
}

async function prompt(message, options) {
    const p = await openDialog("prompt", message, options);
    return p.value;
}

async function confirm(message, options) {
    const c = await openDialog("confirm", message, options);
    return !c.cancel;
}

function alert(message) {
    openDialog("alert", message, { title: "Omegix" });
}

document.addEventListener("keydown", function (e) {
    const overlay = getDialogManager();
    if (!overlay || overlay.style.display === "none") return;

    if (e.key === "Escape") {
        e.preventDefault();
        closeDialog(overlay, overlay._result, true);
    } else if (e.key === "Enter") {
        e.preventDefault();
        closeDialog(overlay, overlay._result, false);
    }
});

async function handleCalendarClick(event) {
    const cell = event.target.closest("[data-time-key]");
    if (!cell || !cell.classList.contains("cal-available")) return;
    if (!Array.isArray(entries)) {
        alert("Bookings are still loading. Please try again.");
        return;
    }

    const time = cell.dataset.timeKey;
    const existing = entries.find(entry => entry.time === time);
    if (existing && existing.userId !== String(moodleId.userId)) {
        alert("That time slot has already been booked.");
        return;
    }

    if (!await fillEntries()) {
        alert("Could not refresh bookings. Please try again.");
        return;
    }

    const latest = entries.find(entry => entry.time === time);
    if (latest) {
        if (latest.userId !== String(moodleId.userId)) {
            alert("That time slot has already been booked.");
            return;
        }
        if (!confirm(`Cancel your booking for ${latest.comment}?`)) return;
        await writeEntry(new BookEntry("DELETE", latest.id, latest.comment, latest.time, latest.userId, latest.userName));
        return;
    }

    if (entries.filter(entry => entry.userId === String(moodleId.userId)).length >= 8) {
        alert("You can have at most 8 active bookings.");
        return;
    }

    const comment = await prompt("What are you printing?", { input: true });
    if (comment == null || !comment.trim()) return;
    if (!moodleId.userName) {
        alert("Could not load your Moodle profile name. Please reload and try again.");
        return;
    }
    await writeEntry(new BookEntry("CREATE", randomUuid(), comment.trim(), time, String(moodleId.userId), moodleId.userName));
}

async function writeEntry(entry) {
    const content = `${entry.action};${entry.id};${encodeURIComponent(entry.comment)};${entry.time};${entry.userId};${encodeURIComponent(entry.userName || "")}`;
    const result = await createPost("Omegix booking", content, entry.userId, entry.userName);
    const refreshed = await fillEntries();
    if (!refreshed) {
        alert("Could not verify the booking with Moodle. Reload the page to check its status.");
        return;
    }

    const entryIsActive = refreshed.some(active => active.id === entry.id && active.userId === entry.userId);
    if (entry.action === "CREATE" && !entryIsActive) {
        const slotBooking = refreshed.find(active => active.time === entry.time);
        if (slotBooking) {
            alert("That time slot is already booked.");
        } else if (result && isError(result)) {
            alert("Moodle did not accept the booking. Check the user ID, time slot, and active booking limit.");
        } else {
            alert("The booking was submitted but was not accepted into active history. Check the user ID, time slot, and active booking limit.");
        }
        return;
    }

    if (entry.action === "DELETE" && entryIsActive) {
        alert("Moodle did not remove the booking. Please try again.");
    }
}

let loaded = false;

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/i;

function isUuid(uuid) {
    return uuidRegex.test(uuid);
}

function randomUuid() {
    return self.crypto.randomUUID();
}

function askConsent() {
    document.getElementById("init-consent-btn").remove();
    let element = document.getElementById("consentius");
    let consent = document.createElement("div");
    consent.setAttribute("id", "consent");
    const notice = document.createElement("p");
    const licenseUrl = document.createElement("a");
    const agree = document.createElement("button");
    const decline = document.createElement("button");
    notice.innerText = "NOTICE: By using this tool you agree to the terms as described in the AGPL license.";
    licenseUrl.setAttribute("href", "https://github.com/Onako2/Omegix/blob/main/LICENSE");
    licenseUrl.setAttribute("target", "_blank");
    licenseUrl.setAttribute("rel", "noopener noreferrer");
    licenseUrl.innerText = "https://github.com/Onako2/Omegix/blob/main/LICENSE";
    agree.innerText = "Agree";
    agree.setAttribute("onClick", "start();");
    agree.classList.add("consent");
    decline.innerText = "Decline";
    decline.setAttribute("onClick", "alert('You have to agree in order to use this application! You may close this page.')");
    decline.classList.add("consent");
    element.appendChild(consent)
    consent.appendChild(notice);
    consent.appendChild(licenseUrl);
    consent.appendChild(document.createElement("br"))
    consent.appendChild(agree);
    consent.appendChild(decline);
}

function start() {
    showLoading(true);
    fetch('{OMEGIX_MOODLE}mod/board/view.php?id={OMEGIX_MOODLE_BOARD_ID}', {
        'credentials': 'include',
        'method': 'GET',
        'mode': 'cors'
    }).then(smth => {
        smth.text().then(async body => {
            const identity = extractMoodleIds(body);
            if (!identity) throw new Error("Could not read the Moodle user identity");
            moodleId.userName = await getMoodleUserName(identity.userId);
            await fillEntries();
            document.getElementById("calendar-whole").removeAttribute("hidden");
            document.getElementById("consent").remove();
            loaded = true;
            showLoading(false);
        }).catch(ex => {
            showLoading(false);
            alert("Omegix Error " + ex)
        })
    }).catch(ex => {
        showLoading(false);
        alert("Omegix Error: " + ex);
    });
}

// Monday (UTC midnight) of the ISO week that contains `date`.
function getWeekStart(date) {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = d.getUTCDay(); // 0=Sun..6=Sat
    const daysFromMonday = (day + 6) % 7; // Mon=0..Sun=6
    d.setUTCDate(d.getUTCDate() - daysFromMonday);
    return d;
}

function addDays(date, days) {
    const d = new Date(date.getTime());
    d.setUTCDate(d.getUTCDate() + days);
    return d;
}

function sameDay(a, b) {
    return a.getUTCFullYear() === b.getUTCFullYear()
        && a.getUTCMonth() === b.getUTCMonth()
        && a.getUTCDate() === b.getUTCDate();
}

// Read the build-time max-weeks-ahead value, tolerating an unreplaced placeholder.
function getMaxWeeksAhead() {
    let raw = "{OMEGIX_MAX_WEEKS_AHEAD}";
    if (raw === "{OMEGIX_MAX_WEEKS_AHEAD" + "}") {
        raw = "4";
    }
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n >= 0 ? n : 4;
}

// (Re)build the calendar grid for the currently selected week and refresh bookings.
function renderCalendar() {
    if (!calendarWeekStart) return;
    const slotsByDay = getSlotsByDay();
    const header = document.getElementById("week-display");
    const weekInfo = getIsoWeekInfo(calendarWeekStart);
    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const isCurrentWeek = sameDay(calendarWeekStart, baseWeekStart);
    header.innerText = "Kalenderwoche " + weekInfo.week + (isCurrentWeek ? "\n(diese Woche)" : "\n(Zukunft)");

    // Update week navigation controls.
    const prevBtn = document.getElementById("week-prev");
    const nextBtn = document.getElementById("week-next");
    const weekDiff = Math.round((calendarWeekStart - baseWeekStart) / 604800000);
    if (prevBtn) prevBtn.disabled = weekDiff <= 0;
    if (nextBtn) nextBtn.disabled = weekDiff >= maxWeeksAhead;

    // Clear existing rows (keep the header row).
    const calendar = document.getElementById("calendar");
    for (const row of Array.from(calendar.querySelectorAll("tr.cal-row"))) row.remove();

    for (let i = 0; i < calendarSlots.length; i++) {
        const row = document.createElement("tr");
        row.setAttribute("id", "cla-row-" + i);
        row.classList.add("cal-row");
        for (let j = 0; j < 6; j++) {
            const cell = document.createElement("th");
            const marquee = document.createElement("div");
            const span = document.createElement("span");
            const span2 = document.createElement("span");
            marquee.appendChild(span);
            marquee.appendChild(span2);
            marquee.classList.add("marquee");
            span.classList.add("marquee-item");
            span2.classList.add("marquee-item");
            cell.appendChild(marquee);
            if (j === 0) {
                cell.innerText = calendarSlots[i];
                cell.classList.add("cal-time");
            } else if (slotsByDay[j - 1].includes(String(i))) {
                cell.classList.add("cal-available", "cal-unclaimed");
                cell.dataset.timeKey = getTimeKey(j, i);
                // Disable slots on today or earlier (current day cannot be booked).
                const slotDate = addDays(calendarWeekStart, j - 1);
                if (slotDate.getTime() < todayUtc) {
                    cell.classList.remove("cal-available");
                    cell.classList.add("cal-past");
                    cell.title = "This time has already passed";
                } else if (slotDate.getTime() === todayUtc) {
                    cell.classList.remove("cal-available");
                    cell.classList.add("cal-today");
                    cell.title = "Same-day bookings are not allowed";
                } else {
                    cell.title = "Book this time slot";
                }
            }
            row.appendChild(cell);
        }
        calendar.appendChild(row);
    }

    if (Array.isArray(entries)) {
        renderEntries();
    } else {
        fillEntries();
    }
}

let slotsByDayCache = null;
function getSlotsByDay() {
    if (slotsByDayCache) return slotsByDayCache;
    let slotsMondayRaw = "{OMEGIX_SLOT_MONDAY}";
    if (slotsMondayRaw === "{OMEGIX_SLOT_MONDAY" + "}") slotsMondayRaw = "0;1;2;3";
    let slotsTuesdayRaw = "{OMEGIX_SLOT_TUESDAY}";
    if (slotsTuesdayRaw === "{OMEGIX_SLOT_TUESDAY" + "}") slotsTuesdayRaw = "0;1;2";
    let slotsWednesdayRaw = "{OMEGIX_SLOT_WEDNESDAY}";
    if (slotsWednesdayRaw === "{OMEGIX_SLOT_WEDNESDAY" + "}") slotsWednesdayRaw = "0;1;2;3";
    let slotsThursdayRaw = "{OMEGIX_SLOT_THURSDAY}";
    if (slotsThursdayRaw === "{OMEGIX_SLOT_THURSDAY" + "}") slotsThursdayRaw = "0;1;2";
    let slotsFridayRaw = "{OMEGIX_SLOT_FRIDAY}";
    if (slotsFridayRaw === "{OMEGIX_SLOT_FRIDAY" + "}") slotsFridayRaw = "0;1;2";
    slotsByDayCache = [slotsMondayRaw, slotsTuesdayRaw, slotsWednesdayRaw, slotsThursdayRaw, slotsFridayRaw]
        .map(daySlots => daySlots.split(";"));
    return slotsByDayCache;
}

function shiftWeek(deltaWeeks) {
    if (!baseWeekStart) return;
    const target = addDays(calendarWeekStart, deltaWeeks * 7);
    const diff = Math.round((target - baseWeekStart) / 604800000);
    if (diff < 0 || diff > maxWeeksAhead) return;
    calendarWeekStart = target;
    renderCalendar();
}

function tableInit() {
    maxWeeksAhead = getMaxWeeksAhead();

    let slotsRaw = "{OMEGIX_TIME_SLOTS}";
    if (slotsRaw === "{OMEGIX_TIME_SLOTS" + "}") {
        slotsRaw = "08:00-09:30;09:45-11:15;11:35-13:05;13:20-14:50";
    }
    calendarSlots = slotsRaw.split(";");

    // Base week is the week containing today (no longer skipping to next week).
    baseWeekStart = getWeekStart(new Date());
    calendarWeekStart = baseWeekStart;

    const prevBtn = document.getElementById("week-prev");
    const nextBtn = document.getElementById("week-next");
    if (prevBtn) prevBtn.addEventListener("click", () => shiftWeek(-1));
    if (nextBtn) nextBtn.addEventListener("click", () => shiftWeek(1));

    const reloadBtn = document.getElementById("calendar-reload");
    if (reloadBtn) reloadBtn.addEventListener("click", () => reloadCalendar());

    const calendar = document.getElementById("calendar");
    calendar.addEventListener("click", handleCalendarClick);
    renderCalendar();
}

// loading screen 
function showLoading(show) {
    const overlay = document.getElementById("loading-overlay");
    if (overlay) overlay.hidden = !show;
}

// Re-fetch bookings from Moodle and re-render the currently selected week.
async function reloadCalendar() {
    if (!loaded) return;
    const btn = document.getElementById("calendar-reload");
    if (btn) { btn.disabled = true; btn.classList.add("is-spinning"); }
    showLoading(true);
    try {
        const refreshed = await fillEntries();
        if (!refreshed) {
            alert("Could not reload bookings. Please try again.");
            return;
        }
        renderEntries();
    } catch (ex) {
        alert("Omegix Error " + ex);
    } finally {
        showLoading(false);
        if (btn) { btn.disabled = false; btn.classList.remove("is-spinning"); }
    }
}
