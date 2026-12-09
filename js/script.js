const indiaTimeZone = "Asia/Kolkata";
const indiaClock = new Intl.DateTimeFormat("en-IN", {
    timeZone: indiaTimeZone, hour: "numeric", minute: "2-digit", hour12: true
});
const indiaDate = new Intl.DateTimeFormat("en-IN", {
    timeZone: indiaTimeZone, weekday: "long", day: "numeric", month: "long"
});
const forecastClock = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC", hour: "numeric", minute: "2-digit", hour12: true
});
const forecastHour = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC", hour: "numeric", hour12: true
});
const forecastWeekday = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short" });
const forecastDay = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });

const regionPicker = document.getElementById("region-picker");
const citySearch = document.getElementById("city-search");
const cityQuery = document.getElementById("city-query");
const searchStatus = document.getElementById("search-status");
const searchResults = document.getElementById("search-results");
const weatherStatus = document.getElementById("weather-status");
const refreshButton = document.getElementById("weather-updated");

const defaultLocation = indiaLocations.find(location => location.name === "Srinagar");
let activeLocation = defaultLocation;
let weatherRequest;
let searchRequest;

const weatherConditions = new Map([
    [0, ["Clear", "sun"]],
    [1, ["Mainly Clear", "cloud-sun"]],
    [2, ["Partly Cloudy", "cloud-sun"]],
    [3, ["Overcast", "cloud"]],
    [45, ["Fog", "cloud-fog"]],
    [48, ["Freezing Fog", "cloud-fog"]],
    [51, ["Light Drizzle", "cloud-drizzle"]],
    [53, ["Drizzle", "cloud-drizzle"]],
    [55, ["Heavy Drizzle", "cloud-drizzle"]],
    [56, ["Light Freezing Drizzle", "cloud-drizzle"]],
    [57, ["Heavy Freezing Drizzle", "cloud-drizzle"]],
    [61, ["Light Rain", "cloud-rain"]],
    [63, ["Rain", "cloud-rain"]],
    [65, ["Heavy Rain", "cloud-rain"]],
    [66, ["Light Freezing Rain", "cloud-rain"]],
    [67, ["Heavy Freezing Rain", "cloud-rain"]],
    [71, ["Light Snow", "cloud-snow"]],
    [73, ["Snow", "cloud-snow"]],
    [75, ["Heavy Snow", "cloud-snow"]],
    [77, ["Snow Grains", "cloud-snow"]],
    [80, ["Light Rain Showers", "cloud-rain"]],
    [81, ["Rain Showers", "cloud-rain"]],
    [82, ["Heavy Rain Showers", "cloud-rain"]],
    [85, ["Light Snow Showers", "cloud-snow"]],
    [86, ["Heavy Snow Showers", "cloud-snow"]],
    [95, ["Thunderstorm", "cloud-lightning"]],
    [96, ["Thunderstorm With Slight Hail", "cloud-lightning"]],
    [99, ["Thunderstorm With Heavy Hail", "cloud-lightning"]]
]);

function updateTime() {
    const now = new Date();
    setText("live-time", indiaClock.format(now) + " IST");
    setText("local-date", indiaDate.format(now));
}

function setText(id, value) {
    document.getElementById(id).textContent = value;
}

function locationLabel({ name, district, region }) {
    return [...new Set([name, district, region].filter(Boolean))].join(", ");
}

async function getJSON(endpoint, params, signal) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(params).toString();
    const response = await fetch(url, { signal, cache: "no-store" });
    if (!response.ok) throw new Error(`Open-Meteo request failed (${response.status})`);
    return response.json();
}

// Open-Meteo returns local times without an offset. Preserve the wall time on devices in other zones.
function formatForecastDate(value, formatter) {
    if (typeof value !== "string") return "—";
    const date = new Date(value.includes("T") ? value + "Z" : value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) ? formatter.format(date) : "—";
}

function formatValue(value, unit) {
    return Number.isFinite(value) ? Math.round(value) + unit : "—";
}

function weatherIcon(icon) {
    return `<i data-lucide="${icon}" aria-hidden="true"></i>`;
}

