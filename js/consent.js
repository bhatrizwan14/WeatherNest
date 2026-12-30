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
