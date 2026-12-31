#!/usr/bin/env python3
"""Mutating simulation smoke test for an isolated, disposable candidate server."""

import json
import os
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

BASE_URL = os.environ.get("BASE_URL", "http://127.0.0.1:3002").rstrip("/")
parsed = urlparse(BASE_URL)
if parsed.hostname not in {"127.0.0.1", "localhost"}:
    raise SystemExit("refusing to mutate a non-local server")
if parsed.port == 3000 and os.environ.get("FOSSRISK_SMOKE_ALLOW_LIVE_MUTATION") != "1":
    raise SystemExit("refusing to mutate port 3000; use a disposable candidate port")


def request(path, method="GET", data=None, token=None):
    headers = {}
    payload = None
    if data is not None:
        payload = json.dumps(data).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = Request(f"{BASE_URL}{path}", data=payload, headers=headers, method=method)
    with urlopen(req, timeout=10) as response:
        return json.loads(response.read())


def wait_for_game():
    deadline = time.monotonic() + 30
    last_error = None
    while time.monotonic() < deadline:
        try:
            return request("/api/game")
        except (URLError, TimeoutError, HTTPError) as error:
            last_error = error
            time.sleep(0.25)
    raise SystemExit(f"candidate API did not become ready: {type(last_error).__name__}")


game = wait_for_game()
economy = game.get("economy", {})
day_length_ms = economy.get("dayLengthMs")
assert type(day_length_ms) is int and day_length_ms > 0, "candidate day length is missing or invalid"
assert day_length_ms == 4_320_000, "candidate is not configured for a 20x day length"
assert 86_400_000 % day_length_ms == 0, "candidate speed cannot be derived exactly from day length"
speed = 86_400_000 // day_length_ms
assert speed == 20, f"candidate is {speed}x, expected 20x"
move_speed_override = os.environ.get("INFANTRY_SPEED_KMH")
if move_speed_override is not None:
    expected_move_speed = float(move_speed_override)
    actual_move_speed = economy.get("infantrySpeedKmPerGameHour")
    assert actual_move_speed == expected_move_speed, (
        f"candidate movement speed is {actual_move_speed}, expected test override {expected_move_speed}"
    )
assert not game.get("players"), "progression smoke requires a fresh disposable state"
provinces = game.get("provinces")
assert isinstance(provinces, dict), "game state provinces must be an object keyed by ID"
assert len(provinces) == 4_698, f"fresh game has {len(provinces)} provinces, expected 4698"
map_data = request("/api/map")
assert isinstance(map_data, list), "map API must return a top-level province array"
assert len(map_data) == len(provinces), "map API province count differs from game state"
capitals = sorted(
    province_id
    for province_id, province in provinces.items()
    if province.get("capital") and province.get("playable") and not province.get("ownerId")
)
assert capitals, "no unowned playable capital is available in the fresh state"
capital_id = capitals[0]

joined = request(
    "/api/join",
    method="POST",
    data={
        "name": f"ops-smoke-{time.time_ns()}",
        "country": capital_id,
        "gameId": game["id"],
    },
)
player = joined["player"]
token = joined["sessionId"]
owner_id = player["ownerId"]
joined_game = request("/api/game")
unit = next(
    (candidate for candidate in joined_game.get("units", []) if candidate.get("ownerId") == owner_id),
    None,
)
assert unit, "joining did not create an owned unit"

home = joined_game["provinces"][unit["provinceId"]]
destination_id = next(
    (
        neighbor_id
        for neighbor_id in home.get("neighbors", [])
        if neighbor_id in joined_game["provinces"]
        and (
            not joined_game["provinces"][neighbor_id].get("ownerId")
            or joined_game["provinces"][neighbor_id].get("ownerId", "").split("|")[0] == owner_id
        )
    ),
    None,
)
assert destination_id, "no reachable neighboring province is available"

request(
    "/api/units/move",
    method="POST",
    data={"unitId": unit["id"], "destinationId": destination_id},
    token=token,
)

move_timeout = float(os.environ.get("SMOKE_MOVE_TIMEOUT_SECONDS", "60"))
if move_timeout <= 0:
    raise SystemExit("SMOKE_MOVE_TIMEOUT_SECONDS must be positive")
deadline = time.monotonic() + move_timeout
while time.monotonic() < deadline:
    current = request("/api/game")
    moved = next((candidate for candidate in current.get("units", []) if candidate.get("id") == unit["id"]), None)
    if moved and moved.get("provinceId") == destination_id and moved.get("status") != "moving":
        overrides = []
        if "INFANTRY_SPEED_KMH" in os.environ:
            overrides.append(f"INFANTRY_SPEED_KMH={os.environ['INFANTRY_SPEED_KMH']}")
        if "UNIT_MOVE_MS" in os.environ:
            overrides.append(f"UNIT_MOVE_MS={os.environ['UNIT_MOVE_MS']}")
        override_summary = ",".join(overrides) if overrides else "none"
        print(
            f"PASS simulation progression=unit-arrived gameSpeed={speed}x "
            f"dayLengthMs={day_length_ms} candidate-only-movement-overrides={override_summary}"
        )
        sys.exit(0)
    time.sleep(0.1)

raise SystemExit(f"unit did not complete its move within {move_timeout:g} seconds")
