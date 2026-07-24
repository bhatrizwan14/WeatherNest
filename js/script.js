function updateTime() {
    const now = new Date();

    document.getElementById("live-time").textContent =
    "🕒 " +
        now.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
        });
}

updateTime();
setInterval(updateTime, 1000);
lucide.createIcons();
const latitude = 34.0837;
const longitude = 74.7973;

const url =
`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=auto`;

const aqiUrl =
`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&current=us_aqi`;

function getHourlyIcon(code) {

    if (code === 0) return "sun";

    if (code >= 1 && code <= 3) return "cloud-sun";

    if (code >= 45 && code <= 48) return "cloud";

    if (code >= 51 && code <= 67) return "cloud-rain";

    if (code >= 71 && code <= 77) return "cloud-snow";

    if (code >= 80 && code <= 82) return "cloud-rain";

    if (code >= 95 && code <= 99) return "cloud-lightning";

    return "cloud";

}

function getAQIInfo(aqi) {

    if (aqi <= 50)
        return { color: "#22c55e", text: "Good" };

    if (aqi <= 100)
        return { color: "#eab308", text: "Moderate" };

    if (aqi <= 150)
        return { color: "#f97316", text: "Unhealthy for Sensitive Groups" };

    if (aqi <= 200)
        return { color: "#ef4444", text: "Unhealthy" };

    if (aqi <= 300)
        return { color: "#a855f7", text: "Very Unhealthy" };

    return { color: "#7f1d1d", text: "Hazardous" };

}

function getWeatherCondition(code) {

    if (code === 0)
        return "Clear";

    if (code >= 1 && code <= 3)
        return "Partly Cloudy";

    if (code >= 45 && code <= 48)
        return "Fog";

    if (code >= 51 && code <= 67)
        return "Rain";

    if (code >= 71 && code <= 77)
        return "Snow";

    if (code >= 80 && code <= 82)
        return "Showers";

    if (code >= 95)
        return "Thunderstorm";

    return "Cloudy";

}

async function getWeather() {

    try {

const response = await fetch(url + "&t=" + Date.now(), {
    cache: "no-store"
});

if (!response.ok) {
    throw new Error(`API Error: ${response.status}`);
}

const data = await response.json();

const aqiResponse = await fetch(aqiUrl);
const aqiData = await aqiResponse.json();

console.log(aqiData);

const aqi = aqiData.current.us_aqi;

const aqiInfo = getAQIInfo(aqi);

document.getElementById("aqi").innerHTML =
    `AQI ${aqi} • <span style="color:${aqiInfo.color}">${aqiInfo.text}</span>`;

const weatherTime = new Date(data.current.time);

document.getElementById("weather-updated").textContent =
    "⟳ Updated: " +
    weatherTime.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    });
    

        // Current Weather
        document.getElementById("temperature").textContent =
            Math.round(data.current.temperature_2m) + "°C";

        document.getElementById("feels-like").textContent =
            "Feels like " + Math.round(data.current.apparent_temperature) + "°C";

        document.getElementById("humidity").textContent =
            data.current.relative_humidity_2m + "%";

        document.getElementById("wind").textContent =
            Math.round(data.current.wind_speed_10m) + " km/h";

            const currentHour = data.current.time.slice(0, 13) + ":00";

const currentIndex = data.hourly.time.indexOf(currentHour);

document.getElementById("precipitation").textContent =
    data.hourly.precipitation_probability[currentIndex] + "%";



        // Sunrise
        const sunrise = new Date(data.daily.sunrise[0]);

        document.getElementById("sunrise").textContent =
            sunrise.toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: true
            });

        // Weather Condition
        const code = data.current.weather_code;

        const condition = getWeatherCondition(code);

        document.getElementById("condition").textContent = condition;
        document.getElementById("main-weather-icon").innerHTML =
    `<i data-lucide="${getHourlyIcon(code)}"></i>`;

lucide.createIcons();

        createHourlyForecast(data);
        createWeeklyForecast(data);

    }

   catch (error) {

    console.error(error);

    document.getElementById("weather-updated").textContent =
        "⚠ Update failed";


}

function createHourlyForecast(data) {



    const container = document.getElementById("hourly-forecast");

    container.innerHTML = "";

    const currentHour = data.current.time.slice(0, 13) + ":00";
    const startIndex = data.hourly.time.indexOf(currentHour);

    console.log("Hourly Weather Codes:");
console.log(data.hourly.weather_code.slice(startIndex, startIndex + 6));


    for (let i = 0; i < 6; i++) {

        const index = startIndex + i;

        const card = document.createElement("div");
        card.className = "hour-card";

        const time =
            i === 0
                ? "Now"
                : new Date(data.hourly.time[index]).toLocaleTimeString("en-IN", {
                      hour: "numeric",
                      hour12: true
                  });

       card.innerHTML = `
    <p class="hour-time">${time}</p>
    <div class="hour-icon">
    <i data-lucide="${getHourlyIcon(data.hourly.weather_code[index])}"></i>
</div>
    <h3 class="hour-temp">${Math.round(data.hourly.temperature_2m[index])}°C</h3>
`;

        container.appendChild(card);

    }

    }
  
    lucide.createIcons();

}

function createWeeklyForecast(data) {

    const container = document.getElementById("weekly-forecast");

    container.innerHTML = "";

    console.log("Weekly Weather Codes:");
    console.log(data.daily.weather_code);


    for (let i = 0; i < 7; i++) {

        const card = document.createElement("div");
        card.className = "week-card";

      const date = new Date(data.daily.time[i]);

const day =
    i === 0
        ? "Today"
        : date.toLocaleDateString("en-IN", {
              weekday: "short"
          });

const dayDate = date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short"
});

   card.innerHTML = `
    <p class="week-day">${day}</p>

    <p class="week-date">${dayDate}</p>

    <div class="week-icon">
        <i data-lucide="${getHourlyIcon(data.daily.weather_code[i])}"></i>
    </div>

    <p class="week-condition">
        ${getWeatherCondition(data.daily.weather_code[i])}
    </p>

    <p class="week-temp">
        ${Math.round(data.daily.temperature_2m_max[i])}° /
        ${Math.round(data.daily.temperature_2m_min[i])}°
    </p>
`;

        container.appendChild(card);

    }

    lucide.createIcons();

}

getWeather();

document.getElementById("weather-updated").addEventListener("click", async () => {

    const updateText = document.getElementById("weather-updated");

    updateText.textContent = "🔄 Updating...";

    await getWeather();

});
