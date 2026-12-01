// TODO: Implement

let entries = null;
let calendarSlots = [];
let calendarWeekStart = null;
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

class EncryptedEntry {
    constructor(input, user) {
        this.input = input;
        this.user = user;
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
            const visibleTimeKeys = new Set(
                Array.from(document.querySelectorAll("[data-time-key]"), cell => cell.dataset.timeKey)
            );
            const visibleEntries = activeEntries.filter(entry => visibleTimeKeys.has(entry.time));
            await Promise.all([...new Set(visibleEntries.map(entry => entry.userId))].map(async userId => {
                const userName = await getMoodleUserName(userId);
                for (const entry of visibleEntries) {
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

    const comment = prompt("What are you printing?");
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

class CryptoEntry {
    constructor(pub, registration, validation, username, role) {
        this.pub = pub; // public key
        this.registration = registration; // time when the user submitted the key
        this.validation = validation; // time when the key has gained trust
        this.username = username; // username of the holder of the private key
        this.role = role; // roles: user,admin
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

// https://www.geeksforgeeks.org/javascript/calculate-current-week-number-in-javascript/
function getDateWeek(date) {
    const currentDate = 
        (typeof date === 'object') ? date : new Date();
    const januaryFirst = 
        new Date(currentDate.getFullYear(), 0, 1);
    const daysToNextMonday = 
        (januaryFirst.getDay() === 1) ? 0 : 
        (7 - januaryFirst.getDay()) % 7;
    const nextMonday = 
        new Date(currentDate.getFullYear(), 0, 
        januaryFirst.getDate() + daysToNextMonday);

    return (currentDate < nextMonday) ? 52 : 
    (currentDate > nextMonday ? Math.ceil(
    (currentDate - nextMonday) / (24 * 3600 * 1000) / 7) : 1);
}

const currentDate = new Date();
const day = currentDate.getUTCDay() // we want to work independently of time zones, users might be in different time zones
let weekNumber = getDateWeek() + 1;
if (day >= 5) {
    weekNumber++; // On weekends, we'll use the next week for planning
}

function askConsent() {
    document.getElementById("init-consent-btn").remove();
    let element = document.getElementById("start");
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
            // createPost("Header", "krasser content!");
            // TODO: Remove, this is just temporary
            document.getElementById("consent").remove();
            loaded = true;
        }).catch(ex => {
            alert("Omegix Error " + ex)
        })
    }).catch(ex => {
        alert("Omegix Error: " + ex);
    });
}

// Source: https://www.geeksforgeeks.org/javascript/calculate-current-week-number-in-javascript/
function getDateWeek(date) {
    const currentDate = 
        (typeof date === 'object') ? date : new Date();
    const januaryFirst = 
        new Date(currentDate.getFullYear(), 0, 1);
    const daysToNextMonday = 
        (januaryFirst.getDay() === 1) ? 0 : 
        (7 - januaryFirst.getDay()) % 7;
    const nextMonday = 
        new Date(currentDate.getFullYear(), 0, 
        januaryFirst.getDate() + daysToNextMonday);

    return (currentDate < nextMonday) ? 52 : 
    (currentDate > nextMonday ? Math.ceil(
    (currentDate - nextMonday) / (24 * 3600 * 1000) / 7) : 1);
}

function tableInit() {
    let header = document.getElementById("week-display");
    const today = new Date();
    const weekday = today.getUTCDay();
    const daysUntilNextMonday = ((8 - weekday) % 7) || 7;
    calendarWeekStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    calendarWeekStart.setUTCDate(calendarWeekStart.getUTCDate() + daysUntilNextMonday + (weekday >= 5 ? 7 : 0));
    const weekInfo = getIsoWeekInfo(calendarWeekStart);
    header.innerText = "Kalenderwoche " + weekInfo.week;
    let slotsRaw = "{OMEGIX_TIME_SLOTS}";
    if (slotsRaw == "{OMEGIX_TIME_SLOTS" + "}") {
        slotsRaw = "08:00-09:30;09:45-11:15;11:35-13:05;13:20-14:50";
    }
    let slotsMondayRaw = "{OMEGIX_SLOT_MONDAY}";
    if (slotsMondayRaw == "{OMEGIX_SLOT_MONDAY" + "}") {
        slotsMondayRaw = "0;1;2;3";
    }
    let slotsTuesdayRaw = "{OMEGIX_SLOT_TUESDAY}";
    if (slotsTuesdayRaw == "{OMEGIX_SLOT_TUESDAY" + "}") {
        slotsTuesdayRaw = "0;1;2";
    }
    let slotsWednesdayRaw = "{OMEGIX_SLOT_WEDNESDAY}";
    if (slotsWednesdayRaw == "{OMEGIX_SLOT_WEDNESDAY" + "}") {
        slotsWednesdayRaw = "0;1;2;3";
    }
    let slotsThursdayRaw = "{OMEGIX_SLOT_THURSDAY}";
    if (slotsThursdayRaw == "{OMEGIX_SLOT_THURSDAY" + "}") {
        slotsThursdayRaw = "0;1;2";
    }
    let slotsFridayRaw = "{OMEGIX_SLOT_FRIDAY}"
    if (slotsFridayRaw == "{OMEGIX_SLOT_FRIDAY" + "}") {
        slotsFridayRaw = "0;1;2";
    }
    calendarSlots = slotsRaw.split(";");
    const slotsByDay = [slotsMondayRaw, slotsTuesdayRaw, slotsWednesdayRaw, slotsThursdayRaw, slotsFridayRaw]
        .map(daySlots => daySlots.split(";"));

    let calendar = document.getElementById("calendar");
    for (let i = 0; i < calendarSlots.length; i++) {
        let row = document.createElement("tr");
        row.setAttribute("id", "cla-row-" + i);
        row.classList.add("cal-row");
        for (let j = 0; j < 6; j++) {
            let cell = document.createElement("th");
            let marquee = document.createElement("div");
            let span = document.createElement("span");
            let span2 = document.createElement("span");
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
                cell.title = "Book this time slot";
            }
            row.appendChild(cell);
        }
        calendar.appendChild(row);
    }

    calendar.addEventListener("click", handleCalendarClick);
    renderEntries();
}
