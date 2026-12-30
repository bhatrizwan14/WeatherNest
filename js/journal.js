// One national snapshot per tab per two-hour window. Local queries stay separate.
(() => {
    const panel = document.querySelector(".weather-update");
    const guide = location.pathname.startsWith("/guides/");
    if (!panel || (!guide && typeof requestedView !== "undefined" && requestedView)) return;
    const interval = 2 * 60 * 60 * 1000;
    const endpoint = "https://api.open-meteo.com/v1/forecast?";
    const read = key => {
        try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
    };
    const element = (tag, text) => {
        const node = document.createElement(tag);
        node.textContent = text;
        return node;
    };
    const degrees = value => Math.round(value) + "°C";
    const stamp = time => time.replace("T", " ") + " IST";

    // Give each field guide a reading relevant to its subject.
    function topicReading(row) {
        const current = row.current;
        const hourly = row.hourly;
        const daily = row.daily;
        const value = (number, unit) => Number.isFinite(number) ? number + unit : null;
        const topic = location.pathname.split("/")[2];
        switch (topic) {
            case "sunrise-sunset":
                return daily?.sunrise?.[0] && daily?.sunset?.[0]
                    ? "Sunrise " + daily.sunrise[0].slice(11) + " · Sunset " + daily.sunset[0].slice(11) + " IST" : null;
            case "coastal-cyclone":
            case "thunderstorm-plans":
            case "wind-gusts":
                return value(current.wind_gusts_10m, " km/h gusts");
            case "humidity-comfort":
            case "heat-index":
                return value(current.relative_humidity_2m, "% relative humidity");
            case "pre-monsoon-heat":
            case "feels-like":
                return value(current.apparent_temperature, "°C feels-like temperature");
            case "morning-after-snow":
            case "kashmir-snow":
                return value(daily?.snowfall_sum?.[0], " cm of snow forecast today");
            case "rain-probability":
            case "monsoon-travel":
            case "rain-forecast-windows": {
                const chances = hourly?.precipitation_probability?.filter(Number.isFinite) || [];
                return chances.length ? value(Math.max(...chances), "% peak hourly precipitation chance over the next few hours") : null;
            }
            case "uv-index":
                return value(hourly?.uv_index?.[0], " UV index");
            case "winter-fog-travel":
                return value(hourly?.visibility?.[0], " m visibility");
            case "mountain-altitude":
                return value(row.elevation, " m forecast elevation");
            default:
                return null;
        }
    }

    async function forecast(places, model = "best_match") {
        const query = new URLSearchParams({
            latitude: places.map(p => p.latitude).join(","),
            longitude: places.map(p => p.longitude).join(","),
            current: "temperature_2m,precipitation",
            ...(places.length === 1 ? {
                current: "temperature_2m,precipitation,wind_gusts_10m,relative_humidity_2m,apparent_temperature",
                hourly: "temperature_2m,precipitation_probability,visibility,uv_index", forecast_hours: 4,
                daily: "sunrise,sunset,snowfall_sum", forecast_days: 1
            } : {}),
            timezone: "Asia/Kolkata", models: model
        });
        const response = await fetch(endpoint + query, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw Error("Forecast unavailable");
        const rows = [await response.json()].flat();
        return places.map((place, i) => {
            const current = rows[i]?.current;
            if (!current?.time || !Number.isFinite(current.temperature_2m)) return null;
            return { ...place, detail: places.length === 1 ? topicReading(rows[i]) : null, time: current.time, temp: current.temperature_2m,
                later: rows[i].hourly?.temperature_2m?.[3], laterTime: rows[i].hourly?.time?.[3],
                wet: current.precipitation > 0 };
        }).filter(Boolean);
    }

    async function national() {
        const cached = read("indiaJournalV1");
        if (cached?.rows?.length && Date.now() - cached.at < interval) return cached;
        const rows = await forecast(indiaLocations);
        if (!rows.length) throw Error("No readings");
        const snapshot = { rows, at: Date.now() };
        try { sessionStorage.setItem("indiaJournalV1", JSON.stringify(snapshot)); } catch {}
        return snapshot;
    }

    async function local() {
        const centre = indiaLocations.find(p => p.name === "Srinagar");
        const place = read("journalPlace") || centre;
        const km = Math.hypot((place.latitude - centre.latitude) * 111, (place.longitude - centre.longitude) * 92);
        const topic = location.pathname.split("/")[2];
        const compare = topic === "why-temperatures-differ";
        const needDefault = km > 10 || compare || ["uv-index", "winter-fog-travel"].includes(topic);
        const [standard, alternate] = await Promise.all([
            needDefault ? forecast([place]).catch(() => []) : [],
            km <= 10 || compare ? forecast([place], "ecmwf_ifs025").catch(() => []) : []
        ]);
        const point = (km <= 10 ? alternate[0] : standard[0]) ||
            standard[0] || (!needDefault && (await forecast([place]))[0]);
        if (!point) return null;
        if (standard[0]?.detail) point.detail = standard[0].detail;
        if (compare && standard[0] && alternate[0] && standard[0].time === alternate[0].time) {
            point.detail = "Best Match " + standard[0].temp + "°C · ECMWF IFS 0.25° " + alternate[0].temp + "°C";
        }
        if (topic === "reading-aqi") {
            const query = new URLSearchParams({
                latitude: place.latitude, longitude: place.longitude, current: "us_aqi"
            });
            try {
                const response = await fetch("https://air-quality-api.open-meteo.com/v1/air-quality?" + query,
                    { signal: AbortSignal.timeout(8000) });
                const aqi = response.ok ? (await response.json()).current?.us_aqi : null;
                if (Number.isFinite(aqi)) point.detail = "US AQI · " + aqi;
            } catch { /* Keep the local weather when air quality is unavailable. */ }
        }
        return point;
    }

    let next = 0;
    async function update() {
        if (document.hidden || Date.now() < next) return;
        next = Infinity;
        const [india, nearby] = await Promise.allSettled([national(), guide ? local() : null]);
        const fragment = document.createDocumentFragment();
        const point = nearby.value;
        if (guide) {
            fragment.append(element("strong", point ? point.name + " · " + degrees(point.temp) : "Local weather unavailable"));
            if (point?.detail) fragment.append(element("p", point.detail));
            if (Number.isFinite(point?.later) && point.laterTime) {
                const trend = point.later - point.temp;
                const change = Math.abs(trend) < 1 ? "stay near" : trend > 0 ? "rise to" : "fall to";
                const outlook = "Temperatures should " + change + " " + degrees(point.later) +
                    " by " + point.laterTime.slice(11) + " IST.";
                fragment.append(element("p", outlook + (point.wet ? " The model also shows precipitation now." : "")));
            }
            if (point) fragment.append(element("small", "Model estimate · " + stamp(point.time)));
            const link = element("a", "Choose a forecast location");
            link.href = "/";
            fragment.append(link);
        }
        if (india.value) {
            const { rows, at } = india.value;
            const sorted = [...rows].sort((a, b) => a.temp - b.temp);
            const cold = sorted[0], hot = sorted.at(-1);
            const wet = rows.filter(p => p.wet);
            fragment.append(element("p", "Around India · Among " + rows.length + " locations, temperatures range from " +
                degrees(cold.temp) + " in " + cold.name + " to " + degrees(hot.temp) + " in " + hot.name + ". " +
                (wet.length ? "The model shows precipitation in " + wet.slice(0, 3).map(p => p.name).join(", ") +
                    (wet.length > 3 ? " and " + (wet.length - 3) + " more." : ".") : "The model shows no precipitation at these points.")));
            const details = element("details", "");
            details.open = !!panel.querySelector("details[open]");
            const list = element("ul", "");
            for (const p of rows) list.append(element("li", p.region + " · " + p.name + " · " + degrees(p.temp) + (p.wet ? " · precipitation" : "")));
            details.append(element("summary", "States and union territories (" + rows.length + "/" + indiaLocations.length + ")"), list);
            fragment.append(details, element("small", "Open-Meteo Best Match · " + stamp(rows[0].time) + " · One point per region, not a regional average. Updates every two hours."));
            next = at + interval;
        } else {
            fragment.append(element("p", "India weather is unavailable. Retrying in five minutes."));
        }
        if (!india.value || (guide && !point)) next = Date.now() + 300000;
        panel.replaceChildren(fragment);
        panel.hidden = false;
    }
    update();
    setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", event => {
        if (event.persisted) { next = 0; update(); }
    });
})();
