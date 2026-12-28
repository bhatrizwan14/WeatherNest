const forecastViews = {
    current: "Current conditions",
    hourly: "Hourly forecast",
    weekly: "7-day forecast",
    hour: "Hourly forecast details",
    day: "Daily forecast details",
    "air-quality": "Air quality",
    humidity: "Humidity",
    wind: "Wind and gusts",
    precipitation: "Precipitation",
    daylight: "Daylight and UV index",
    brief: "Local forecast brief"
};

const detailPanel = document.getElementById("forecast-detail");
const detailSummary = document.getElementById("detail-summary");
const detailContent = document.getElementById("detail-content");

function weatherTheme(code, isDay) {
    if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
    if (code >= 51) return "rain";
    if (code >= 3) return "cloud";
    return isDay === 0 ? "night" : "clear";
}

function openDetailPage(view) {
    document.querySelector(".dashboard").hidden = true;
    detailPanel.hidden = false;
    if (!Object.hasOwn(forecastViews, view)) {
        setText("detail-title", "Forecast page unavailable");
        detailSummary.textContent = "Choose a forecast from the navigation.";
        refreshButton.hidden = true;
        return false;
    }
    setText("detail-title", forecastViews[view]);
    detailSummary.textContent = "Loading forecast details…";
    return true;
}

function showReadings(summary, readings) {
    detailSummary.textContent = summary;
    const list = document.createElement("dl");
    list.className = "reading-list";
    for (const [label, value] of readings) {
        const group = document.createElement("div");
        const title = document.createElement("dt");
        title.textContent = label;
        const output = document.createElement("dd");
        output.textContent = value;
        group.append(title, output);
        list.append(group);
    }
    detailContent.replaceChildren(list);
}

function showForecastList(summary, rows) {
    detailSummary.textContent = summary;
    const list = document.createElement("ul");
    list.className = "detail-forecast-list";
    for (const { label, text, view, at } of rows) {
        const row = document.createElement("li");
        const link = document.createElement("a");
        link.href = detailURL(activeLocation, view, at);
        const title = document.createElement("strong");
        title.textContent = label;
        const values = document.createElement("span");
        values.textContent = text;
        link.append(title, values);
        row.append(link);
        list.append(row);
    }
    detailContent.replaceChildren(list);
}

function conditionAt(code) {
    return weatherConditions.get(code)?.[0] ?? "Unavailable";
}

function renderAirQualityDetail(aqi, current) {
    const summary = "Open-Meteo’s modeled US AQI and pollutant estimates. India’s CPCB AQI uses a different scale.";
    showReadings(summary, [
        ["US AQI", formatValue(aqi, "")],
        ["PM₂.₅", formatValue(current.pm2_5, " µg/m³")],
        ["PM₁₀", formatValue(current.pm10, " µg/m³")],
        ["Nitrogen dioxide", formatValue(current.nitrogen_dioxide, " µg/m³")],
        ["Ozone", formatValue(current.ozone, " µg/m³")]
    ]);
    const guide = document.createElement("a");
    guide.href = "/guides/reading-aqi/";
    guide.textContent = "How to read AQI";
    detailContent.append(guide);
}

