const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

function heatIndex(temperature, humidity) {
    const t = temperature * 9 / 5 + 32;
    const r = humidity;
    const preliminary = 0.5 * (t + 61 + (t - 68) * 1.2 + r * 0.094);
    if ((preliminary + t) / 2 < 80) return (preliminary - 32) * 5 / 9;

    // Rothfusz regression and the National Weather Service humidity adjustments.
    let index = -42.379 + 2.04901523 * t + 10.14333127 * r - 0.22475541 * t * r
        - 0.00683783 * t ** 2 - 0.05481717 * r ** 2 + 0.00122874 * t ** 2 * r
        + 0.00085282 * t * r ** 2 - 0.00000199 * t ** 2 * r ** 2;
    if (r < 13 && t >= 80 && t <= 112) {
        index -= (13 - r) / 4 * Math.sqrt((17 - Math.abs(t - 95)) / 17);
    } else if (r > 85 && t >= 80 && t <= 87) {
        index += (r - 85) / 10 * (87 - t) / 5;
    }
    return (index - 32) * 5 / 9;
}

document.getElementById("heat-tool").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const feelsLike = heatIndex(Number(data.get("temperature")), Number(data.get("humidity")));
    form.querySelector("output").value = "Estimated heat index in shade: " + number.format(feelsLike) + "°C.";
});

document.getElementById("ac-tool").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const energy = Number(data.get("power")) * Number(data.get("hours"));
    const cost = energy * Number(data.get("price"));
    form.querySelector("output").value = number.format(energy) + " kWh per day · " + rupees.format(cost)
        + " per day · " + rupees.format(cost * 30) + " over 30 days.";
});

document.getElementById("uv-tool").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const uv = Number(new FormData(form).get("index"));
    const levels = [[2, "Low"], [5, "Moderate"], [7, "High"], [10, "Very high"], [Infinity, "Extreme"]];
    const [, label] = levels.find(([max]) => uv <= max);
    form.querySelector("output").value = label + " UV. " + (uv >= 3
        ? "Use sun protection when outdoors."
        : "Check the forecast again if you will be outside later.");
});
