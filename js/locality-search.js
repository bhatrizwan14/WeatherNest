const placeIndexRequests = new Map();
const searchResultLimit = 12;

function loadPlaceIndex(path) {
    if (!placeIndexRequests.has(path)) {
        const request = fetch(path).then(response => {
            if (!response.ok) throw new Error("Place index unavailable");
            return response.json();
        }).catch(error => {
            placeIndexRequests.delete(path);
            throw error;
        });
        placeIndexRequests.set(path, request);
    }
    return placeIndexRequests.get(path);
}

function localityKey(name) {
    return searchKey(name).replace(/\blalbazaa?r\b/g, "lal bazar").replace(/\bbazaar\b/g, "bazar");
}

function placeNameRank(query, location) {
    const name = localityKey(location.name);
    if (name === query) return 0;
    if (name.startsWith(query)) return 2;

    const nameWords = name.split(" ");
    const words = query.split(" ");
    const matches = (value, list) => list.some(word => word.startsWith(value));
    const contextWords = words.filter(word => !matches(word, nameWords));
    if (contextWords.length === words.length) return Infinity;
    if (!contextWords.length) return 3;
    const context = localityKey([location.district, location.region].filter(Boolean).join(" ")).split(" ");
    return contextWords.every(word => matches(word, context)) ? 1 : Infinity;
}

function placeMatch(location, rank, postal = false) {
    const context = [...new Set([location.district, location.region])]
        .filter(value => value && localityKey(value) !== localityKey(location.name));
    if (postal) context.push("Approximate postal location");
    return { title: location.name, detail: context.join(", ") || "India", location, rank };
}

function indexedLocalityMatches(query, rows, postal = false) {
    const matches = [];
    for (const [rawName, latitude, longitude, rawRegion, rawDistrict] of rows) {
        const location = {
            name: plainSpelling(rawName), district: rawDistrict || "",
            region: rawRegion, latitude, longitude, postal
        };
        const rank = placeNameRank(query, location);
        if (!Number.isFinite(rank)) continue;
        location.region = displayRegion(rawRegion);
        if (postal && !plausiblePostalPoint(location.region, latitude, longitude)) continue;
        matches.push(placeMatch(location, rank, postal));
    }
    return matches;
}

async function searchIndexedLocalities(query) {
    const buckets = [...new Set(query.split(" ").slice(0, 4).map(word =>
        /^[a-z]/.test(word) ? word[0] : "other"
    ))];
    const responses = await Promise.allSettled([
        loadPlaceIndex("/assets/places/neighborhoods-in.json"),
        loadPlaceIndex("/assets/places/srinagar-neighborhoods.json"),
        ...buckets.map(bucket => loadPlaceIndex("/assets/places/postal/" + bucket + ".json"))
    ]);
    const [neighbourhoods, srinagar, ...postal] = responses.map(response => response.value ?? []);
    return {
        matches: [
            ...indexedLocalityMatches(query, srinagar),
            ...indexedLocalityMatches(query, districtSeats),
            ...indexedLocalityMatches(query, neighbourhoods),
            ...postal.flatMap(shard => indexedLocalityMatches(query, shard, true))
        ],
        unavailable: responses.some(response => response.status === "rejected")
    };
}

function districtKey(name = "") {
    return localityKey(name).replace(/ district$/, "");
}

function rankedPlaceMatches(matches) {
    const context = districtKey(activeLocation.district || activeLocation.name);
    const region = localityKey(activeLocation.region);
    const nearby = location => localityKey(location.region) === region &&
        (districtKey(location.district) === context || localityKey(location.name) === context);
    const ordered = matches.sort((a, b) =>
        a.rank - b.rank ||
        Number(nearby(b.location)) - Number(nearby(a.location)) ||
        Number(Boolean(a.location.postal)) - Number(Boolean(b.location.postal))
    );
    const unique = [];
    for (const match of ordered) {
        const { location, title } = match;
        const duplicate = unique.some(existing => {
            const other = existing.location;
            const district = districtKey(location.district);
            const otherDistrict = districtKey(other.district);
            return localityKey(title) === localityKey(existing.title) &&
                localityKey(location.region) === localityKey(other.region) &&
                (!district || !otherDistrict || district === otherDistrict) &&
                Math.abs(location.latitude - other.latitude) < 0.12 &&
                Math.abs(location.longitude - other.longitude) < 0.12;
        });
        if (!duplicate) unique.push(match);
        if (unique.length > searchResultLimit) break;
    }
    return unique;
}

