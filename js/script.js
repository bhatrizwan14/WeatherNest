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
    timeZone: "UTC", hour: "numeric", minute: "2-digit", hour12: true
});
const forecastWeekday = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short" });
const forecastDay = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });

const regionLinks = document.getElementById("region-links");
const citySearch = document.getElementById("city-search");
const cityQuery = document.getElementById("city-query");
const searchStatus = document.getElementById("search-status");
const searchResults = document.getElementById("search-results");
const weatherStatus = document.getElementById("weather-status");
const locateButton = document.getElementById("use-location");
const locationStatus = document.getElementById("location-status");
const refreshButton = document.getElementById("weather-updated");

const defaultLocation = indiaLocations.find(location => location.name === "Srinagar");
let activeLocation = defaultLocation;
let weatherRequest;
let searchRequest;
let searchTimer;
const quarterHour = 15 * 60 * 1000;
let lastForecastAttempt = 0;
let forecastTimer;
const requestedView = window.location.pathname.match(/^\/weather\/[^/]+\/([^/]+)\/?$/)?.[1];
const selectionTime = new URLSearchParams(window.location.search).get("at");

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
    const url = new URL(endpoint, window.location.origin);
    url.search = new URLSearchParams(params).toString();
    const response = await fetch(url, { signal, cache: "no-store" });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return response.json();
}

// The forecast adapter returns local times without an offset. Preserve the wall time on devices in other zones.
function formatForecastDate(value, formatter) {
    if (typeof value !== "string") return "—";
    const date = new Date(value.includes("T") ? value + "Z" : value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) ? formatter.format(date) : "—";
}

function formatValue(value, unit) {
    return Number.isFinite(value) ? Math.round(value) + unit : "—";
}

function rainAmount(mm) {
    if (!Number.isFinite(mm) || mm < 0) return "—";
    return mm > 0 && mm < 0.1 ? "<0.1 mm" : mm.toFixed(1) + " mm";
}

function chanceText(percent) {
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
    if (percent > 0 && percent < 1) return "<1%";
    return Math.round(percent) + "%";
}

function hourlyRain(percent, mm) {
    return chanceText(percent) ?? (mm === 0 ? "Dry" : rainAmount(mm));
}

function precipitationReading(current, hourly) {
    const chance = current.openWeatherChance;
    const open = chance && Date.parse(chance.end + "+05:30") > Date.now();
    for (const [period, percent] of [
        [1, current.hourChance], [3, open ? chance.percent : null],
        [6, current.sixHourChance], [12, current.twelveHourChance]
    ]) {
        const value = chanceText(percent);
        if (value) return [period + "h chance", value, period === 3
            ? "OpenWeather · period ending " + chance.end.slice(11) + " IST" : "MET Norway"];
    }
    // A depth is not a probability. Show the next wet forecast hour when it is dry now.
    if (current.precipitation === 0 && hourly) {
        const start = hourly.time.indexOf(current.time);
        if (start >= 0) {
            const next = hourly.precipitation?.slice(start + 1, start + 12).findIndex(mm => mm > 0);
            if (next >= 0) return ["Precip. at", hourly.time[start + 1 + next].slice(11) + " IST", "Next wet forecast hour"];
        }
    }
    return ["1h precip.", hourlyRain(null, current.precipitation), "MET Norway · Chance unavailable"];
}

function weatherIcon(icon) {
    return `<svg class="icon" aria-hidden="true"><use href="/assets/weather-icons.svg#${icon}"></use></svg>`;
}

function renderAQI(aqi, pollutants = {}) {
    if (requestedView === "air-quality") renderAirQualityDetail(aqi, pollutants);
    if (!Number.isFinite(aqi) || aqi < 0) {
        setText("aqi-number", "—");
        setText("aqi-label", "Local estimate unavailable");
        return;
    }
    const labels = ["Good", "Fair", "Moderate", "Poor", "Very poor"];
    setText("aqi-number", aqi + "/5");
    setText("aqi-label", "OpenWeather · " + labels[aqi - 1]);
}

