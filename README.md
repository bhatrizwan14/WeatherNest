# 🌦️ WeatherNest

WeatherNest provides local forecasts, air quality, weather guides, and weather tools for India.

---

## 🌐 Live Website

**Visit WeatherNest here:**

https://weathernest.live

---

## 📖 About

WeatherNest uses MET Norway forecasts to show current conditions, hourly forecasts, and a seven-day outlook. Browse forecasts by Indian state or union territory, search for a place, or use browser location to find a nearby forecast.

---

## ✨ Features

- Current conditions, hourly forecasts, and a seven-day outlook
- Optional air quality, a UV planning tool, sunrise, and sunset
- Locality, district, and city search, with approximate postal locations and browser geolocation
- A weather journal with seasonal guides and explainers
- Weather tools for everyday planning

---

## 🛠️ Built With

- HTML, CSS, and JavaScript
- MET Norway forecasts and optional OpenWeather air quality via Netlify Functions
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

Use Netlify Dev from the repository root to serve static pages, forecast rewrites and the weather function. Static-only hosting cannot run the weather function. The MET Norway forecast requires no key. Configure OPENWEATHER_API_KEY only in the Netlify Functions environment for optional air quality and redeploy. Never put a key in client scripts. The earlier Open-Meteo comparison in reports is historical. Its audit script is separate from the deployed application.

## Maintenance

- Run `node --test scripts/test-weather.mjs` with Node 22 or later.
- Run `python3 scripts/build-pages.py` after homepage, destination or page list changes. Commit the updated city pages and sitemap.
- Check the production endpoint `/.netlify/functions/weather?latitude=34.084&longitude=74.797` for a current timestamp and seven daily points. Add `&air=1` to check the optional pollution service.
- Monitor Netlify credits, MET Norway's terms and usage limits, and OpenWeather quotas. Regional summaries use six cacheable requests and live guide sections update after two hours while visible.
- Submit sitemap.xml in Search Console. Google consent messages must be configured and published in AdSense. Test consent refusal and reopening choices before enabling personalized advertising.

## 👨‍💻 Author

**Rizwan Gulzar Bhat**

GitHub:
https://github.com/bhatrizwan14


## 📄 License

This project is licensed under the MIT License.
