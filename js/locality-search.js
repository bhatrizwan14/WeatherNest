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
    return searchKey(name).replace(/\bbazaar\b/g, "bazar");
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