function renderHourly(hourly, currentHour, current) {
    const container = document.getElementById("hourly-forecast");
    const nextHours = [];
    for (const [index, time] of (hourly.time ?? []).entries()) {
        if (time > currentHour) nextHours.push(index);
        if (nextHours.length === 11) break;
    }

    const entries = [
        ["Now", current.weather_code, current.temperature_2m, currentHour, hourly.precipitation?.[(hourly.time ?? []).indexOf(currentHour)]],
        ...nextHours.map(index => [
            formatForecastDate(hourly.time[index], forecastHour),
            hourly.weather_code?.[index],
            hourly.temperature_2m?.[index], hourly.time[index], hourly.precipitation?.[index]
        ])
    ];
    container.replaceChildren();
    const temperatures = entries.map(entry => entry[2]).filter(Number.isFinite);
    const bottom = Math.min(...temperatures);
    const span = Math.max(1, Math.max(...temperatures) - bottom);
    for (const [time, code, temperature, at, rain] of entries) {
        const [condition, icon] = weatherConditions.get(code) ?? ["Unavailable", "cloud"];
        const card = document.createElement("a");
        card.href = detailURL(activeLocation, "hour", at);
        card.className = "hour-card";
        const percent = hourly.hourChance?.[hourly.time.indexOf(at)];
        const rainLabel = chanceText(percent) ? "Precipitation chance" : "Hourly precipitation";
        const display = hourlyRain(percent, rain);
        card.setAttribute("aria-label", `${time}: ${condition}, ${formatValue(temperature, "°C")}, ${rainLabel} ${display}`);
        const height = Number.isFinite(temperature) ? 20 + 75 * (temperature - bottom) / span : 0;
        card.style.setProperty("--bar-height", height + "%");
        card.innerHTML = `
            <p class="hour-time">${time}</p>
            <div class="hour-icon">${weatherIcon(icon)}</div>
            <h3 class="hour-temp">${formatValue(temperature, "°C")}</h3>
            <div class="hour-plot" aria-hidden="true"><span></span></div>
            <span class="hour-rain" title="${rainLabel}"></span>`;
        card.querySelector(".hour-rain").textContent = display;
        container.append(card);
    }
}

function renderWeekly(daily, today) {
    const container = document.getElementById("weekly-forecast");
    container.replaceChildren();
    const dates = (daily.time ?? []).slice(0, 7);
    if (dates.length === 0) container.textContent = "Seven-day forecast unavailable.";
    const lows = (daily.temperature_2m_min ?? []).slice(0, 7).filter(Number.isFinite);
    const highs = (daily.temperature_2m_max ?? []).slice(0, 7).filter(Number.isFinite);
    const bottom = Math.min(...lows);
    const spread = Math.max(1, Math.max(...highs) - bottom);
    dates.forEach((date, index) => {
        const card = document.createElement("a");
        card.href = detailURL(activeLocation, "day", date);
        card.className = "week-card";
        const [condition, icon] = weatherConditions.get(daily.weather_code?.[index])
            ?? ["Unavailable", "cloud"];
        const day = date === today ? "Today" : formatForecastDate(date, forecastWeekday);
        const low = daily.temperature_2m_min?.[index];
        const high = daily.temperature_2m_max?.[index];
        if (Number.isFinite(low) && Number.isFinite(high)) {
            card.style.setProperty("--range-start", (100 * (low - bottom) / spread) + "%");
            card.style.setProperty("--range-width", (100 * Math.max(0, high - low) / spread) + "%");
        }
        card.setAttribute("aria-label", `${day}, ${formatForecastDate(date, forecastDay)}: ${condition}, ${formatValue(low, "°")} to ${formatValue(high, "°")}`);
        card.innerHTML = `
            <span class="week-when"><strong>${day}</strong><span class="week-date">${formatForecastDate(date, forecastDay)}</span></span>
            <div class="week-icon" title="${condition}">${weatherIcon(icon)}</div>
            <div class="range-track" aria-hidden="true"><span></span></div>
            <p class="week-temp">${formatValue(low, "°")} / ${formatValue(high, "°")}</p>`;
        container.append(card);
    });
}