function renderAQI(aqi) {
    const element = document.getElementById("aqi");
    if (!Number.isFinite(aqi) || aqi < 0) {
        element.textContent = "US AQI unavailable";
        return;
    }
    const categories = [
        [50, "Good", "#176344"],
        [100, "Moderate", "#765300"],
        [150, "Unhealthy for Sensitive Groups", "#8b4100"],
        [200, "Unhealthy", "#a02e24"],
        [300, "Very Unhealthy", "#6f358c"],
        [Infinity, "Hazardous", "#861e37"]
    ];
    const [, label, color] = categories.find(([limit]) => aqi <= limit);
    const status = document.createElement("span");
    status.textContent = label;
    status.style.color = color;
    element.replaceChildren(`US AQI ${aqi} • `, status);
}

function renderHourly(hourly, currentHour, current) {
    const container = document.getElementById("hourly-forecast");
    const nextHours = [];
    for (const [index, time] of (hourly.time ?? []).entries()) {
        if (time > currentHour) nextHours.push(index);
        if (nextHours.length === 5) break;
    }

    const entries = [
        ["Now", current.weather_code, current.temperature_2m],
        ...nextHours.map(index => [
            formatForecastDate(hourly.time[index], forecastHour),
            hourly.weather_code?.[index],
            hourly.temperature_2m?.[index]
        ])
    ];
    container.replaceChildren();
    for (const [time, code, temperature] of entries) {
        const [condition, icon] = weatherConditions.get(code) ?? ["Unavailable", "cloud"];
        const card = document.createElement("div");
        card.className = "hour-card";
        card.setAttribute("aria-label", `${time}: ${condition}, ${formatValue(temperature, "°C")}`);
        card.innerHTML = `
            <p class="hour-time">${time}</p>
            <div class="hour-icon">${weatherIcon(icon)}</div>
            <h3 class="hour-temp">${formatValue(temperature, "°C")}</h3>`;
        container.append(card);
    }
}

function renderWeekly(daily, today) {
    const container = document.getElementById("weekly-forecast");
    container.replaceChildren();
    const dates = (daily.time ?? []).slice(0, 7);
    if (dates.length === 0) container.textContent = "Seven-day forecast unavailable.";
    dates.forEach((date, index) => {
        const card = document.createElement("div");
        card.className = "week-card";
        const [condition, icon] = weatherConditions.get(daily.weather_code?.[index])
            ?? ["Unavailable", "cloud"];
        const day = date === today ? "Today" : formatForecastDate(date, forecastWeekday);
        card.innerHTML = `
            <p class="week-day">${day}</p>
            <p class="week-date">${formatForecastDate(date, forecastDay)}</p>
            <div class="week-icon">${weatherIcon(icon)}</div>
            <p class="week-condition">${condition}</p>
            <p class="week-temp">${formatValue(daily.temperature_2m_max?.[index], "°")} /
                ${formatValue(daily.temperature_2m_min?.[index], "°")}</p>`;
        container.append(card);
    });
}

function renderWeather({ current, hourly = {}, daily = {} }) {
    if (!current || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(current.time)) {
        throw new Error("Open-Meteo returned no current forecast");
    }

    const today = current.time.slice(0, 10);
    const currentHour = current.time.slice(0, 13) + ":00";
    const hourIndex = hourly.time?.indexOf(currentHour) ?? -1;
    const todayIndex = daily.time?.indexOf(today) ?? -1;
    const [condition, icon] = weatherConditions.get(current.weather_code) ?? ["Unavailable", "cloud"];

    setText("temperature", formatValue(current.temperature_2m, "°C"));
    setText("condition", condition);
    setText("feels-like", "Feels like " + formatValue(current.apparent_temperature, "°C"));
    setText("humidity", formatValue(current.relative_humidity_2m, "%"));
    setText("wind", formatValue(current.wind_speed_10m, " km/h"));
    setText("precipitation", formatValue(hourly.precipitation_probability?.[hourIndex], "%"));
    setText("sunrise", formatForecastDate(daily.sunrise?.[todayIndex], forecastClock));
    setText("sunset", formatForecastDate(daily.sunset?.[todayIndex], forecastClock));
    document.getElementById("main-weather-icon").innerHTML = weatherIcon(icon);
    renderHourly(hourly, currentHour, current);
    renderWeekly(daily, today);
    window.lucide?.createIcons();
}

