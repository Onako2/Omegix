// TODO: Implement
class BookEntry {
    constructor(action, id, comment) {
        this.action = action;
        this.id = id;
        this.comment = comment;
    }
}

let loaded = false;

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
        smth.text().then(body => {
            extractMoodleIds(body);
            // createPost("Header", "krasser content!");
            // TODO: Remove, this is just temporary
            getBoard("{OMEGIX_MOODLE_BOARD_ACTIVITY_ID}")
                .then(colResult => {
                    const col = getColumn(colResult, "{OMEGIX_MOODLE_COLUMN_ID}").data;
                    alert(stripHtml(col ? ("name=" + col.name + " notes=" + col.notes.map(n => n.content).join("")) : col));
                });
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
    let slots = slotsRaw.split(";");
    let slotsMonday = slotsMondayRaw.split(";");
    let slotsTuesday = slotsTuesdayRaw.split(";");
    let slotsWednesday = slotsWednesdayRaw.split(";");
    let slotsThursday = slotsThursdayRaw.split(";");
    let slotsFriday = slotsFridayRaw.split(";");

    let calendar = document.getElementById("calendar");
    for (let i = 0; i < slots.length; i++) {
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
            if (j == 0) {
                cell.innerText = slots[i];
                cell.classList.add("cal-time");
            }
            if (j == 1) {
                if (slotsMonday.includes(i + "")) {
                    cell.classList.add("cal-available");
                    cell.classList.add("cal-unclaimed");
                }
            }
            if (j == 2) {
                if (slotsTuesday.includes(i + "")) {
                    cell.classList.add("cal-available");
                    cell.classList.add("cal-unclaimed");
                }
            }
            if (j == 3) {
                if (slotsWednesday.includes(i + "")) {
                    cell.classList.add("cal-available");
                    cell.classList.add("cal-unclaimed");
                }
            }
            if (j == 4) {
                if (slotsThursday.includes(i + "")) {
                    cell.classList.add("cal-available");
                    cell.classList.add("cal-unclaimed");
                    if (i == 1) {
                        cell.classList.add("cal-claimed-noverif");
                        span.textContent = "UNVERIFIED BELEGT - Max Mustermann"; // TODO: Remove
                        span2.textContent = "UNVERIFIED BELEGT - Max Mustermann";
                    } else {
                        cell.classList.add("cal-unclaimed");
                    }
                }
            }
            if (j == 5) {
                if (slotsFriday.includes(i + "")) {
                    cell.classList.add("cal-available");
                    if (i == 1) {
                        cell.classList.add("cal-claimed");
                        span.textContent = "BELEGT - Max Mustermann";
                        span2.textContent = "BELEGT - Max Mustermann";
                    } else {
                        cell.classList.add("cal-unclaimed");
                    }
                }
            }
            row.appendChild(cell);
        }
        calendar.appendChild(row);
    }
}