function renderWeather({ current, elevation, hourly = {}, daily = {} }) {
    if (!current || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(current.time)) {
        throw new Error("MET Norway returned no current forecast");
    }

    const today = current.time.slice(0, 10);
    const currentHour = current.time;
    const hourIndex = hourly.time?.indexOf(currentHour) ?? -1;
    const todayIndex = daily.time?.indexOf(today) ?? -1;
    const [condition, icon] = weatherConditions.get(current.weather_code) ?? ["Unavailable", "cloud"];

    setText("pressure", formatValue(current.pressure_msl, " hPa"));
    setText("elevation", formatValue(elevation, " m"));
    document.documentElement.dataset.weather = weatherTheme(current.weather_code, current.is_day);
    if (requestedView && requestedView !== "air-quality") {
        renderForecastDetail(requestedView, selectionTime, { current, hourly, daily, today, hourIndex, todayIndex });
    }
    setText("temperature", formatValue(current.temperature_2m, "°C"));
    setText("condition", condition);
    setText("feels-like", "Feels like " + formatValue(current.apparent_temperature, "°C"));
    setText("humidity", formatValue(current.relative_humidity_2m, "%"));
    setText("wind", formatValue(current.wind_speed_10m, " km/h"));
    const [label, value, source] = precipitationReading(current, hourly);
    const reading = document.getElementById("precipitation");
    reading.previousElementSibling.textContent = label;
    reading.textContent = value;
    reading.parentElement.title = source;
    setText("sunrise", formatForecastDate(daily.sunrise?.[todayIndex], forecastClock));
    setText("sunset", formatForecastDate(daily.sunset?.[todayIndex], forecastClock));
    document.getElementById("main-weather-icon").innerHTML = weatherIcon(icon);
    renderDashboardExtras({ current, daily, todayIndex, condition });
    if (!requestedView) {
        renderHourly(hourly, currentHour, current);
        renderWeekly(daily, today);
    }
}

async function refreshWeather(location, manual = false) {
    clearTimeout(forecastTimer);
    lastForecastAttempt = Math.floor(Date.now() / quarterHour) * quarterHour;
    weatherRequest?.abort();
    // Keep the controller so a new selection can cancel both data requests.
    const controller = new AbortController();
    weatherRequest = controller;
    const coordinates = { latitude: location.latitude, longitude: location.longitude };
    if (manual) coordinates.refresh = 1;
    const place = locationLabel(location);
    weatherStatus.textContent = `Loading weather for ${place}…`;
    refreshButton.disabled = true;
    refreshButton.textContent = "Refreshing…";

    const aqi = (!requestedView || requestedView === "air-quality") && getJSON("/.netlify/functions/weather", {
        ...coordinates, air:1
    }, controller.signal).then(data => {
        if (!controller.signal.aborted) renderAQI(data.current?.index, data.current);
    }).catch(() => {
        if (!controller.signal.aborted) renderAQI();
    });

    try {
        const forecast = await getJSON("/.netlify/functions/weather", coordinates, controller.signal);
        if (controller.signal.aborted) return;
        const {time, estimateTime} = forecast.current;
        renderWeather(forecast);
        refreshButton.textContent = "↻ Refresh";
        const label = estimateTime ? "Estimate" : "Forecast";
        setText("model-time", label + " " + formatForecastDate(estimateTime || time, forecastClock) +
            " · Checked " + indiaClock.format(new Date()) + " IST");
        weatherStatus.textContent = "";
    } catch {
        if (controller.signal.aborted) return;
        if (document.getElementById("condition").textContent === "Loading weather…") {
            setText("condition", "Forecast unavailable");
        }
        if (requestedView && requestedView !== "air-quality") {
            detailSummary.textContent = "Couldn’t update the forecast. Try refreshing.";
        }
        weatherStatus.textContent = `Couldn’t update the forecast for ${place}. Try refreshing.`;
        refreshButton.textContent = "↻ Refresh weather";
    } finally {
        if (!controller.signal.aborted) {
            refreshButton.disabled = false;
            forecastTimer = setTimeout(refreshWhenVisible,
                Math.max(1, lastForecastAttempt + quarterHour - Date.now()));
        }
    }
    await aqi;
}

