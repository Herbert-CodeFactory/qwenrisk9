# Map design

The game has one world map. For the current milestone each Natural Earth admin-0 feature is one territory using its actual country or territory polygon, including multipolygons and islands; the old arbitrary subdivisions are not the current design. The map should support a large view, zoom, pan, ownership color and selection without confusing geographic coordinates, canvas coordinates and camera transforms.

Small countries and city states on the curated NPC-only list cannot be chosen by players. Other Natural Earth dependencies and disputed or indeterminate features are also non-playable for now; this is a provisional classification, not a political determination. See [Geography](assets/GEOGRAPHY.md) for the source, coverage and list. Future subdivisions should preserve country identities and recognizable borders.

The active root page uses Canvas with projected local geometry. Verify the served page and its actual map selection after zoom, pan, resize and expanded view. A passing test or API response does not constitute user visual acceptance or proof of a playable game.
