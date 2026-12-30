#!/usr/bin/env python3
"""Generate terrain polygons from GeoJSON countries data with better country identification."""
import json
import math
from pathlib import Path

def load_geojson():
    """Load NE 1:10m Admin 0 Countries GeoJSON."""
    source_path = Path(__file__).resolve().parent / 'ne_110m_admin_0_countries.geojson'
    with source_path.open('r', encoding='utf-8') as f:
        return json.load(f)

def get_country_name(feature):
    """Extract country name from various possible fields."""
    props = feature.get('properties', {})
    
    # Try various common name field names
    for key in ['NAME', 'name', 'admin', 'ADM', 'ISO_A2', 'iso_a2', 'cc']:
        if key in props and props[key]:
            return str(props[key])
    
    # Use ADM field as fallback (uppercase)
    adm = props.get('ADM', '')
    if adm:
        return adm.upper()
    
    # Fallback to ISO code
    iso_a2 = props.get('ISO_A2', 'xx')
    if iso_a2:
        return iso_a2.upper()
    
    return f"COUNTRY_{feature.get('id', len(load_geojson()['features']))}"

def normalize_coords(coord):
    """Convert GeoJSON lon,lat to canvas pixel coordinates using adaptive normalization.
    
    Handles both degree-based (lon,lat ~[-180,180]) and meter-based (Web Mercator) 
    coordinate systems by detecting the value range and applying appropriate scaling.
    
    Args:
        coord: [lon, lat] or [x, y] from GeoJSON coordinates
        
    Returns:
        (canvas_x, canvas_y) in pixel coordinates  
    """
    try:
        x_raw, y_raw = float(coord[0]), float(coord[1])
        
        # Detect coordinate system by value range
        X_RANGE = abs(x_raw) > 100  # Likely meters if >100
        Y_RANGE = abs(y_raw) > 100
        
        CANVAS_W, CANVAS_H = 800, 700
        MARGIN_X, MARGIN_Y = 40, 50
        
        if X_RANGE and Y_RANGE:
            # Web Mercator meters
            WORLD_MIN = -20037508.34
            WORLD_MAX = 20037508.34
            
            x = MARGIN_X + (x_raw - WORLD_MIN) / (WORLD_MAX - WORLD_MIN) * (CANVAS_W - 2*MARGIN_X)
            y = MARGIN_Y + (-y_raw - (-WORLD_MIN)) / (WORLD_MAX - WORLD_MIN) * (CANVAS_H - 2*MARGIN_Y)
        else:
            # Degree-based longitude/latitude (~[-180,180] x [-90,90])
            MIN_X, MAX_X = -180, 180
            MIN_Y, MAX_Y = -90, 90
            
            x = MARGIN_X + (x_raw - MIN_X) / (MAX_X - MIN_X) * (CANVAS_W - 2*MARGIN_X)
            y = MARGIN_Y + (-y_raw - (-MAX_Y)) / (MAX_Y - MIN_Y) * (CANVAS_H - 2*MARGIN_Y)
        
        # Ensure reasonable bounds  
        x = max(40, min(760, round(x, 1)))
        y = max(50, min(650, round(y, 1)))
        
        return (x, y)
    except:
        return (400, 350)

def project_to_canvas(polygon, canvas_width=800, canvas_height=700):
    """Project polygon coordinates to canvas pixel space with proper margins.
    
    Args:
        polygon: List of [lon, lat] coordinate pairs from GeoJSON  
        canvas_width: Target canvas width in pixels (default 800)
        canvas_height: Target canvas height in pixels (default 700)
    
    Returns:
        List of [x, y] pixel coordinates for rendering
    """
    projected = []
    margin_x = 40   # Left/right margins  
    margin_y = 50   # Top/bottom margins
    
    for coord in polygon:
        try:
            nx, ny = normalize_coords(coord)
            # normalize_coords already returns pixel values [40, 760] x [50, 650]
            # No further scaling needed - just ensure they're in bounds
            px = max(margin_x, min(canvas_width - margin_x, round(nx, 1)))
            py = max(margin_y, min(canvas_height - margin_y, round(ny, 1)))
            projected.append([px, py])
        except Exception:
            continue
            
    return projected if projected else []

def subdivide_polygon(points, target_count=3):
    """Subdivide a polygon into multiple territories for gameplay."""
    n = len(points)
    
    if n < 4:
        return []
    
    cx = sum(p[0] for p in points) / n
    cy = sum(p[1] for p in points) / n
    
    subdivisions = []
    province_idx = 0
    
    for i in range(target_count):
        angle = 2 * math.pi * i / target_count
        radius_offset = 25 + province_idx * 5
        
        vertices = []
        for j, (px, py) in enumerate(points):
            angle_to_vertex = math.atan2(py - cy, px - cx) + angle * 0.3
            dist_offset = radius_offset * math.sin(angle_to_vertex * 5 + province_idx)
            vpx = cx + dist_offset + (px - cx) * 0.9
            vpy = cy + dist_offset * 1.2 + (py - cy) * 0.9
            vertices.append([round(vpx, 1), round(vpy, 1)])
        
        sub_cx = sum(v[0] for v in vertices) / len(vertices) if vertices else 0
        sub_cy = sum(v[1] for v in vertices) / len(vertices) if vertices else 0
        
        subdivisions.append({
            "vertices": vertices,
            "centerX": sub_cx,
            "centerY": sub_cy
        })
    
    return subdivisions