function renderForecastDetail(view, at, { current, hourly, daily, today, hourIndex, todayIndex }) {
    const hours = hourly.time ?? [];
    const days = daily.time ?? [];
    if (view === "hourly") {
        const first = hours.findIndex(hour => hour >= current.time.slice(0, 13) + ":00");
        const rows = first < 0 ? [] : hours.slice(first, first + 24);
        showForecastList(rows.length ? "Next 24 forecast hours, in local time." : "Hourly forecast unavailable.", rows.map((hour, i) => ({
            label: formatForecastDate(hour, forecastDay) + ", " + formatForecastDate(hour, forecastClock),
            text: formatValue(hourly.temperature_2m?.[first + i], "°C") + " · " + conditionAt(hourly.weather_code?.[first + i]),
            view: "hour", at: hour
        })));
        return;
    }
    if (view === "weekly") {
        showForecastList(days.length ? "Choose a day to see its full forecast." : "Daily forecast unavailable.", days.slice(0, 7).map((day, i) => ({
            label: formatForecastDate(day, forecastWeekday) + ", " + formatForecastDate(day, forecastDay),
            text: formatValue(daily.temperature_2m_max?.[i], "°") + " / " + formatValue(daily.temperature_2m_min?.[i], "°") + " · " + conditionAt(daily.weather_code?.[i]),
            view: "day", at: day
        })));
        return;
    }

    const targetHour = view === "hour" && at ? hours.indexOf(at) : hourIndex;
    const targetDay = view === "day" && at ? days.indexOf(at) : todayIndex;
    if ((view === "hour" && targetHour === -1) || (view === "day" && targetDay === -1)) {
        detailSummary.textContent = "That time is outside the available forecast.";
        detailContent.replaceChildren();
        return;
    }
    const date = days[targetDay] ?? today;
    const time = hours[targetHour];
    const dayLabel = formatForecastDate(date, forecastDay);
    const daylight = [
        ["Sunrise", formatForecastDate(daily.sunrise?.[targetDay], forecastClock)],
        ["Sunset", formatForecastDate(daily.sunset?.[targetDay], forecastClock)],
        ["Daily maximum UV index", formatValue(daily.uv_index_max?.[targetDay], "")]
    ];
    switch (view) {
        case "brief":
            renderBriefDetail(current, daily, todayIndex);
            break;
        case "hour":
            showReadings(formatForecastDate(time, forecastDay) + ", " + formatForecastDate(time, forecastClock) + " IST", [
                ["Conditions", conditionAt(hourly.weather_code?.[targetHour])],
                ["Temperature", formatValue(hourly.temperature_2m?.[targetHour], "°C")],
                ["Precipitation chance", formatValue(hourly.precipitation_probability?.[targetHour], "%")],
                ["Humidity", formatValue(hourly.relative_humidity_2m?.[targetHour], "%")],
                ["Wind speed", formatValue(hourly.wind_speed_10m?.[targetHour], " km/h")],
                ["UV index", formatValue(hourly.uv_index?.[targetHour], "")]
            ]);
            break;
        case "day":
            showReadings(dayLabel, [
                ["Conditions", conditionAt(daily.weather_code?.[targetDay])],
                ["High", formatValue(daily.temperature_2m_max?.[targetDay], "°C")],
                ["Low", formatValue(daily.temperature_2m_min?.[targetDay], "°C")],
                ["Peak hourly precipitation chance", formatValue(daily.precipitation_probability_max?.[targetDay], "%")],
                ["Total precipitation", formatValue(daily.precipitation_sum?.[targetDay], " mm")],
                ["Forecast snowfall", formatValue(daily.snowfall_sum?.[targetDay], " cm")],
                ["Maximum wind speed", formatValue(daily.wind_speed_10m_max?.[targetDay], " km/h")],
                ...daylight
            ]);
            break;
        case "humidity":
            showReadings("Relative humidity describes how close the air is to saturation at its current temperature.", [
                ["Relative humidity", formatValue(current.relative_humidity_2m, "%")],
                ["Air temperature", formatValue(current.temperature_2m, "°C")],
                ["Feels like", formatValue(current.apparent_temperature, "°C")]
            ]);
            break;
        case "wind":
            showReadings("Wind speed and gusts are modeled at 10 metres above ground.", [
                ["Current wind speed", formatValue(current.wind_speed_10m, " km/h")],
                ["Current gusts", formatValue(current.wind_gusts_10m, " km/h")],
                ["Today’s maximum wind speed", formatValue(daily.wind_speed_10m_max?.[targetDay], " km/h")]
            ]);
            break;
        case "precipitation":
            showReadings("Chance is a probability. Precipitation and snowfall totals describe expected amounts.", [
                ["Current-hour chance", formatValue(hourly.precipitation_probability?.[hourIndex], "%")],
                ["Today’s peak hourly chance", formatValue(daily.precipitation_probability_max?.[targetDay], "%")],
                ["Today’s precipitation", formatValue(daily.precipitation_sum?.[targetDay], " mm")],
                ["Today’s snowfall", formatValue(daily.snowfall_sum?.[targetDay], " cm")]
            ]);
            break;
        case "daylight":
            showReadings(dayLabel + " · Times are in IST.", daylight);
            break;
        default: {
            const visibility = hourly.visibility?.[hourIndex];
            showReadings("Modeled conditions at " + formatForecastDate(current.time, forecastClock) + " IST.", [
                ["Conditions", conditionAt(current.weather_code)],
                ["Temperature", formatValue(current.temperature_2m, "°C")],
                ["Feels like", formatValue(current.apparent_temperature, "°C")],
                ["Surface pressure", formatValue(current.surface_pressure, " hPa")],
                ["Visibility", Number.isFinite(visibility) ? (visibility / 1000).toFixed(1) + " km" : "—"]
            ]);
        }
    }
}
