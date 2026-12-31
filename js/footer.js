const copyrightYear = Number(new Intl.DateTimeFormat("en", {
    year: "numeric", timeZone: "Asia/Kolkata"
}).format(new Date()));
if (copyrightYear > 2026) {
    document.querySelector(".copyright span").textContent = "2026–" + copyrightYear;
}
