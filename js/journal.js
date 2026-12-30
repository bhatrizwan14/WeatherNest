// One national snapshot per tab per two-hour window. Local queries stay separate.
(() => {
    const panel = document.querySelector(".weather-update");
    const guide = location.pathname.startsWith("/guides/");
    if (!panel || (!guide && typeof requestedView !== "undefined" && requestedView)) return;
    const interval = 2 * 60 * 60 * 1000;
    const endpoint = "/.netlify/functions/weather?";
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
                return value(Math.round(current.wind_speed_10m), " km/h sustained wind");
            case "humidity-comfort":
            case "heat-index":
                return value(current.relative_humidity_2m, "% relative humidity");
            case "pre-monsoon-heat":
            case "feels-like":
                return Number.isFinite(current.apparent_temperature) ? value(Math.round(current.apparent_temperature), "°C feels-like temperature") : null;
            case "morning-after-snow":
            case "kashmir-snow":
                return value(current.temperature_2m, "°C at the forecast point. Check the snow line separately.");
            case "rain-probability":
            case "monsoon-travel":
            case "rain-forecast-windows": {
                const amounts = hourly.precipitation.slice(hourly.time.indexOf(current.time), hourly.time.indexOf(current.time) + 4).filter(Number.isFinite);
                return amounts.length ? value(Math.max(...amounts), " mm peak hourly precipitation in the next few hours") : null;
            }
            case "uv-index":
                return value(current.uv_index, " clear-sky UV index");
            case "winter-fog-travel":
                return value(current.relative_humidity_2m, "% humidity. Check road visibility separately.");
            case "mountain-altitude":
            case "why-temperatures-differ":
                return value(row.elevation, " m forecast elevation");
            default:
                return null;
        }
    }

    async function load(query) {
        const response = await fetch(endpoint + new URLSearchParams(query), {signal:AbortSignal.timeout(15000)});
        if (!response.ok) throw Error("Weather unavailable");
        return response.json();
    }

    async function national() {
        const cached = read("indiaJournalMET1");
        if (cached?.rows?.length && Date.now() - cached.at < interval) return cached;
        const rows = [];
        for (let group = 0; group < 6; group++) {
            const batch = await load({group}).catch(() => []);
            rows.push(...batch.map(p => ({...indiaLocations[p.i], ...p})));
        }
        if (!rows.length) throw Error("No readings");
        const snapshot = { rows, at: Date.now() };
        try { sessionStorage.setItem("indiaJournalMET1", JSON.stringify(snapshot)); } catch {}
        return snapshot;
    }

    async function local() {
        const centre = indiaLocations.find(p => p.name === "Srinagar");
        const place = read("journalPlace") || centre;
        const { latitude, longitude } = place;
        const row = await load({latitude, longitude});
        const {current, hourly} = row;
        const index = hourly.time.indexOf(current.time);
        const point = {...place, temp:current.temperature_2m, time:current.estimateTime || current.time,
            wet:current.precipitation > 0, later:hourly.temperature_2m[index+3],
            laterTime:hourly.time[index+3], detail:topicReading(row)};
        const topic = location.pathname.split("/")[2];
        if (topic === "reading-aqi") {
            try {
                const air = await load({latitude, longitude, air:1});
                point.detail = "OpenWeather air index · " + air.current.index + "/5";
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
            fragment.append(details, element("small", "MET Norway · " + stamp(rows[0].time) + " · One point per region, not a regional average. Updates every two hours."));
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