function selectLocation(location) {
    activeLocation = location;
    try {
        sessionStorage.setItem("journalPlace", JSON.stringify({
            name: locationLabel(location), latitude: location.latitude, longitude: location.longitude
        }));
    } catch { /* Guides can still show the national outlook without storage. */ }
    setText("current-location", location.name);
    const area = [...new Set([location.district, location.region])]
        .filter(value => value && value !== location.name).join(", ") || "India";
    setText("current-region", location.postal ? area + " · Approximate postal location" : area);
    for (const link of document.querySelectorAll("[data-view]")) {
        link.href = detailURL(location, link.dataset.view);
        if (link.closest("nav") && link.dataset.view === (requestedView ?? "")) link.setAttribute("aria-current", "page");
    }
    for (const id of ["temperature", "humidity", "wind", "precipitation", "sunrise", "sunset"]) {
        setText(id, "—");
    }
    setText("condition", "Loading weather…");
    setText("feels-like", "Feels like —");
    setText("aqi-number", "—");
    setText("aqi-label", "OpenWeather index");
    for (const id of ["main-weather-icon", "hourly-forecast", "weekly-forecast"]) {
        document.getElementById(id).replaceChildren();
    }
    refreshWeather(location);
}

function plainSpelling(value) {
    return value.normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1");
}

