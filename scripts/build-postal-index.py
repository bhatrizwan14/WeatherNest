"""Build WeatherNest's postal search files from india-pincode's pincodes.json.gz."""

import argparse
import gzip
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path


def normalized(text):
    return "".join(
        char for char in unicodedata.normalize("NFKD", text).casefold()
        if not unicodedata.combining(char)
    )


def build(source, output):
    with gzip.open(source, "rt", encoding="utf-8") as archive:
        offices = json.load(archive)

    shards = defaultdict(set)
    for office in offices:
        latitude, longitude = office.get("a"), office.get("n")
        if not isinstance(latitude, (int, float)) or not isinstance(longitude, (int, float)):
            continue
        if not (6 <= latitude <= 38 and 68 <= longitude <= 98):
            continue

        state = office.get("s", "").strip().title()
        district = office.get("i", "").strip().title()
        if state in {"", "Na", "N/A"}:
            continue
        if district in {"Na", "N/A"}:
            district = ""
        state = state.removeprefix("The ")

        name = office.get("o", "").strip()
        # India Post appends office types such as S.O and B.O to locality names.
        suffix = r"\s+(?:[BHS]\.?O\.?|G\.?P\.?O\.?)(?:\s+" + re.escape(district) + r")?$"
        name = re.sub(suffix, "", name, flags=re.IGNORECASE).strip()
        if not name:
            continue

        first_letter = next((char for char in normalized(name) if char.isalnum()), "")
        bucket = first_letter if "a" <= first_letter <= "z" else "other"
        shards[bucket].add((name, round(latitude, 5), round(longitude, 5), state, district))

    output.mkdir(parents=True, exist_ok=True)
    for bucket, rows in sorted(shards.items()):
        serialized = json.dumps(sorted(rows), ensure_ascii=False, separators=(",", ":"))
        (output / (bucket + ".json")).write_text(serialized + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="pincodes.json.gz from india-pincode 2.5.9")
    parser.add_argument("--output", type=Path, default=Path("assets/places/postal"))
    args = parser.parse_args()
    build(args.source, args.output)
