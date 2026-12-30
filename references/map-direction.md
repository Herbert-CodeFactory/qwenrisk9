# What should define the game map?

**Recommendation: keep the terrain, author the routes.** Stockholm should look like Stockholm, but whether an army can cross to Turku should be a deliberate rule, not an accident of shoreline resolution. Keep the approved LC100/ETOPO tiles as a replaceable visual background. Treat the province graph, city locations, crossing points and movement costs as the game world. An artist should be able to replace a tile without invalidating a single order.

## What the reference supports

For this game, make each junction and its cost easy to inspect while keeping the city and province individually selectable. This assessment uses public screenshots, not access to another game's implementation.

I reviewed the first three screenshots in [Dorado Games’ Steam gallery for the Conflict of Nations reference](https://store.steampowered.com/app/784950/Conflict_of_Nations_World_War_3/). Over northern Germany, the country outline is stronger than internal lines; vehicles and flags read at a much larger scale than streets. The naval scene uses range circles and order lines against quieter water. Over Korea, ownership color, attack paths and the resource strip remain distinct from the ground texture. These images show visual hierarchy, **not** how their map was authored, what engine they use or whether the underlying artwork uses real-world layers. The useful lesson is how clearly a player can read a decision, not a particular graphics pipeline.

## Alternatives

- A literal map with every road and water feature makes simulation dependent on source scale, creates incidental choke points and burdens the browser with detail that rarely changes orders.
- A wholly hand-painted world lets us exaggerate small islands and passes. It would also require realigning shorelines, masks, borders, hit tests, distance anchors and terrain at every zoom. That cost is difficult to justify while movement rules are still evolving.
- A hybrid preserves recognizable regions and supports original city, fort and unit artwork. Compile physical features into a small movement graph offline, then tune the exceptions. Keep diplomatic color and route lines independent of relief. Make military structures legible with original silhouettes at local zoom, rather than baking mutable structures into the atlas.

## Current experiment

Nine cities per playable nation remain the production centers. Rural nodes add maneuver space without multiplying city income. Countries open at 22× rather than 15×; maximum zoom is 192× rather than 128×. This increases screen space, not distances or borders. The route filter is off by default. It shows possible land links, not guaranteed clearance: enemy units can still intercept. Amber links take 50% longer. Named sea passages remain dotted even with the route filter off.

The builder removes 143 links across lakes where a domestic detour exists and flags 1,062 slower crossings. Routes still minimize hops, not travel time: use Shift orders to choose a detour. The straight links are not roads. Narrow channels, mountain passes and individual river bridges are not comprehensively modeled. A geometry-only partition may assign disconnected fragments to the same node. Öland, Gotland and Sicily are deliberately handled separately. See [geography and generation](../assets/GEOGRAPHY.md).

## Loading and next decision

Preload district geometry, reuse compressed static JSON, compress public district snapshots and return just a timestamp with HTTP 204 on matching polls. Do not cache authentication responses. The underlying atlas is unchanged. Measure cold navigation, response bytes, time to usable controls and pan costs separately; reduced transfer does not prove a faster frame.

In disposable Chromium sessions on this branch the district file and first game snapshot went from 4,774,302 + 1,093,132 bytes to 2,063,907 + 143,221 bytes (62.4% less). This excludes tile images and other requests. Local startup timings varied and did not demonstrate a consistent speedup. Profile polygon preparation before adding more source layers.

Next test a curated Baltic corridor against this generated board. Compare time to identify the two Åland legs, select Öland without hitting water, recognize isolated Gotland and explain a blocked move. Tune nodes and marker spacing before redrawing coastlines. Consider a stylized regional inset only if individual islands still fail selection at practical zoom. Keep city and rural upgrade menus separate, reusing construction timing and capture rules when rural types are defined.