function searchKey(value) {
    return plainSpelling(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function slug(value) {
    return encodeURIComponent(searchKey(value).replaceAll(" ", "-"));
}

const aliases = {
    "Delhi": ["NCT", "NCR"],
    "Jammu and Kashmir": ["JK", "J&K", "Jammu Kashmir"],
    "Uttar Pradesh": ["UP"],
    "Madhya Pradesh": ["MP"],
    "Himachal Pradesh": ["HP"],
    "Andhra Pradesh": ["AP"],
    "Andaman and Nicobar Islands": ["ANI", "Port Blair"],
    "Puducherry": ["Pondicherry"],
    "Karnataka": ["Bangalore"],
    "Maharashtra": ["Bombay"],
    "West Bengal": ["WB", "Calcutta"],
    "Tamil Nadu": ["TN", "Madras"]
};

const cities = new Map(destinations.map(place => [slug(place.name), place]));
const regions = new Map(indiaLocations.map(location => [slug(location.region), location]));

function displayRegion(value) {
    const key = searchKey(value);
    return indiaLocations.find(location =>
        [location.region, ...(aliases[location.region] ?? [])].some(name => searchKey(name) === key)
    )?.region ?? plainSpelling(value);
}

function forecastURL(location) {
    const city = cities.get(slug(location.name));
    if (city && city.latitude === location.latitude && city.longitude === location.longitude) {
        return "/weather/" + slug(city.name) + "/";
    }
    if (regions.get(slug(location.region)) === location) {
        return "/weather/" + slug(location.region) + "/";
    }
    const query = new URLSearchParams({
        name: location.name, region: location.region, district: location.district || "",
        lat: location.latitude.toFixed(5), lon: location.longitude.toFixed(5)
    });
    if (location.postal) query.set("source", "postal");
    return "/weather/" + (slug(location.name) || "place") + "/?" + query;
}

function detailURL(location, view, at) {
    const url = new URL(forecastURL(location), window.location.origin);
    if (view) url.pathname += view + "/";
    if (at) url.searchParams.set("at", at);
    return url.pathname + url.search;
}

function locationFromURL() {
    if (window.location.pathname === "/") return defaultLocation;
    const route = /^\/weather\/([^/]+)(?:\/[^/]+)?\/?$/.exec(window.location.pathname);
    if (!route) return null;

    const query = new URLSearchParams(window.location.search);
    if (!query.has("lat")) return cities.get(route[1]) ?? regions.get(route[1]) ?? null;

    const name = query.get("name")?.trim().slice(0, 100);
    const latitude = Number(query.get("lat"));
    const longitude = Number(query.get("lon"));
    if (query.get("source") === "postal" && !plausiblePostalPoint(displayRegion(query.get("region") || ""), latitude, longitude)) return null;
    if (!name || slug(name) !== route[1] || !query.get("lat") || !query.get("lon")
        || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
        || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;

    return {
        name, latitude, longitude,
        region: query.get("region")?.trim().slice(0, 100) ?? "",
        district: query.get("district")?.trim().slice(0, 100) ?? "",
        postal: query.get("source") === "postal"
    };
}

function labelForResult(title, detail, location) {
    const link = document.createElement("a");
    link.href = forecastURL(location);
    const name = document.createElement("strong");
    name.textContent = title;
    link.append(name);
    if (detail) {
        const subtitle = document.createElement("span");
        subtitle.textContent = detail;
        link.append(subtitle);
    }
    const item = document.createElement("li");
    item.append(link);
    return item;
}

function localMatches(query) {
    return [...indiaLocations, ...destinations.filter(d => !indiaLocations.some(p => p.name === d.name))].flatMap(location => {
        const { name, region } = location;
        const city = searchKey(name);
        const area = searchKey(region);
        const matches = [];
        if (!destinations.includes(location) && (area.startsWith(query) || (aliases[region] ?? []).some(alias => searchKey(alias) === query))) {
            matches.push({ title: region, detail: name === region ? "" : "Forecast for " + name, location,
                rank: area === query ? 0 : 2 });
        }
        if (city !== area && (city.startsWith(query) || city.split(" ").some(word => word.startsWith(query)))) {
            matches.push({ title: name, detail: region, location, rank: city === query ? 0 : 3 });
        }
        return matches;
    }).sort((a, b) => a.rank - b.rank).slice(0, 8);
}

function renderMatches(matches, message) {
    searchResults.replaceChildren(...matches.map(({ title, detail, location }) =>
        labelForResult(title, detail, location)));
    searchResults.hidden = matches.length === 0;
    searchStatus.textContent = message;
}

function stopSearch() {
    clearTimeout(searchTimer);
    searchRequest?.abort();
}

async function findPlaces(name, query, presets) {
    const controller = new AbortController();
    searchRequest = controller;
    const { matches: indexed, unavailable } = await searchIndexedLocalities(query);
    if (controller.signal.aborted) return;
    const matches = rankedPlaceMatches([...presets, ...indexed]);
    const message = matches.length > searchResultLimit
        ? "Add a district or state to narrow your search."
        : matches.length ? "" : !unavailable ? "No matching places in India." : "More places are temporarily unavailable.";
    if (!searchResults.contains(document.activeElement)) renderMatches(matches.slice(0, searchResultLimit), message);
}

function suggest() {
    stopSearch();
    const name = cityQuery.value.trim();
    const query = localityKey(name);
    if (query.length < 2) {
        renderMatches([], "");
        return;
    }
    const presets = localMatches(query);
    renderMatches(presets, presets.length ? "" : "Searching…");
    searchTimer = setTimeout(() => findPlaces(name, query, presets), 230);
}

let locationRequest;

async function openLocalForecast({ coords }, controller) {
    if (controller.signal.aborted) return;
    // Round before sending coordinates or putting them in a shareable URL.
    const latitude = Number(coords.latitude.toFixed(2));
    const longitude = Number(coords.longitude.toFixed(2));
    locationStatus.textContent = "Finding your local forecast…";
    try {
        const place = await getJSON("https://api.bigdatacloud.net/data/reverse-geocode-client", {
            latitude, longitude, localityLanguage: "en"
        }, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]));
        if (controller.signal.aborted) return;
        if (place.countryCode !== "IN") {
            locationStatus.textContent = "Local forecasts are available in India. You can still search for an Indian place.";
            return;
        }

        const region = displayRegion(place.principalSubdivision ?? "");
        const districtEntry = place.localityInfo?.administrative?.find(item =>
            /district/i.test(item.description ?? "") && /district/i.test(item.name ?? ""));
        const providerName = plainSpelling(place.locality || place.city || districtEntry?.name || region || "Your area");
        const city = plainSpelling(place.city || "");
        const districtName = plainSpelling(districtEntry?.name ?? "").replace(/ district$/i, "");
        const nearby = searchKey(providerName) === searchKey(city || districtName || region)
            ? await findNearbyNeighborhood(coords, region, city || districtName, controller.signal)
            : null;
        if (controller.signal.aborted) return;
        const name = nearby ? "Near " + nearby : providerName;
        const district = city && city !== name ? city : districtName;
        locationStatus.textContent = "Opening the forecast for " + name + "…";
        window.location.assign(forecastURL({ name, region, district, latitude, longitude }));
    } catch {
        if (!controller.signal.aborted) {
            locationStatus.textContent = "We couldn’t identify your location. Try again or search for your city.";
        }
    } finally {
        if (!controller.signal.aborted) locateButton.disabled = false;
    }
}

const locationDialog = document.getElementById("location-permission");
locateButton.addEventListener("click", () => {
    locationDialog.returnValue = "";
    locationDialog.showModal();
});
locationDialog.addEventListener("close", () => {
    if (locationDialog.returnValue !== "allow") {
        if (locationDialog.returnValue === "cancel") cityQuery.focus();
        return;
    }
    if (!navigator.geolocation || !window.isSecureContext) {
        locationStatus.textContent = "Location access is unavailable here. Search for your city instead.";
        return;
    }

    const controller = new AbortController();
    locationRequest = controller;
    locateButton.disabled = true;
    locationStatus.textContent = "Waiting for location access…";
    navigator.geolocation.getCurrentPosition(
        position => openLocalForecast(position, controller),
        error => {
            if (controller.signal.aborted) return;
            locationStatus.textContent = error.code === 1
                ? "Location access was denied. You can search for your city instead."
                : "We couldn’t get your location. Try again or search for your city.";
            locateButton.disabled = false;
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
});

for (const location of indiaLocations) {
    regionLinks.append(labelForResult(location.region, location.name === location.region ? "" : location.name, location));
}

cityQuery.addEventListener("input", () => {
    locationRequest?.abort();
    locateButton.disabled = false;
    locationStatus.textContent = "";
    suggest();
});
cityQuery.addEventListener("focus", () => {
    if (cityQuery.value && searchResults.hidden) suggest();
});
citySearch.addEventListener("submit", event => {
    event.preventDefault();
    const first = searchResults.querySelector("a");
    if (first) window.location.assign(first.href);
    else {
        cityQuery.focus();
        suggest();
    }
});
citySearch.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        cityQuery.focus();
        stopSearch();
        renderMatches([], "");
    }
    if (event.key === "ArrowDown" && event.target === cityQuery && !searchResults.hidden) {
        event.preventDefault();
        searchResults.querySelector("a")?.focus();
    }
});
citySearch.addEventListener("focusout", event => {
    if (event.relatedTarget && !citySearch.contains(event.relatedTarget)) {
        stopSearch();
        renderMatches([], "");
    }
});

