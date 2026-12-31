// MET Norway Locationforecast 2.0, adapted to local IST time series.
const hour = 3600000;
const ist = ms => new Date(ms + 5.5 * hour).toISOString().slice(0,16);
const columns = rows => Object.fromEntries(Object.keys(rows[0]).map(k => [k, rows.map(row => row[k])]));
function code(symbol = "") {
    if (symbol.includes("thunder")) return 95;
    if (symbol.includes("snow")) return 73;
    if (symbol.includes("sleet")) return 67;
    if (symbol.includes("rain")) return symbol.includes("heavy") ? 65 : symbol.includes("light") ? 61 : 63;
    return { clearsky:0, fair:1, partlycloudy:2, cloudy:3, fog:45 }[symbol.split("_")[0]] ?? null;
}

// Approximate sunrise and sunset using the NOAA fractional-year equations.
function daylight(day, lat, lon) {
    const rad = Math.PI / 180;
    const g = 2*Math.PI/365 * ((Date.parse(day)-Date.parse(day.slice(0,4)+"-01-01"))/86400000);
    const { sin, cos, tan, acos } = Math;
    const eq = 229.18*(0.000075+0.001868*cos(g)-0.032077*sin(g)-0.014615*cos(2*g)-0.040849*sin(2*g));
    const dec = 0.006918-0.399912*cos(g)+0.070257*sin(g)-0.006758*cos(2*g)+0.000907*sin(2*g)-0.002697*cos(3*g)+0.00148*sin(3*g);
    const angle = acos(cos(90.833*rad)/(cos(lat*rad)*cos(dec))-tan(lat*rad)*tan(dec))/rad;
    const at = sign => ist(Date.parse(day)+Math.round(720-4*lon-eq+sign*4*angle)*60000);
    return { sunrise: at(-1), sunset: at(1) };
}

export function normalize(data, lat, lon, now = Date.now()) {
    const points = data.properties.timeseries.map(({time,data}) => {
        const d = data.instant.details;
        const period = data.next_1_hours || data.next_6_hours;
        return {
            time: ist(Date.parse(time)), temperature_2m: d.air_temperature,
            weather_code: code(period?.summary?.symbol_code),
            relative_humidity_2m: d.relative_humidity, wind_speed_10m: d.wind_speed * 3.6,
            wind_gusts_10m: d.wind_speed_of_gust * 3.6, pressure_msl: d.air_pressure_at_sea_level,
            sixHourAmount: data.next_6_hours?.details?.precipitation_amount ?? null,
            twelveHourChance: data.next_12_hours?.details?.probability_of_precipitation ?? null,
            sixHourChance: data.next_6_hours?.details?.probability_of_precipitation ?? null,
            hourChance: data.next_1_hours?.details?.probability_of_precipitation ?? null,
            precipitation: data.next_1_hours?.details?.precipitation_amount ?? null,
            uv_index: d.ultraviolet_index_clear_sky ?? null
        };
    }).filter(p => Number.isFinite(p.temperature_2m));
    const local = ist(now);
    const current = {...(points.findLast(p => p.time <= local) || points[0])};
    if (!current.time || Math.abs(Date.parse(current.time+"Z")-Date.parse(local+"Z")) > 2*hour) throw Error("Stale forecast");
    const days = [...new Set(points.map(p => p.time.slice(0,10)))].filter(d => d >= local.slice(0,10)).slice(0,7);
    const daily = days.map(day => {
        const rows = points.filter(p => p.time.startsWith(day));
        const temps = rows.map(p => p.temperature_2m);
        return {time:day, ...daylight(day,lat,lon), temperature_2m_min:Math.min(...temps),
            temperature_2m_max:Math.max(...temps), weather_code:rows.find(p => p.time >= day+"T12")?.weather_code ?? rows.at(-1).weather_code,
            wind_speed_10m_max:Math.max(...rows.map(p => p.wind_speed_10m))};
    });
    const start = points.findIndex(p => p.time === current.time);
    // Keep the hourly anchor for precipitation totals, icons and detail links.
    const next = points[start + 1];
    const anchor = Date.parse(current.time + "+05:30");
    const quarter = Math.floor(now / (hour / 4)) * (hour / 4);
    if (next && quarter > anchor && Date.parse(next.time + "+05:30") === anchor + hour) {
        const fraction = (quarter - anchor) / hour;
        for (const field of ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "pressure_msl"]) {
            if (Number.isFinite(current[field]) && Number.isFinite(next[field])) {
                current[field] += (next[field] - current[field]) * fraction;
            }
        }
        current.estimateTime = ist(quarter);
    }
    const six = points.slice(start, start + 6);
    if (!Number.isFinite(current.sixHourAmount) && six.length === 6 &&
        six.every((p,i) => Number.isFinite(p.precipitation) &&
            Date.parse(p.time+"Z") === Date.parse(current.time+"Z") + i*hour)) {
        current.sixHourAmount = six.reduce((total,p) => total + p.precipitation, 0);
    }
    current.is_day = +(local >= daily[0].sunrise && local < daily[0].sunset);
    const t = current.temperature_2m;
    const vapour = current.relative_humidity_2m/100 * 6.105 * Math.exp(17.27*t/(237.7+t));
    current.apparent_temperature = t + 0.33*vapour - 0.7*current.wind_speed_10m/3.6 - 4;
    return {current, hourly:columns(points), daily:columns(daily), elevation:data.geometry?.coordinates?.[2]};
}

