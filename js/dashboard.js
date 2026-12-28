const stories = {
    snow: [
        ["snow", "Winter roads", "Plan a morning after snowfall", "/guides/morning-after-snow/"],
        ["cloud", "Forecast basics", "Why two forecasts disagree", "/guides/why-temperatures-differ/"],
        ["snow", "Winter", "Reading a Kashmir snowfall forecast", "/guides/kashmir-snow/"]
    ],
    rain: [
        ["rain", "Monsoon", "Read the rain window before making plans", "/guides/rain-forecast-windows/"],
        ["rain", "Travel", "Planning travel during the monsoon", "/guides/monsoon-travel/"],
        ["cloud", "Forecast basics", "What a chance of rain means", "/guides/rain-probability/"]
    ],
    clear: [
        ["clear", "Sun protection", "What the UV index tells you", "/guides/uv-index/"],
        ["clear", "Forecast basics", "Using sunrise and sunset times", "/guides/sunrise-sunset/"],
        ["cloud", "Forecast basics", "Why two forecasts disagree", "/guides/why-temperatures-differ/"]
    ],
    cloud: [
        ["cloud", "Winter travel", "How fog affects roads and flights", "/guides/winter-fog-travel/"],
        ["snow", "Winter roads", "Plan a morning after snowfall", "/guides/morning-after-snow/"],
        ["cloud", "Forecast basics", "Why two forecasts disagree", "/guides/why-temperatures-differ/"]
    ]
};

async function findNearbyNeighborhood(coords, region, city, signal) {
    const { latitude, longitude, accuracy = 0 } = coords;
    if (!region || !Number.isFinite(latitude) || !Number.isFinite(longitude) || accuracy > 850) return null;

    const datasets = ["/assets/places/neighborhoods-in.json"];
    if (searchKey(city) === "srinagar") datasets.push("/assets/places/srinagar-neighborhoods.json");

    const completed = await Promise.allSettled(datasets.map(async path => {
        const response = await fetch(path, { signal });
        if (!response.ok) throw new Error("Neighbourhood index unavailable");
        return response.json();
    }));
    if (signal.aborted) return null;

    const candidates = completed.flatMap(result => result.status === "fulfilled" ? result.value : []);
    const regionKey = searchKey(region);
    const cityKey = searchKey(city);
    let nearest = null;
    let shortestKm = 0.85;
    const stateMatches = new Map();
    for (const [name, lat, lon, state, preferredCity] of candidates) {
        if (!stateMatches.has(state)) stateMatches.set(state, searchKey(displayRegion(state)) === regionKey);
        if (!stateMatches.get(state) || searchKey(name) === cityKey) continue;
        if (preferredCity && searchKey(preferredCity) !== cityKey) continue;
        const north = (lat - latitude) * 111.2;
        const east = (lon - longitude) * 111.2 * Math.cos(latitude * Math.PI / 180);
        const km = Math.hypot(north, east);
        if (km < shortestKm) {
            shortestKm = km;
            nearest = name;
        }
    }
    return nearest;
}

function buildForecastBrief(current, daily, index, condition) {
    const high = daily.temperature_2m_max?.[index];
    const low = daily.temperature_2m_min?.[index];
    const snow = daily.snowfall_sum?.[index];
    const rain = daily.precipitation_probability_max?.[index];
    const wind = daily.wind_speed_10m_max?.[index];
    const range = Number.isFinite(high) && Number.isFinite(low)
        ? `The day’s forecast ranges from ${formatValue(low, "°C")} to ${formatValue(high, "°C")}.` : "";
    let lead = "The outlook for " + activeLocation.name;
    let signal = Number.isFinite(wind) ? `Peak sustained wind is forecast at ${formatValue(wind, " km/h")}.` : "";
    if (Number.isFinite(snow) && snow >= 0.1) {
        lead = "Snow in the forecast for " + activeLocation.name;
        signal = `The model projects ${snow.toFixed(1)} cm of fresh snow today.`;
    } else if (Number.isFinite(rain) && rain >= 40) {
        lead = "Precipitation chances are up in " + activeLocation.name;
        signal = `The highest hourly precipitation chance today is ${formatValue(rain, "%")}.`;
    }
    return {
        lead,
        summary: [`The latest model estimate is ${formatValue(current.temperature_2m, "°C")}, with ${condition.toLowerCase()} conditions.`, range, signal].filter(Boolean).join(" "),
        time: "Forecast snapshot · " + formatForecastDate(current.time, forecastClock) + " IST"
    };
}

function renderStories(theme, time) {
    const list = document.getElementById("featured-stories");
    const selection = stories[theme] ?? stories.cloud;
    const hour = Number(time.slice(11, 13));
    const rotation = Math.floor(hour / 6) % selection.length;
    const currentSet = selection.map((_, i) => selection[(rotation + i) % selection.length]);
    const key = theme + ":" + rotation;
    if (list.dataset.selection === key) return;
    list.dataset.selection = key;
    list.replaceChildren(...currentSet.map(([scene, category, title, href]) => {
        const link = document.createElement("a");
        link.className = "story-card";
        link.href = href;
        const thumbnail = document.createElement("img");
        thumbnail.src = `/assets/weather/${scene}-thumb.webp`;
        thumbnail.alt = "";
        thumbnail.loading = "lazy";
        thumbnail.width = 320;
        thumbnail.height = 180;
        const copy = document.createElement("div");
        const label = document.createElement("span");
        label.textContent = category;
        const name = document.createElement("strong");
        name.textContent = title;
        copy.append(label, name);
        link.append(thumbnail, copy);
        return link;
    }));
}

function renderDashboardExtras({ current, daily, todayIndex, condition }) {
    setText("today-range", formatValue(daily.temperature_2m_max?.[todayIndex], "°") + " / " +
        formatValue(daily.temperature_2m_min?.[todayIndex], "°"));
    if (requestedView) return;

    const brief = buildForecastBrief(current, daily, todayIndex, condition);
    setText("brief-heading", brief.lead);
    setText("brief-text", brief.summary);
    setText("brief-time", brief.time);
    const start = Date.parse(daily.sunrise?.[todayIndex] + "Z");
    const end = Date.parse(daily.sunset?.[todayIndex] + "Z");
    const now = Date.parse(current.time + "Z");
    const sun = document.getElementById("sun-marker");
    sun.hidden = !(now >= start && now <= end && end > start);
    if (!sun.hidden) {
        const progress = (now - start) / (end - start);
        sun.style.setProperty("--marker", (progress * 100) + "%");
        sun.style.setProperty("--sun-height", (31 - 31 * Math.sin(Math.PI * progress)) + "px");
    }
    renderStories(document.documentElement.dataset.weather, current.time);
}

function renderBriefDetail(current, daily, index) {
    const brief = buildForecastBrief(current, daily, index, conditionAt(current.weather_code));
    detailSummary.textContent = brief.time;
    const heading = document.createElement("h3");
    heading.textContent = brief.lead;
    const body = document.createElement("p");
    body.textContent = brief.summary;
    const source = document.createElement("p");
    source.className = "muted";
    source.textContent = "This brief updates automatically from the local Open-Meteo forecast.";
    detailContent.replaceChildren(heading, body, source);
}

renderStories("cloud", "0000-00-00T00:00");
startForecast();
