"""Run from repo root. Write point-in-time model comparisons to stdout as CSV."""
import csv
import json
import math
import re
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

presets = json.loads(re.search(r'= (\[.*\])\.map', Path('js/locations.js').read_text(), re.S)[1])
regions = {r.lower(): r for r, *_ in presets}
regions['andaman and nicobar'] = 'Andaman and Nicobar Islands'
source = Path("js/locality-search.js").read_text()
bounds = json.loads(source.split("const postalBounds = ")[1].split(";")[0])
seats = json.loads(source.split("const districtSeats = ")[1].split(";")[0])
groups = defaultdict(list)
rejected = 0
total = 0
for path in sorted(Path('assets/places').rglob('*.json')):
    for name, lat, lon, state, *district in json.loads(path.read_text()):
        if not (6 < lat < 38 and 68 < lon < 98):
            raise ValueError((name, lat, lon))
        total += 1
        region = regions[state.lower()]
        south, north, west, east = bounds[region]
        if path.parent.name == "postal" and not (south <= lat <= north and west <= lon <= east):
            rejected += 1
            continue
        groups[region, (district or [""])[0] or "Unspecified"].append((name, lat, lon))
for name, lat, lon, region, district in seats:
    groups[region, district] = [(name, lat, lon)]

points = [(r, 'Preset', n, x, y) for r, n, x, y in presets]
for (state, district), places in sorted(groups.items()):
    # Use a real indexed point near the median, not an invented district centroid.
    x, y = [statistics.median(column) for column in list(zip(*places))[1:]]
    place = min(places, key=lambda p: math.hypot(x-p[1], y-p[2]))
    points.append((state, district, *place))
print(total, 'places,', rejected, 'outside postal bounds,', len(groups), 'district labels', file=sys.stderr)
out = csv.writer(sys.stdout)
out.writerow(['region','district','place','lat','lon','IST','default_C','IFS_C','default_low','IFS_low','default_high','IFS_high'])
for start in range(0, len(points), 40):
    batch = points[start:start+40]
    coords = [','.join(str(row[i]) for row in batch) for i in (3, 4)]
    url = (f'https://api.open-meteo.com/v1/forecast?latitude={coords[0]}&longitude={coords[1]}'
           '&timezone=Asia%2FKolkata&forecast_days=1&hourly=temperature_2m'
           '&daily=temperature_2m_min,temperature_2m_max&models=best_match,ecmwf_ifs025')
    with urlopen(url, timeout=30) as response:
        result = json.load(response)
    for point, data in zip(batch, result if isinstance(result,list) else [result], strict=True):
        hour = time.strftime('%Y-%m-%dT%H:00', time.gmtime(time.time()+19800))
        hourly = data['hourly']
        i = hourly['time'].index(hour)
        values = [table['temperature_2m'+suffix+'_'+model][index]
                  for table, suffix, index in [(hourly,'',i),(data['daily'],'_min',0),(data['daily'],'_max',0)]
                  for model in ('best_match','ecmwf_ifs025')]
        out.writerow([*point, hour, *values])
    sys.stdout.flush()
    time.sleep(5)
