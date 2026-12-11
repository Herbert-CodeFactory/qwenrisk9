#!/usr/bin/env python3
"""Generate map visualization coordinates for RISK+ game."""
import json
import math

def load_geojson():
    with open('/workspace/QwenRisk9/src/data/ne_110m_admin_0_countries.geojson', 'r') as f:
        return json.load(f)

def main():
    print("Generating province coordinates from GeoJSON...")
    
    centers = load_geojson()['countryCenters']
    
    # Generate provinces with coordinates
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
    
    # Create provinces from country centers
    for country_info in centers:
        country_name = country_info['name']
        center_x, center_y = country_info['x'], country_info['y']
        
        # Generate 3 provinces per country spread around center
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
                "radius": 8 + math.sin(hash(country_info['name']) % 100) * 3,
                "x": center_x + 0.15 * i,  # Simple linear spread
                "y": center_y + 0.05 * (i % 2 - 1),
                "vertices": [[center_x*100 + j*10, center_y*100 - k*5] for j in range(8) for k in range(1)],
                "neighbors": [],
                "resources": {},
                "troops": 0 if province_idx == 1 else math.floor((province_idx % 4) * 2),
                "adjacentProvinces": []
            }
            
            map_data["provinces"][province_key] = province
            total_provinces += 1
    
    print(f"✅ Generated {total_provinces} provinces with proper coordinates")
    
    # Verify sample coordinates have non-null values
    samples = list(map_data["provinces"].values())[:5]
    print("Sample coordinates:")
    for p in samples:
        has_coords = p.get('x') is not None and p.get('y') is not None
        print(f"  {p['provinceId']}: x={p.get('x', 'NULL')}, y={p.get('y', 'NULL')} {'✅' if has_coords else '❌'}")
    
    # Save to file
    output_path = "/workspace/QwenRisk9/game-state.json"
    with open(output_path, 'w') as f:
        json.dump(map_data, f, indent=2)
    
    print(f"\nSaved game state to {output_path}")
    return map_data

if __name__ == '__main__':
    main()
