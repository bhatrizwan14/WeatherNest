import assert from "node:assert/strict";
import test from "node:test";
import handler, {normalize} from "../netlify/functions/weather.mjs";

const now = Date.parse("2026-12-30T09:18:00Z");
const sample = {
    geometry:{coordinates:[74.8,34.1,1590]},
    properties:{timeseries:Array.from({length:190},(_,i)=>({
        time:new Date(now + (i*60-18)*60000).toISOString(),
        data:{instant:{details:{air_temperature:2,wind_speed:5,relative_humidity:70,
            air_pressure_at_sea_level:1002}},
        next_1_hours:{details:{precipitation_amount:0.4},summary:{symbol_code:"lightsnow_day"}}}
    }))}
};

test("IST midnight, wind conversion, daylight and hourly snow",()=>{
    const result = normalize(sample,34.1,74.8,now);
    assert.equal(result.current.time,"2026-12-30T14:30");
    assert.equal(result.current.wind_speed_10m,18);
    assert.equal(Math.round(result.current.apparent_temperature), -4);
    assert.equal(result.current.weather_code,73);
    assert.equal(result.current.is_day,1);
    assert.equal(result.daily.time.length,7);
    assert.equal(result.daily.time[2],"2027-01-01");
    assert.match(result.daily.sunrise[0],/T07:/);
    assert.throws(()=>normalize(sample,34.1,74.8,now+300*3600000));
    if (process.argv.includes("--fixture")) console.log(JSON.stringify(result));
});
test("invalid requests are rejected before contacting upstream",async()=>{
    for(const path of ["?group=6","?latitude=99","?longitude=75"]) {
        assert.equal((await handler(new Request("https://example.org/"+path))).status,400);
    }
});
test("six distinct regional batches and optional air provider",async t=>{
    t.mock.method(Date,"now",()=>now);
    const urls=new Set();
    t.mock.method(globalThis,"fetch",async url=>{
        urls.add(url);
        return Response.json(url.includes("openweathermap") ? {list:[{main:{aqi:3},components:{pm2_5:32}}]} : sample);
    });
    for(let i=0;i<6;i++){
        const rows=await (await handler(new Request("https://example.org/?group="+i))).json();
        assert.equal(rows.length,6);
        assert.equal(rows[0].i,i*6);
    }
    assert.equal(urls.size,36);
    const request = new Request("https://example.org/?latitude=34&longitude=75&air=1");
    process.env.OPENWEATHER_API_KEY="";
    assert.equal((await handler(request)).status,503);
    process.env.OPENWEATHER_API_KEY="test";
    const air=await (await handler(request)).json();
    assert.equal(air.current.pm2_5,32);
});

test("dry first hour, rain later, missing and native probability",()=>{
    const data = structuredClone(sample);
    const sequence = data.properties.timeseries;
    sequence[0].data.next_1_hours.details.precipitation_amount = 0;
    const result = normalize(data,34,75,now);
    assert.equal(result.current.precipitation,0);
    assert.equal(result.current.sixHourAmount,2);
    delete sequence[2].data.next_1_hours;
    assert.equal(normalize(data,34,75,now).current.sixHourAmount,null);
    sequence[0].data.next_6_hours = {details:{probability_of_precipitation:65}};
    assert.equal(normalize(data,34,75,now).current.sixHourChance,65);
});

test("OpenWeather fractions are converted to percentages, outages leave MET available",async t=>{
    t.mock.method(Date,"now",()=>now);
    process.env.OPENWEATHER_API_KEY="test";
    let ok=true;
    t.mock.method(globalThis,"fetch",async url=>url.includes("openweathermap")
        ? Response.json({list:[{dt:now/1000+3600,pop:0.72}]},{status:ok?200:503})
        : Response.json(sample));
    const req = new Request("https://example.org/?latitude=34&longitude=75");
    assert.equal((await (await handler(req)).json()).current.openWeatherChance.percent,72);
    ok=false;
    assert.equal((await (await handler(req)).json()).current.precipitation,0.4);
});

test("quarter-hour values preserve hourly precipitation and skip gaps",()=>{
    const data = structuredClone(sample);
    data.properties.timeseries[1].data.instant.details.air_temperature = 6;
    const current = normalize(data,34,75,now).current;
    assert.equal(current.estimateTime,"2026-12-30T14:45");
    assert.equal(current.temperature_2m,3);
    assert.equal(current.precipitation,0.4);
    data.properties.timeseries.splice(1,1);
    assert.equal(normalize(data,34,75,now).current.estimateTime,undefined);
});

test("preserve zero hourly chance separately from longer forecasts", () => {
    const input = structuredClone(sample);
    const first = input.properties.timeseries[0].data;
    first.next_1_hours.details.probability_of_precipitation = 0;
    first.next_6_hours = {details:{probability_of_precipitation:45}};
    first.next_12_hours = {details:{probability_of_precipitation:70}};
    const {current, hourly} = normalize(input,34,75,now);
    assert.equal(current.hourChance,0);
    assert.equal(current.sixHourChance,45);
    assert.equal(current.twelveHourChance,70);
    assert.deepEqual(hourly.hourChance.slice(0,2),[0,null]);
});
