// The published European regulations message is delivered through the AdSense tag.
const choices = document.getElementById("privacy-choices");
choices.addEventListener("click", () => {
    if (typeof window.googlefc?.showRevocationMessage === "function") {
        window.googlefc.showRevocationMessage();
    } else {
        document.getElementById("privacy-status").textContent =
            "Google’s consent settings are unavailable here. You can manage cookies in your browser or use My Ad Center below.";
    }
});

document.getElementById("clear-weather").addEventListener("click", () => {
    const status = document.getElementById("weather-data-status");
    try {
        for (const key of ["journalPlace", "indiaJournalMET1", "indiaJournalV1"]) {
            sessionStorage.removeItem(key);
        }
        status.textContent = "Weather data cleared from this tab.";
    } catch {
        status.textContent = "Storage is unavailable. Use your browser’s site settings to clear weather data.";
    }
});
