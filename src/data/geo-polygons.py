#!/usr/bin/env python3
"""Generate terrain map assets using geographic approximations.

This script creates properly positioned territory polygons for a world map game.
Uses simplified convex hull shapes based on real geographic boundaries.
"""
import json
import math
from pathlib import Path
from collections import defaultdict

# Approximate corner coordinates of countries in canvas space (800x700)
# Using a standard world map projection centered view
country_shapes = {
    # North America - USA and Canada
    'usa': {
        'corners': [(50, 60), (370, 40), (390, 180), (60, 280)],
        'n_points': 3,
        'terrain': ['plains', 'forests', 'mountains']
    },
    'canada': {
        'corners': [(50, 40), (390, 30), (370, 120), (60, 80)],
        'n_points': 3,
        'terrain': ['forests', 'mountains', 'coastal']
    },
    # South America - Brazil and Argentina
    'brazil': {
        'corners': [(45, 260), (380, 300), (370, 550), (50, 550)],
        'n_points': 3,
        'terrain': ['plains', 'forests', 'mountains']
    },
    'argentina': {
        'corners': [(320, 480), (380, 580), (370, 620), (310, 500)],
        'n_points': 2,
        'terrain': ['plains', 'mountains', 'coastal']
    },
    # Europe - Germany, France, UK
    'germany': {
        'corners': [(390, 65), (480, 80), (470, 160), (395, 140)],
        'n_points': 3,
        'terrain': ['plains', 'forests', 'mountains']
    },
    'france': {
        'corners': [(385, 80), (460, 90), (450, 170), (380, 155)],
        'n_points': 2,
        'terrain': ['coastal', 'plains', 'mountains']
    },
    'united_kingdom': {
        'corners': [(395, 55), (460, 65), (455, 100), (390, 85)],
        'n_points': 2,
        'terrain': ['coastal', 'forests']
    },
    # Africa - Egypt, Nigeria, South Africa
    'egypt': {
        'corners': [(385, 210), (460, 220), (455, 270), (380, 290)],
        'n_points': 2,
        'terrain': ['desert', 'coastal', 'plains']
    },
    'nigeria': {
        'corners': [(385, 265), (470, 280), (460, 350), (390, 335)],
        'n_points': 2,
        'terrain': ['coastal', 'plains', 'forests']
    },
    'south_africa': {
        'corners': [(385, 420), (480, 450), (470, 490), (390, 460)],
        'n_points': 2,
        'terrain': ['coastal', 'plains', 'mountains']
    },
    # Asia - China, India, Japan
    'china': {
        'corners': [(560, 35), (740, 40), (720, 180), (565, 170)],
        'n_points': 4,
        'terrain': ['mountains', 'plains', 'coastal', 'desert']
    },
    'india': {
        'corners': [(560, 95), (710, 120), (680, 180), (565, 155)],
        'n_points': 3,
        'terrain': ['plains', 'forests', 'mountains']
    },
    'japan': {
        'corners': [(700, 45), (760, 55), (745, 95), (710, 80)],
        'n_points': 2,
        'terrain': ['coastal', 'mountains']
    },
    # Australia and Oceania
    'australia': {
        'corners': [(620, 480), (760, 530), (740, 570), (630, 515)],
        'n_points': 3,
        'terrain': ['desert', 'plains', 'coastal']
    },
    # Russia (spanning Europe and Asia)
    'russia_europe': {
        'corners': [(390, 45), (480, 60), (460, 130), (395, 110)],
        'n_points': 2,
        'terrain': ['forests', 'plains', 'mountains']
    },
    'russia_asia': {
        'corners': [(570, 25), (740, 35), (720, 110), (575, 95)],
        'n_points': 2,
        'terrain': ['forests', 'plains', 'arctic']
    },
}

CANVAS_WIDTH = 800
CANVAS_HEIGHT = 700


def create_convex_polygon(corners):
    """Create a convex-like polygon from corner points."""
    if not corners or len(corners) < 3:
        return None
        
    # Sort by x then y for consistent ordering
    sorted_corners = sorted(corners, key=lambda p: (p[0], p[1]))
    
    polygon = []
    prev_x, prev_y = sorted_corners[0]
    polygon.append([round(prev_x, 1), round(prev_y, 1)])
    
    for curr_x, curr_y in sorted_corners[1:]:
        # Skip very small segments
        if abs(curr_x - prev_x) > 2 or abs(curr_y - prev_y) > 2:
            polygon.append([round(prev_x, 1), round(prev_y, 1)])
            prev_x, prev_y = curr_x, curr_y
            
    # Close the polygon with final point
    if len(corners) >= 3:
        last_x, last_y = corners[-1]
        polygon.append([round(last_x, 1), round(last_y, 1)])
    
    return polygon if len(polygon) >= 3 else None


