let loaded = false;

function askConsent() {
    document.getElementById("init-consent-btn").remove();
    let element = document.getElementById("start");
    const notice = document.createElement("p");
    const licenseUrl = document.createElement("a");
    const agree = document.createElement("button");
    const decline = document.createElement("button");
    notice.innerText = "NOTICE: By using this tool you agree to the terms as described in the AGPL license.";
    licenseUrl.setAttribute("href", "https://" + "github.com/Onako2/Omegix/blob/main/LICENSE");
    licenseUrl.setAttribute("target", "_blank");
    licenseUrl.setAttribute("rel", "noopener noreferrer");
    licenseUrl.innerText = "https://" + "github.com/Onako2/Omegix/blob/main/LICENSE";
    agree.innerText = "Agree";
    agree.setAttribute("onClick", "start();");
    agree.classList.add("consent");
    decline.innerText = "Decline";
    decline.setAttribute("onClick", "alert('You have to agree in order to use this application! You may close this page.')");
    decline.classList.add("consent");
    element.appendChild(notice);
    element.appendChild(licenseUrl);
    element.appendChild(document.createElement("br"))
    element.appendChild(agree);
    element.appendChild(decline);
}

function start() {
    fetch('https://' + '{OMEGIX_MOODLE}mod/board/view.php?id={OMEGIX_MOODLE_BOARD_ID}', {
        'credentials': 'include',
        'method': 'GET',
        'mode': 'cors'
    }).then(smth => {
        smth.text().then(body => {
            const list = document.getElementsByClassName("consent");
            for (let i = 0; i < list.length; i++) {
                list[i].remove();
            }
            loaded = true
        }).catch(ex => {
            alert("Omegix Error " + ex)
        })
    }).catch(ex => {
        alert("Omegix Error: " + ex);
    });
}