async function refreshWeather(location) {
    weatherRequest?.abort();
    // Keep the controller so a new selection can cancel both data requests.
    const controller = new AbortController();
    weatherRequest = controller;
    const coordinates = { latitude: location.latitude, longitude: location.longitude };
    const place = locationLabel(location);
    weatherStatus.textContent = `Loading weather for ${place}…`;
    refreshButton.disabled = true;
    refreshButton.textContent = "Refreshing…";

    const aqi = getJSON("https://air-quality-api.open-meteo.com/v1/air-quality", {
        ...coordinates, current: "us_aqi"
    }, controller.signal).then(data => {
        if (!controller.signal.aborted) renderAQI(data.current?.us_aqi);
    }).catch(() => {
        if (!controller.signal.aborted) renderAQI();
    });

    try {
        const forecast = await getJSON("https://api.open-meteo.com/v1/forecast", {
            ...coordinates, timezone: indiaTimeZone,
            current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
            hourly: "temperature_2m,weather_code,precipitation_probability",
            daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset"
        }, controller.signal);
        if (controller.signal.aborted) return;
        renderWeather(forecast);
        refreshButton.textContent = "↻ Updated: " + formatForecastDate(forecast.current.time, forecastClock);
        weatherStatus.textContent = "";
    } catch {
        if (controller.signal.aborted) return;
        if (document.getElementById("condition").textContent === "Loading weather…") {
            setText("condition", "Forecast unavailable");
        }
        weatherStatus.textContent = `Couldn’t update the forecast for ${place}. Try refreshing.`;
        refreshButton.textContent = "↻ Refresh weather";
    } finally {
        if (!controller.signal.aborted) refreshButton.disabled = false;
    }
    await aqi;
}

function selectLocation(location) {
    activeLocation = location;
    setText("current-location", locationLabel(location));
    for (const id of ["temperature", "humidity", "wind", "precipitation", "sunrise", "sunset"]) {
        setText(id, "—");
    }
    setText("condition", "Loading weather…");
    setText("feels-like", "Feels like —");
    setText("aqi", "US AQI —");
    for (const id of ["main-weather-icon", "hourly-forecast", "weekly-forecast"]) {
        document.getElementById(id).replaceChildren();
    }
    refreshWeather(location);
}

function clearSearch() {
    searchRequest?.abort();
    searchStatus.textContent = "";
    searchResults.replaceChildren();
    searchResults.hidden = true;
}

async function findCities(event) {
    event.preventDefault();
    clearSearch();
    const name = cityQuery.value.trim();
    if (name.length < 2) {
        searchStatus.textContent = "Enter at least two characters.";
        return;
    }
    const controller = new AbortController();
    searchRequest = controller;
    searchStatus.textContent = "Searching…";
    try {
        const data = await getJSON("https://geocoding-api.open-meteo.com/v1/search", {
            name, countryCode: "IN", count: 10, language: "en"
        }, controller.signal);
        if (controller.signal.aborted) return;
        const matches = (data.results ?? []).filter(result => result.country_code === "IN"
            && Number.isFinite(result.latitude) && Number.isFinite(result.longitude));
        for (const { name, admin2, admin1, latitude, longitude } of matches) {
            const location = { name, district: admin2, region: admin1, latitude, longitude };
            const item = document.createElement("li");
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = locationLabel(location);
            button.addEventListener("click", () => {
                cityQuery.value = name;
                regionPicker.value = "";
                clearSearch();
                cityQuery.focus();
                selectLocation(location);
            });
            item.append(button);
            searchResults.append(item);
        }
        searchResults.hidden = matches.length === 0;
        searchStatus.textContent = matches.length
            ? `${matches.length} matching ${matches.length === 1 ? "location" : "locations"}.`
            : "No matching locations in India. Try another spelling or a nearby city.";
    } catch {
        if (!controller.signal.aborted) searchStatus.textContent = "City search is unavailable. Try again.";
    }
}

updateTime();
setInterval(updateTime, 1000);
indiaLocations.forEach((location, index) => {
    regionPicker.add(new Option(`${location.region} — ${location.name}`, index));
});
regionPicker.value = indiaLocations.indexOf(defaultLocation);
regionPicker.addEventListener("change", () => {
    if (regionPicker.value === "") return;
    cityQuery.value = "";
    clearSearch();
    selectLocation(indiaLocations[Number(regionPicker.value)]);
});
citySearch.addEventListener("submit", findCities);
cityQuery.addEventListener("input", clearSearch);
refreshButton.addEventListener("click", () => refreshWeather(activeLocation));
selectLocation(defaultLocation);
window.lucide?.createIcons();
