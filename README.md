# 🌦️ WeatherNest

WeatherNest provides local forecasts, air quality, weather guides, and weather tools for India.

---

## 🌐 Live Website

**Visit WeatherNest here:**

https://weathernest.live

---

## 📖 About

WeatherNest uses Open-Meteo data to show current conditions, hourly forecasts, and a seven-day outlook. Browse forecasts by Indian state or union territory, search for a place, or use browser location to find a nearby forecast.

---

## ✨ Features

- Current conditions, hourly forecasts, and a seven-day outlook
- Air quality, UV index, sunrise, and sunset
- Locality, district, and city search, with approximate postal locations and browser geolocation
- A weather journal with seasonal guides and explainers
- Weather tools for everyday planning

---

## 🛠️ Built With

- HTML, CSS, and JavaScript
- Forecast and air-quality data from Open-Meteo
- Static hosting and forecast-route rewrites on Netlify

---

## 📂 Project Structure

```text
WeatherNest/
├── assets/        # Brand assets, icons, imagery, and place data
├── css/           # Shared styling and the forecast dashboard
├── guides/        # Weather journal
├── js/            # Location search, forecasts, and dashboard interactions
├── tools/         # Weather tools
├── index.html     # Forecast dashboard
└── netlify.toml   # Domain redirects and forecast routes
```

---

## 🚀 Run Locally

Clone the repository:

```bash
git clone https://github.com/bhatrizwan14/WeatherNest.git
```

Serve the repository root over HTTP to preview the homepage. To test direct links under `/weather/`, use Netlify Dev so the rewrite in `netlify.toml` is applied.

---

## 👨‍💻 Author

**Rizwan Gulzar Bhat**

GitHub:
https://github.com/bhatrizwan14


## 📄 License

This project is licensed under the MIT License.

## Forecast coverage audit

Run `python3 scripts/audit-weather.py > /tmp/weather.csv` from the repository root with Python 3.10+ and access to Open-Meteo. This makes a multi-location forecast request for each batch of 40 points, with a five-second pause between batches. Check provider quotas before repeating it.

The script checks the local place indexes, skips postal points outside loose regional bounds and compares Open-Meteo Best Match and ECMWF IFS 0.25° at one indexed point per region/district label plus each regional preset. Named district seats take priority where postal data was unreliable. Unspecified groups contain neighbourhoods without a district. The CSV contains the sampled IST hour, both hourly temperatures, and both daily lows and highs in Celsius. These are model comparisons, not station observations or a census of official districts.

## Live journal

The journal requests a snapshot of the 36 preset locations, cached in session storage for two hours. Guide pages use the most recent forecast selection in the tab, defaulting to Srinagar. They refresh while visible and check for missed updates when reopened. Articles remain readable without JavaScript or network access. No scheduled publishing or API keys are required. Monitor Open-Meteo usage as traffic grows, since multi-location requests count toward provider quotas.

[Sample audit for 30 December 2026](reports/forecast-comparison-2026-12-30.csv) · Open-Meteo model estimates at 14:00 IST. Daily extremes and hourly readings can differ by 0.1°C at the displayed precision.
