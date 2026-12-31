#!/usr/bin/env python3
"""
Generate map visualization data for FossRisk.
Reads GeoJSON and creates simple 2D projections for rendering.
"""
import json
import math
from pathlib import Path

def calculate_centerpoint(lat, lon):
    """Convert lat/lon to normalized 0-1 coordinates centered on a world map."""
    # Normalize: assume -180 to +180 longitude maps to canvas width
    x = (lon + 180) / 360.0
    y = (90 - lat) / 180.0  # Flip Y because canvas origin is top-left
    return x, y

def main():
    source_path = Path(__file__).resolve().parent / 'src' / 'data' / 'ne_110m_admin_0_countries.geojson'
    with source_path.open('r', encoding='utf-8') as f:
        geojson_data = json.load(f)
    
    countries = geojson_data
    
    print("GeoJSON Analysis:")
    print(f"  Features: {len(countries.get('features', []))}")
    print(f"  Country centers: {len(countries.get('countryCenters', {}))}")
    print(f"  BBox (bounds): {countries.get('bbox', 'N/A')}")
    
    if 'center' in countries:
        center = countries['center']
        print(f"  Center point: lat={center.get('lat')}, lon={center.get('lon')}")
    
    # Analyze first country for coordinate pattern
    if 'features' in countries and len(countries['features']) > 0:
        first_feat = countries['features'][0]
        geom = first_feat.get('geometry', {})
        
        coords = {}
        if geom.get('type') == 'Polygon':
            # Use bbox min/max for approximate bounding box
            bbox = geojson_data.get('bbox', [])
            if len(bbox) >= 2:
                center_x, center_y = calculate_centerpoint(
                    (bbox[1] + bbox[3]) / 2,
                    (bbox[0] + bbox[2]) / 2
                )
                print(f"\nEstimated canvas center (normalized): x={center_x:.4f}, y={center_y:.4f}")
                
                # Calculate scaling factors to fit bounds of GeoJSON into canvas
                bbox = geojson_data.get('bbox')
                if len(bbox) == 4:
                    lon_range = bbox[2] - bbox[0]  # min_lon to max_lon
                    lat_range = bbox[3] - bbox[1]  # min_lat to max_lat
                    
                    # Map bounds to canvas dimensions (800x700)
                    lon_per_unit = 800 / lon_range if lon_range else 1
                    lat_per_unit = 700 / lat_range if lat_range else 1
                    
                    print(f"\nProjection factors:")
                    print(f"  Lon range: {lon_range:.2f}° → 800px")
                    print(f"  Lat range: {lat_range:.2f}° → 700px")
                    
                    # Sample a few country centers to verify distribution
                    for i, (name, center_info) in enumerate(countries.get('countryCenters', {}).items()):
                        if i < 3:  # Just show first 3 for brevity
                            lat = center_info.get('lat')
                            lon = center_info.get('lon')
                            cx, cy = calculate_centerpoint(lat, lon)
                            print(f"  {name}: lat={lat}, lon={lon} → x={cx:.4f}, y={cy:.4f}")

if __name__ == '__main__':
    main()