// Loose geographic envelopes (south, north, west, east), not boundary polygons.
// Reject gross postal data errors while allowing for border towns and enclaves.
const postalBounds = {
    "Andaman and Nicobar Islands": [6, 14, 91, 95],
    "Andhra Pradesh": [12.4, 19.5, 76.5, 85],
    "Arunachal Pradesh": [26.5, 30, 91, 98],
    "Assam": [24, 28.5, 89, 96.5],
    "Bihar": [24, 28, 83, 89],
    "Chandigarh": [30.6, 30.85, 76.65, 76.9],
    "Chhattisgarh": [17.5, 24.5, 80, 84.5],
    "Dadra and Nagar Haveli and Daman and Diu": [19.9, 21, 70.7, 73.4],
    "Delhi": [28.35, 29, 76.75, 77.45],
    "Goa": [14.8, 15.9, 73.6, 74.4],
    "Gujarat": [19.9, 25, 68, 75],
    "Haryana": [27.5, 31, 74.3, 78],
    "Himachal Pradesh": [30, 33.5, 75.5, 79.5],
    "Jammu and Kashmir": [32, 35, 73, 77],
    "Jharkhand": [21.8, 25.5, 83, 88],
    "Karnataka": [11.3, 18.6, 73.8, 79],
    "Kerala": [8, 13, 74.5, 77.7],
    "Ladakh": [31.5, 37.5, 75, 81],
    "Lakshadweep": [8, 13, 71, 74],
    "Madhya Pradesh": [21, 27, 74, 83],
    "Maharashtra": [15.5, 22.2, 72.5, 81],
    "Manipur": [23.7, 25.9, 92.8, 94.9],
    "Meghalaya": [24.8, 26.3, 89.5, 93],
    "Mizoram": [21.8, 24.7, 92, 93.7],
    "Nagaland": [25, 27.2, 93, 95.5],
    "Odisha": [17.5, 23, 81, 88],
    "Puducherry": [10.7, 17, 75.4, 82.5],
    "Punjab": [29.4, 32.7, 73.7, 77],
    "Rajasthan": [23, 30.5, 69, 78.6],
    "Sikkim": [26.9, 28.3, 87.9, 89.1],
    "Tamil Nadu": [7.9, 13.7, 76, 80.5],
    "Telangana": [15.7, 20.1, 77, 81.5],
    "Tripura": [22.8, 24.7, 91, 92.5],
    "Uttar Pradesh": [23.7, 30.6, 77, 84.8],
    "Uttarakhand": [28.6, 31.6, 77.4, 81.2],
    "West Bengal": [21.3, 27.4, 85.5, 90]
};

function plausiblePostalPoint(region, latitude, longitude) {
    const bounds = postalBounds[region];
    if (!Array.isArray(bounds)) return true;
    const [south, north, west, east] = bounds;
    return latitude >= south && latitude <= north && longitude >= west && longitude <= east;
}

// District seats for groups whose median postal point fell outside the region.
// Coordinates from Open-Meteo geocoding (GeoNames).
const districtSeats = [
    ["Aurangabad", 24.75204, 84.3742, "Bihar", "Aurangabad"],
    ["Chhota Udepur", 22.30401, 74.0158, "Gujarat", "Chhotaudepur"],
    ["Patan", 23.8507, 72.12963, "Gujarat", "Patan"],
    ["Vadodara", 22.29941, 73.20812, "Gujarat", "Vadodara"],
    ["Yanam", 16.73308, 82.21364, "Puducherry", "Yanam"],
    ["Pratapgarh", 25.89509, 81.9424, "Uttar Pradesh", "Pratapgarh"]
];
