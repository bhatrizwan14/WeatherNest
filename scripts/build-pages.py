"""Refresh static destination pages and sitemap after editing the homepage or guides."""
import json
from pathlib import Path
from xml.etree import ElementTree as ET

notes = {
    "Srinagar": ("Cold pockets in the Kashmir Valley",
        "On calm winter nights, colder air can collect on the valley floor. The forecast near Lal Chowk can differ from a reading near Dal Lake or at the airport. Compare the model time with the time of the observation before changing your plans.",
        "For an early drive out of Srinagar, check bridges and shaded sections separately. If you are continuing into the hills, open the destination forecast too. A wet road in the city can become snowy higher up.", "why-temperatures-differ"),
    "Gulmarg": ("From Tangmarg to the upper slopes",
        "This point represents the resort area. The upper gondola stations are higher and more exposed. Wind on the ridge and visibility in cloud can limit operations even when conditions in town look settled.",
        "Before travelling from Tangmarg, check the road advisory and the return window. Treat new precipitation near freezing as a reason to check local snow reports. Seek official avalanche guidance before considering backcountry travel.", "kashmir-snow"),
    "Pahalgam": ("Weather along the Lidder Valley",
        "The town forecast is a starting point for Betaab Valley and Aru. A narrowing valley can put a trail in shade well before calculated sunset. Snowmelt and upstream rain can also affect crossings when skies over town are clear.",
        "Compare the outward and return hours. If cloud builds over the ridges, check local trail guidance before climbing. Keep a daylight margin for the descent, especially on a route with shaded bends.", "mountain-altitude"),
    "New Delhi": ("Winter fog and summer exposure",
        "In winter, a reading for central New Delhi cannot tell you the runway visibility at Delhi airport. For a dawn departure check flight status and allow for slower movement on the approach roads.",
        "Before the monsoon, a short walk between Metro stations and offices can involve long waits in direct sun. Compare the air temperature and the shade estimate, then check IMD heat warnings. For pollution decisions use the closest reporting CPCB station.", "reading-aqi"),
    "Mumbai": ("Rain, tides and the suburban commute",
        "A shower over the western suburbs can miss South Mumbai. Search for the locality at each end of a journey and check railway updates for the line you plan to use.",
        "During the monsoon, intense rain near high tide can slow drainage in low areas. Check municipal tide information and road closures before choosing an underpass. The hourly amount alone cannot establish water depth on a street.", "monsoon-travel"),
    "Chennai": ("Sea breezes and northeast monsoon rain",
        "A sea breeze can cool the Marina waterfront before it reaches inland neighbourhoods. Humidity can remain high as the air cools. Compare the return hour as well as the start of an afternoon outing.",
        "During the northeast monsoon, rain bands arriving from the Bay of Bengal can bring several wet periods with lulls between them. Check regional cyclone bulletins and local drainage reports before a coastal trip.", "coastal-cyclone"),
    "Bengaluru": ("Afternoon showers across the plateau",
        "A storm near Whitefield may leave the city centre dry. If you are crossing Bengaluru by two-wheeler, compare your starting point with the destination and check an updated radar image before leaving.",
        "On a day with thunder, choose an indoor waiting place before the first shower. Underpasses and low stretches along drains can remain flooded after nearby roads dry.", "thunderstorm-plans"),
    "Kolkata": ("Pre-monsoon squalls and river crossings",
        "A Kalbaisakhi squall can bring a sharp wind shift before heavy rain reaches the Hooghly. An hourly average can hide a short burst of strong wind. Check ferry notices and warnings before leaving the riverbank.",
        "During humid monsoon spells, allow extra time on routes that pass through low streets. Compare the previous few hours of reported rainfall with the next forecast period before assuming drainage has caught up.", "wind-gusts")
}
base = "https://weathernest.live/"
home = Path("index.html").read_text()
places = json.loads(Path("js/destinations.js").read_text().split(" = ")[1].split(".map")[0])
for name, region, lat, lon in places:
    title, first, second, guide = notes[name]
    folder = Path("weather", name.lower().replace(" ", "-"))
    folder.mkdir(parents=True, exist_ok=True)
    url = base + str(folder) + "/"
    page = home.replace("WeatherNest | India Weather Forecast", name + " weather today and 7-day forecast | WeatherNest")
    page = page.replace("Local forecasts, air quality, and practical weather guides for India.", f"Hourly weather and the week ahead in {name}, {region}. {title}.")
    page = page.replace('href="'+base+'"', 'href="'+url+'"').replace('content="'+base+'"', 'content="'+url+'"')
    page = page.replace('id="current-location">Srinagar', 'id="current-location">'+name).replace('class="location-region">Jammu and Kashmir', 'class="location-region">'+region)
    page = page.replace('class="city-guide">', f'''class="city-guide">
                <article id="city-notes">
                    <h2>{title}</h2>
                    <p>{first}</p><p>{second}</p>
                    <p><a href="/guides/{guide}/">Read the related WeatherNest guide</a> · <a href="https://mausam.imd.gov.in/">Check official warnings</a></p>
                </article>''', 1)
    data = {"@context":"https://schema.org","@type":"WebPage","url":url,"name":name+" weather",
            "about":{"@type":"City","name":name,"geo":{"@type":"GeoCoordinates","latitude":lat,"longitude":lon}}}
    start = page.index('<script type="application/ld+json">') + len('<script type="application/ld+json">')
    page = page[:start] + json.dumps(data) + page[page.index('</script>',start):]
    (folder / "index.html").write_text(page)

root = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
for path in sorted(Path(".").rglob("index.html")):
    if any(part.startswith(".") or part == "node_modules" for part in path.parts):
        continue
    ET.SubElement(ET.SubElement(root, "url"), "loc").text = base + str(path).removesuffix("index.html")
ET.indent(root)
ET.ElementTree(root).write("sitemap.xml", encoding="utf-8", xml_declaration=True)
