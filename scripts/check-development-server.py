#!/usr/bin/env python3
"""Read-only health check for the shared FossRisk development server."""

import json
import os
import sys
from urllib.request import Request, urlopen

BASE_URL = os.environ.get("BASE_URL", "http://127.0.0.1:3000").rstrip("/")


def fetch(path, method="GET"):
    request = Request(f"{BASE_URL}{path}", method=method)
    with urlopen(request, timeout=15) as response:
        return response.status, response.headers, response.read()


status, headers, body = fetch("/")
assert status == 200, f"frontend returned HTTP {status}"
assert "text/html" in headers.get("Content-Type", ""), "frontend is not HTML"
assert b"FossRisk" in body, "served page does not identify FossRisk"

status, _, body = fetch("/api/game")
assert status == 200, f"game API returned HTTP {status}"
game = json.loads(body)
assert isinstance(game.get("id"), str) and game["id"], "game ID is missing"
economy = game.get("economy", {})
day_length_ms = economy.get("dayLengthMs")
assert type(day_length_ms) is int and day_length_ms > 0, "game day length is missing or invalid"
assert day_length_ms == 4_320_000, "20x day length is incorrect"
assert 86_400_000 % day_length_ms == 0, "game speed cannot be derived exactly from day length"
speed = 86_400_000 // day_length_ms
assert speed == 20, f"game speed is {speed}x, expected 20x"
assert isinstance(game.get("revision"), int), "game revision is missing"
state_provinces = game.get("provinces")
assert isinstance(state_provinces, dict), "game state provinces must be an object keyed by ID"
province_count = len(state_provinces)
assert province_count == 4_697, f"game state has {province_count} provinces, expected 4697"

status, _, body = fetch("/api/map")
assert status == 200, f"map API returned HTTP {status}"
map_data = json.loads(body)
assert isinstance(map_data, list), "map API did not return a province array"
assert len(map_data) == province_count, f"map count {len(map_data)} differs from game count {province_count}"

# HEAD verifies the large map asset is served without downloading it again.
status, _, _ = fetch("/assets/provinces-8857.json", method="HEAD")
assert status == 200, f"province asset returned HTTP {status}"

print(
    f"PASS frontend=200 game_api=200 map_api=200 asset=200 "
    f"speed=20x dayLengthMs=4320000 provinces={province_count}"
)