document.addEventListener("click", event => {
    if (!citySearch.contains(event.target)) {
        stopSearch();
        renderMatches([], "");
    }
});

updateTime();
setInterval(updateTime, 1000);
refreshButton.addEventListener("click", () => refreshWeather(activeLocation, true));
function refreshWhenVisible() {
    if (!document.hidden && !refreshButton.disabled && Date.now() - lastForecastAttempt >= 15 * 60 * 1000) {
        refreshWeather(activeLocation);
    }
}

function startForecast() {
    const requestedLocation = locationFromURL();
    if (requestedLocation) {
        if (window.location.pathname !== "/") {
            document.title = locationLabel(requestedLocation) + " Weather | WeatherNest";
            if (window.location.search || requestedView) {
                document.querySelector("#city-notes")?.remove();
                const robots = document.createElement("meta");
                robots.name = "robots";
                robots.content = "noindex,follow";
                document.head.append(robots);
            }
            document.querySelector('link[rel="canonical"]').href =
                new URL(detailURL(requestedLocation, requestedView, selectionTime), "https://weathernest.live").href;
        }
        if (requestedView && !openDetailPage(requestedView)) {
            document.querySelector(".back-forecast").href = forecastURL(requestedLocation);
            return;
        }
        selectLocation(requestedLocation);
        window.addEventListener("pageshow", refreshWhenVisible);
        document.addEventListener("visibilitychange", refreshWhenVisible);
    } else {
        setText("current-location", "Forecast location unavailable");
        setText("current-region", "Search for a place or browse by region.");
        document.querySelector(".dashboard").hidden = true;
        refreshButton.hidden = true;
    }
}