def create_subdivisions(base_polygon, n_subdivisions=2):
    """Subdivide a polygon into multiple territories."""
    if not base_polygon:
        return []
        
    vertices = [v[:] for v in base_polygon]  # Deep copy
    
    subdivisions = []
    num_vertices = len(vertices)
    
    # Calculate center of base polygon
    cx = sum(v[0] for v in vertices) / num_vertices
    cy = sum(v[1] for v in vertices) / num_vertices
    
    # Create regular radial divisions with slight irregularity
    angle_step = 2 * math.pi / n_subdivisions
    
    for i in range(n_subdivisions):
        offset_angle = (i / n_subdivisions) * angle_step
        
        sub_verts = []
        for j, v in enumerate(vertices):
            # Add irregular offset based on angle
            offset_x = math.sin(offset_angle + j * 0.8) * (CANVAS_WIDTH * 0.03)
            offset_y = math.cos(offset_angle + j * 0.6) * (CANVAS_HEIGHT * 0.025)
            sub_verts.append([round(v[0] + offset_x, 1), round(v[1] + offset_y, 1)])
        
        if len(sub_verts) >= 3:
            subdivisions.append(sub_verts)
            
    return subdivisions


def generate_map_assets():
    """Generate complete map assets with all territories."""
    
    output = {
        'id': 'GEO_Map_Assets',
        'version': '1.0',
        'type': 'static_assets',
        'provinces': {},
        'oceanProvinces': [],
        'metadata': {
            'projection': 'simplified_world_view',
            'bounds': {'x_min': 0, 'x_max': CANVAS_WIDTH, 'y_min': 0, 'y_max': CANVAS_HEIGHT},
            'generated_at': '2026-12-11'
        }
    }
    
    # Create territory definitions for each country
    territory_id = 0
    
    for country_name, shape in country_shapes.items():
        corners = shape['corners']
        n_points = shape['n_points']
        terrains = shape['terrain'] if isinstance(shape['terrain'], list) else [shape['terrain']]
        
        # Create base convex polygon
        base_polygon = create_convex_polygon(corners)
        
        if not base_polygon:
            continue
            
        # Calculate subdivision centers and generate vertices
        cx_base = sum(v[0] for v in base_polygon) / len(base_polygon)
        cy_base = sum(v[1] for v in base_polygon) / len(base_polygon)
        
        center_x = round(cx_base, 1)
        center_y = round(cy_base, 1)
        
        # Create subdivisions for multiple provinces per country
        subdivisions = create_subdivisions(base_polygon, n_points)
        
        if not subdivisions:
            continue
            
        # Generate province data for each subdivision
        for i, sub_verts in enumerate(subdivisions):
            terrain_type = terrains[i % len(terrains)] if i < len(terrains) else 'plains'
            
            prov_key = f"{country_name}_{territory_id}"
            center_x_sub = round(sum(v[0] for v in sub_verts) / len(sub_verts), 1)
            center_y_sub = round(sum(v[1] for v in sub_verts) / len(sub_verts), 1)
            
            output['provinces'][prov_key] = {
                'provinceId': prov_key,
                'countryId': country_name,
                'name': f'{country_name.title().replace("_", " ")} Part {i+1}',
                'ownerId': 'null',
                'capital': i == 0,
                'terrain': terrain_type,
                'x': center_x_sub,
                'y': center_y_sub,
                'radius': 25,
                'vertices': [[round(v[0], 1), round(v[1], 1)] for v in sub_verts],
                'neighbors': [],
                'resources': {
                    'food': (i + territory_id) % 3 + 1,
                    'production': (i + territory_id) % 2 + 1,
                    'influence': (i + territory_id) % 4 + 1
                },
                'troops': 2 if i == 0 else (i % 5) * 2,
                'adjacentProvinces': []
            }
            
            territory_id += 1
    
    # Generate ocean provinces (simplified - just around land masses)
    ocean_regions = {
        'north_pacific': {'x': 380, 'y': 350},
        'south_pacific': {'x': 460, 'y': 480},
        'atlantic': {'x': 190, 'y': 320},
        'indian': {'x': 640, 'y': 350},
        'arctic': {'x': 570, 'y': 80},
    }
    
    ocean_colors = ['#1a5f7a', '#2d6f8f', '#477fb3', '#618fc7', '#7fa1bf']
    
    for name, coords in ocean_regions.items():
        ox, oy = round(coords['x'], 1), round(coords['y'], 1)
        color = ocean_colors[0] if len(ocean_colors) > 0 else '#1a5f7a'
        
        output['oceanProvinces'].append({
            'provinceId': f'ocean_{name}',
            'countryId': 'ocean',
            'name': name.title().replace('_', ' '),
            'ownerId': 'null',
            'capital': False,
            'terrain': 'water',
            'x': ox,
            'y': oy,
            'radius': 40,
            'vertices': [],
            'neighbors': [],
            'resources': {},
            'troops': 0,
            'adjacentProvinces': []
        })
    
    output['oceanProvinces'] = output['oceanProvinces']
    
    print(f"✅ Generated {len(output['provinces'])} provinces and {len(output['oceanProvinces'])} ocean regions")
    print(f"   Canvas: {CANVAS_WIDTH}x{CANVAS_HEIGHT}")
    
    return output


if __name__ == '__main__':
    map_assets = generate_map_assets()
    
    # Save as standalone asset
    asset_path = Path(__file__).resolve().parents[2] / 'assets' / 'game-map.geojson'
    with asset_path.open('w', encoding='utf-8') as f:
        json.dump(map_assets, f, indent=2)
        
    print(f"\nSaved game map asset to {asset_path}")