async function load(lat, lon, air) {
    const key = process.env.OPENWEATHER_API_KEY?.trim();
    if (air && !key) {
        console.warn("AQI unavailable: OPENWEATHER_API_KEY missing in the Functions environment");
        throw Error("Air data unavailable");
    }
    const url = air ? "https://api.openweathermap.org/data/2.5/air_pollution" :
        "https://api.met.no/weatherapi/locationforecast/2.0/complete";
    const query = new URLSearchParams({lat,lon});
    if (air) query.set("appid",key);
    const response = await fetch(url+"?"+query, {
        headers: {"User-Agent":"WeatherNest/1.0 https://weathernest.live/ updates@weathernest.live"},
        signal:AbortSignal.timeout(7000)
    });
    if (!response.ok) {
        if (air) console.warn("OpenWeather AQI HTTP status", response.status);
        throw Error("Provider unavailable");
    }
    const data = await response.json();
    if (!air) return normalize(data,lat,lon);
    const {main,components} = data.list[0];
    return {current:{index:main.aqi, pm2_5:components.pm2_5, pm10:components.pm10,
        nitrogen_dioxide:components.no2, ozone:components.o3}};
}

// Fixed groups keep cache keys independent of visitor coordinates.
const presets = [[11.6234, 92.7265], [16.573, 80.3575], [27.0844, 93.6053], [26.1445, 91.7362], [25.5941, 85.1376], [30.7333, 76.7794], [21.2514, 81.6296], [20.3974, 72.8328], [28.6139, 77.209], [15.4909, 73.8278], [23.2156, 72.6369], [28.4595, 77.0266], [31.1048, 77.1734], [34.0837, 74.7973], [23.3441, 85.3096], [12.9716, 77.5946], [8.5241, 76.9366], [34.1526, 77.577], [10.5626, 72.6369], [23.2599, 77.4126], [19.076, 72.8777], [24.817, 93.9368], [25.5788, 91.8933], [23.7271, 92.7176], [25.6751, 94.1086], [20.2961, 85.8245], [11.9416, 79.8083], [30.901, 75.8573], [26.9124, 75.7873], [27.3389, 88.6065], [13.0827, 80.2707], [17.385, 78.4867], [23.8315, 91.2868], [26.8467, 80.9462], [30.3165, 78.0322], [22.5726, 88.3639]];
async function summary(group) {
    const start = group*6;
    const rows = await Promise.allSettled(presets.slice(start,start+6).map(async ([lat,lon], offset) => {
        const { current } = await load(lat,lon,false);
        return { i:start+offset, time:current.estimateTime || current.time, temp:current.temperature_2m, wet:current.precipitation>0 };
    }));
    return rows.filter(r => r.status === "fulfilled").map(r => r.value);
}

// OpenWeather publishes probability as a fraction for three-hour periods.
async function optionalChance(lat, lon) {
    const appid = process.env.OPENWEATHER_API_KEY?.trim();
    if (!appid) return null;
    const query = new URLSearchParams({lat,lon,appid,cnt:2});
    try {
        const response = await fetch("https://api.openweathermap.org/data/2.5/forecast?"+query,
            {signal:AbortSignal.timeout(2500)});
        if (!response.ok) return null;
        const now = Date.now();
        const entry = (await response.json()).list.find(p => p.dt*1000 > now && p.dt*1000 <= now+3*hour);
        if (!Number.isFinite(entry?.pop) || entry.pop < 0 || entry.pop > 1) return null;
        return {percent:Math.round(entry.pop*100), end:ist(entry.dt*1000)};
    } catch { return null; }
}

export default async function handler(request) {
    const q = new URL(request.url).searchParams;
    if (q.has("group")) {
        if (!/^[0-5]$/.test(q.get("group"))) return new Response(null,{status:400});
        const rows = await summary(Number(q.get("group")));
        return Response.json(rows,{status:rows.length ? 200 : 503,headers:{
            "Netlify-CDN-Cache-Control":rows.length === 6 ? "public, durable, s-maxage=3600" : "no-store",
            "Netlify-Vary":"query=group"
        }});
    }
    const lat = Number(Number(q.get("latitude")).toFixed(3));
    const lon = Number(Number(q.get("longitude")).toFixed(3));
    if (!(lat>=6 && lat<=38 && lon>=68 && lon<=98)) return new Response(null,{status:400});
    try {
        const air = q.get("air")==="1";
        const [data,chance] = await Promise.all([load(lat,lon,air), air ? null : optionalChance(lat,lon)]);
        if (chance) data.current.openWeatherChance = chance;
        const ttl = 900 - Math.floor(Date.now()/1000) % 900;
        const manual = q.get("refresh") === "1";
        return Response.json(data,{headers:{
            "Cache-Control":"no-cache",
            "Netlify-CDN-Cache-Control":manual ? "no-store" : "public, durable, s-maxage=" + ttl,
            "Netlify-Vary":"query=latitude|longitude|air|refresh"
        }});
    } catch {
        return Response.json({error:"Reading unavailable"},{status:503});
    }
}
