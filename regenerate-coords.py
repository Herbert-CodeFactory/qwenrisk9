#!/usr/bin/env python3
"""Generate map visualization coordinates for FossRisk."""
import json
import math
from pathlib import Path

def load_geojson():
    source_path = Path(__file__).resolve().parent / 'src' / 'data' / 'ne_110m_admin_0_countries.geojson'
    with source_path.open('r', encoding='utf-8') as f:
        return json.load(f)

def main():
    print("Generating province coordinates from GeoJSON...")
    
    centers = load_geojson()['countryCenters']
    
    # Map canvas dimensions in pixels (800x700)
    CANVAS_WIDTH = 800
    CANVAS_HEIGHT = 700
    
    # Generate provinces with PIXEL coordinates (not normalized!)
    map_data = {
        "id": "GAME_COORDINATES_FIX",
        "turn": 0,
        "day": 1,
        "gameState": "active",
        "provinces": {},
        "players": [],
        "aiOpponents": [{"id": f"ai_{i}", "homeProvince": None} for i in range(6)],
        "settings": {"spawnRate": 1, "maxTroopsPerDay": 5, "combatModifier": 0.8}
    }
    
    province_idx = 0
    total_provinces = 0
    
    # Create provinces from country centers with proper pixel coordinates
    for country_info in centers:
        country_name = country_info['name']
        center_x, center_y = country_info['x'], country_info['y']
        
        # Convert normalized [0,1] coords to pixel space with offset and padding
        # Add ~50px left/top margin, leave ~20% padding on right/bottom
        px_offset_x = 50 + center_x * (CANVAS_WIDTH - 200)
        py_offset_y = 50 + center_y * (CANVAS_HEIGHT - 140)
        
        # Generate 3 provinces per country spread around center in pixel space
        for i in range(3):
            angle = 2 * math.pi * i / 3
            province_idx += 1
            province_key = f"{country_name.lower().replace(' ', '_')}_{province_idx - 1}"
            
            province = {
                "provinceId": province_key,
                "countryId": country_info['code'],
                "name": f"{country_name} {i + 1}",
                "ownerId": "null",
                "capital": i == 0 and province_idx == 1,
                "terrain": ["mountains", "plains", "coastal"][province_idx % 3],
                # PIXEL coordinates for canvas drawing (center point)
                "x": px_offset_x + 20 + math.cos(angle) * 15 + i * 8,
                "y": py_offset_y + 15 + math.sin(angle) * 12 + (i % 2) * 6,
                # Add some irregularity in the shape vertices
                "vertices": [[px_offset_x + 20 + j * 8, py_offset_y + 15 - k * 4] 
                            for j in range(8) for k in range(1)],
                "neighbors": [],
                "resources": {},
                "troops": 0 if province_idx == 1 else math.floor((province_idx % 4) * 2),
                "adjacentProvinces": []
            }
            
            map_data["provinces"][province_key] = province
            total_provinces += 1
    
    print(f"✅ Generated {total_provinces} provinces with PIXEL coordinates")
    
    # Verify sample coordinates have proper pixel values (>0, reasonable range)
    samples = list(map_data["provinces"].values())[:5]
    print("Sample coordinates (pixel space):")
    for p in samples:
        has_coords = isinstance(p.get('x'), (int, float)) and isinstance(p.get('y'), (int, float))
        coords_ok = 0 < p.get('x', -999) < CANVAS_WIDTH and 0 < p.get('y', -999) < CANVAS_HEIGHT
        status = '✅' if has_coords and coords_ok else '❌'
        print(f"  {p['provinceId']}: x={int(p.get('x'))}, y={int(p.get('y'))} [{status}]")
    
    # Save to file
    output_path = Path(__file__).resolve().parent / 'game-state.json'
    with output_path.open('w', encoding='utf-8') as f:
        json.dump(map_data, f, indent=2)
    
    print(f"\nSaved game state to {output_path}")
    return map_data

if __name__ == '__main__':
    main()