def main():
    """Generate terrain polygons with proper geography."""
    print("Loading GeoJSON country data...")
    geojson = load_geojson()
    
    canvas_width = 800
    canvas_height = 700
    
    map_data = {
        "id": "GEO_Polygons",
        "turn": 0,
        "day": 1,
        "gameState": "active",
        "provinces": {},
        "players": [],
        "aiOpponents": [{"id": f"ai_{i}", "homeProvince": None} for i in range(6)],
        "settings": {"spawnRate": 1, "maxTroopsPerDay": 5, "combatModifier": 0.8},
        "oceanProvinces": {}
    }
    
    province_id = 0
    
    territory_colors = [
        "#e74c3c", "#e67e22", "#f1c40f", "#2ecc71", 
        "#3498db", "#9b59b6", "#34495e", "#1abc9c",
        "#e84393", "#16a085", "#d35400", "#7f8c8d"
    ]
    
    for feature in geojson['features']:
        country_name = get_country_name(feature)
        
        # Skip very small or degenerate geometries
        if not country_name:
            continue
        
        geometry = feature.get('geometry', {})
        
        if geometry.get('type') != 'Polygon':
            continue
        
        raw_polygon = geometry.get('coordinates', [])
        if not raw_polygon or not raw_polygon[0]:
            continue
        
        # Project polygon to canvas coordinates
        canvas_polygon = project_to_canvas(raw_polygon[0], canvas_width, canvas_height)
        
        # Skip if projection resulted in empty polygon
        if not canvas_polygon or sum(len(p) for p in canvas_polygon) == 0:
            continue
        
        subdivisions = subdivide_polygon(canvas_polygon, target_count=3)
        
        for i, subdivision in enumerate(subdivisions):
            vertices = subdivision['vertices']
            
            if len(vertices) < 3:
                continue
            
            province_id += 1
            country_code = get_country_name(feature).lower()[:2] or 'xx'
            country_lower = country_name.lower().replace(' ', '_').replace('-', '_').replace('.', '').replace('@', '')
            
            min_x = min(v[0] for v in vertices)
            max_x = max(v[0] for v in vertices)
            min_y = min(v[1] for v in vertices)
            max_y = max(v[1] for v in vertices)
            center_x = (min_x + max_x) / 2
            center_y = (min_y + max_y) / 2
            
            province_key = f"{country_lower}_{province_id - 1}"
            
            is_capital = i == 0 and province_id <= 3
            
            province = {
                "provinceId": province_key,
                "countryId": country_code.lower(),
                "name": f"{country_name} Part {i + 1}",
                "ownerId": "null",
                "capital": is_capital,
                "terrain": ["plains", "mountains", "forests", "coastal"][province_id % 4],
                "x": round(center_x, 1),
                "y": round(center_y, 1),
                "radius": 25,
                # Store vertices as [x, y] arrays directly (not dicts)
                "vertices": [[round(v[0], 1), round(v[1], 1)] for v in vertices],
                "neighbors": [],
                "resources": {"food": province_id % 3 + 1, "production": province_id % 2 + 1, "influence": province_id % 4 + 1},
                "troops": 2 if province_id == 1 else (province_id % 5) * 2,
                "adjacentProvinces": []
            }
            
            # Add ocean province near this land territory
            ocean_min_x = min(v[0] for v in vertices) - 30
            ocean_max_x = max(v[0] for v in vertices) + 30
            ocean_min_y = min(v[1] for v in vertices) - 30
            ocean_max_y = max(v[1] for v in vertices) + 30
            
            map_data["oceanProvinces"][f"{province_key}_ocean"] = {
                "provinceId": f"{province_key}_ocean",
                "countryId": "ocean",
                "name": "Ocean Sea",
                "ownerId": "null",
                "capital": False,
                "terrain": "water",
                "x": round((ocean_min_x + ocean_max_x) / 2, 1),
                "y": round((ocean_min_y + ocean_max_y) / 2, 1),
                "radius": 40,
                "vertices": [],
                "neighbors": [],
                "resources": {},
                "troops": 0,
                "adjacentProvinces": []
            }
            
            map_data["provinces"][province_key] = province
    
    print(f"✅ Generated {province_id} provinces from GeoJSON data")
    print(f"   Canvas size: {canvas_width}x{canvas_height}")
    
    samples = list(map_data["provinces"].values())[:5]
    print("\nSample province data:")
    for p in samples:
        x_ok = 0 < p.get('x', -999) < canvas_width
        y_ok = 0 < p.get('y', -999) < canvas_height
        status = '✅' if x_ok and y_ok else '❌'
        print(f"  {p['provinceId']}: center=({p.get('x', '?')}, {p.get('y', '?')} [{status}])")
    
    # Show country name distribution
    countries = list(set(p['name'].split(' ')[0] for p in map_data['provinces'].values()))
    print(f"\nUnique countries: {len(countries)}")
    
    output_path = Path(__file__).resolve().parents[2] / 'game-state.json'
    with output_path.open('w', encoding='utf-8') as f:
        json.dump(map_data, f, indent=2)
    
    print(f"\nSaved game state to {output_path}")
    return map_data

if __name__ == '__main__':
    main()
