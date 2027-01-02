# Initial-load performance measurement

Generated: 2027-01-02T05:18:35.638Z
Candidate: http://127.0.0.1:40841
Runs/profile: 3
Browser viewport: 780x380 @ 1x
Post-ready-or-timeout settle window: 1000 ms

FCP is browser Paint Timing. `readyProxyMs` is navigation-relative time until the existing map fit, game state and canvas are all available; it is an app-ready proxy, not standards-defined TTI. `intervalTbtProxyMs` sums long-task blocking portions (duration - 50 ms) with task starts from FCP through map-ready or the 60-second observation cutoff when not ready; it is not Lighthouse TBT.

Percentiles use nearest-rank; runs are independent navigations with browser cache disabled.

## fast (0 ms RTT emulation, unlimited down)

Map-ready proxy reached in 3/3 runs; remaining runs are right-censored at the 60,000 ms deadline.

| Metric | Median | p75 | n |
|---|---:|---:|---:|
| fcpMs | 96 | 3356 | 3 |
| domContentLoadedMs | 110.6 | 3383.7 | 3 |
| loadEventMs | 112.4 | 3385.1 | 3 |
| documentResponseStartMs | 8.4 | 35.3 | 3 |
| documentTransferBytes | 119202 | 119202 | 3 |
| readyProxyMs | 14292.1 | 17934.7 | 3 |
| intervalTbtProxyMs | 13132 | 13362 | 3 |

Provisional baseline guardrail (measured p75 reference; not a pass/fail target): FCP 3356 ms; DCL 3383.7 ms; map-ready 17934.7 ms; interval TBT proxy 13362 ms; document 119202 B; Resource Timing transferSize sum 81096462 B.

### Direct loopback server samples (unshaped Node HTTP; separate from browser network emulation)

| Route | TTFB median/p75 (ms) | Complete median/p75 (ms) | Bytes median/p75 |
|---|---:|---:|---:|
| / | 1.3/1.97 | 1.56/2.16 | 118902/118902 |
| /api/game | 32.77/35.96 | 33.92/38.78 | 1784527/1784527 |

### Resource Timing transfer breakdown (median transferSize for observed entry; see CDP cutoff records below)

| Resource | Entries | Transferred bytes | Encoded body bytes | Duration ms |
|---|---:|---:|---:|---:|
| `/assets/provinces-8857.json` | 3 | 73354861 | 73354561 | 1166.9 |
| `/assets/natural-earth-50m-countries.geojson` | 3 | 3083790 | 3083490 | 71.1 |
| `/assets/terrain/relief-2048.png` | 3 | 1769348 | 1769048 | 18 |
| `/assets/terrain/natural-earth-4096.jpg` | 3 | 845714 | 845414 | 27.4 |
| `/assets/sea-zones.json` | 3 | 702073 | 701773 | 42.3 |
| `/assets/terrain/relief-1024.png` | 3 | 529601 | 529301 | 8.8 |
| `/assets/terrain/lc100/overview.webp` | 3 | 210156 | 209856 | 5.1 |
| `/assets/terrain/shelves.webp` | 3 | 153010 | 152710 | 6.4 |
| `/assets/terrain/tiles/manifest.json` | 3 | 40389 | 40089 | 5.4 |
| `/public/js/night-atlas.js` | 3 | 35595 | 35295 | 62.3 |
| `/public/css/command-hud.css` | 3 | 18099 | 17799 | 47.1 |
| `/public/data/country-identity.json` | 3 | 14099 | 13799 | 4.7 |
| `/public/css/command-ui.css` | 3 | 12265 | 11965 | 46.5 |
| `/public/js/research-ui.js` | 3 | 11183 | 10883 | 72.4 |
| `/public/js/terrain-tiles.js` | 3 | 9320 | 9020 | 54.4 |
| `/public/js/unit-markers.js` | 3 | 8884 | 8584 | 69.5 |
| `/assets/terrain/lc100/coverage.json` | 3 | 8879 | 8579 | 3 |
| `/public/js/map-display.js` | 3 | 7253 | 6953 | 54.6 |
| `/public/js/sea-passages.js` | 3 | 5026 | 4726 | 69.6 |
| `/public/js/session-recovery.js` | 3 | 4654 | 4354 | 63.4 |
| `/public/js/terrain-relief.js` | 3 | 4333 | 4033 | 54.6 |
| `/public/js/map-geometry.js` | 3 | 3808 | 3508 | 48.8 |
| `/public/js/unit-routing.js` | 3 | 3789 | 3489 | 68.7 |
| `/public/js/waterways.js` | 3 | 3738 | 3438 | 57 |
| `/public/js/recruit-client.js` | 3 | 2733 | 2433 | 61 |
| `/public/js/country-identity.js` | 3 | 2655 | 2355 | 53.8 |
| `/public/js/unit-capabilities.js` | 3 | 2647 | 2347 | 68.3 |
| `/public/js/infantry-model.js` | 3 | 2253 | 1953 | 68.1 |
| `/public/js/map-viewport.js` | 3 | 2188 | 1888 | 48.4 |
| `/public/js/movement-eta.js` | 3 | 2048 | 1748 | 72.2 |
| `/public/js/sea-zones.js` | 3 | 1837 | 1537 | 61.5 |
| `/public/js/tech-groups.js` | 3 | 1516 | 1216 | 53.6 |
| `/public/js/state-version.js` | 3 | 1086 | 786 | 61 |
| `/public/js/map-depth.js` | 3 | 896 | 596 | 48.6 |
| `/public/js/city-population.js` | 3 | 891 | 591 | 57.8 |
| `/assets/terrain/metadata.json` | 3 | 777 | 477 | 24.6 |
| `/api/game` | 13 | 300 | 0 | 3.4 |

### Requests in flight or interrupted at cutoff (CDP received bytes)

| Resource | Requests | Body bytes received median/p75 | Encoded bytes received median/p75 | CDP failures |
|---|---:|---:|---:|---:|
| `/api/game` | 1 | 0/0 | 0/0 | 0 |
| `/assets/terrain/tiles/manifest.json` | 2 | 0/0 | 0/0 | 2 |

The client's normal unchanged-state poll returned HTTP 204 11 times. The source route deliberately returns 204 with no body for an unchanged version; these entries have Resource Timing responseEnd but Chromium CDP reports net::ERR_ABORTED without loadingFinished. They are retained in raw JSON but excluded from the interrupted-resource table and are not treated as application errors.

## typical (150 ms RTT emulation, 1.6 Mbps down)

Map-ready proxy reached in 0/3 runs; remaining runs are right-censored at the 60,000 ms deadline.

| Metric | Median | p75 | n |
|---|---:|---:|---:|
| fcpMs | 784 | 796 | 3 |
| domContentLoadedMs | 2121.5 | 2137 | 3 |
| loadEventMs | 14679.7 | 14683 | 3 |
| documentResponseStartMs | 4.7 | 8.6 | 3 |
| documentTransferBytes | 119202 | 119202 | 3 |
| readyProxyMs | n/a | n/a | 0 |
| intervalTbtProxyMs | 12 | 18 | 3 |

Provisional baseline guardrail (measured p75 reference; not a pass/fail target): FCP 796 ms; DCL 2137 ms; map-ready not established; interval TBT proxy n/a ms; document 119202 B; Resource Timing transferSize sum n/a B.

### Direct loopback server samples (unshaped Node HTTP; separate from browser network emulation)

| Route | TTFB median/p75 (ms) | Complete median/p75 (ms) | Bytes median/p75 |
|---|---:|---:|---:|
| / | 1.01/1.42 | 1.09/1.51 | 118902/118902 |
| /api/game | 26.5/32.4 | 28.04/35.81 | 1784527/1784527 |

### Resource Timing transfer breakdown (median transferSize for observed entry; see CDP cutoff records below)

| Resource | Entries | Transferred bytes | Encoded body bytes | Duration ms |
|---|---:|---:|---:|---:|
| `/assets/natural-earth-50m-countries.geojson` | 3 | 3083790 | 3083490 | 34182.1 |
| `/assets/terrain/natural-earth-4096.jpg` | 3 | 845714 | 845414 | 13917.5 |
| `/public/js/night-atlas.js` | 3 | 35595 | 35295 | 1619.6 |
| `/public/css/command-hud.css` | 3 | 18099 | 17799 | 577.2 |
| `/public/data/country-identity.json` | 3 | 14099 | 13799 | 441.3 |
| `/public/css/command-ui.css` | 3 | 12265 | 11965 | 449.8 |
| `/public/js/research-ui.js` | 3 | 11183 | 10883 | 1874.5 |
| `/public/js/terrain-tiles.js` | 3 | 9320 | 9020 | 741.4 |
| `/public/js/unit-markers.js` | 3 | 8884 | 8584 | 1528.9 |
| `/public/js/map-display.js` | 3 | 7253 | 6953 | 817.2 |
| `/public/js/sea-passages.js` | 3 | 5026 | 4726 | 1566.7 |
| `/public/js/session-recovery.js` | 3 | 4654 | 4354 | 1282 |
| `/public/js/terrain-relief.js` | 3 | 4333 | 4033 | 516.1 |
| `/public/js/map-geometry.js` | 3 | 3808 | 3508 | 276.7 |
| `/public/js/unit-routing.js` | 3 | 3789 | 3489 | 1732.4 |
| `/public/js/waterways.js` | 3 | 3738 | 3438 | 959.5 |
| `/public/js/recruit-client.js` | 3 | 2733 | 2433 | 1034.5 |
| `/public/js/country-identity.js` | 3 | 2655 | 2355 | 727.2 |
| `/public/js/unit-capabilities.js` | 3 | 2647 | 2347 | 1521.8 |
| `/public/js/infantry-model.js` | 3 | 2253 | 1953 | 1252.4 |
| `/public/js/map-viewport.js` | 3 | 2188 | 1888 | 231.9 |
| `/public/js/movement-eta.js` | 3 | 2048 | 1748 | 1717.2 |
| `/public/js/sea-zones.js` | 3 | 1837 | 1537 | 1170 |
| `/public/js/tech-groups.js` | 3 | 1516 | 1216 | 622.1 |
| `/public/js/state-version.js` | 3 | 1086 | 786 | 989.9 |
| `/public/js/map-depth.js` | 3 | 896 | 596 | 419.4 |
| `/public/js/city-population.js` | 3 | 891 | 591 | 802.4 |
| `/assets/provinces-8857.json` | 3 | 300 | 0 | 61089.6 |
| `/api/game` | 171 | 300 | 0 | 168.2 |

### Requests in flight or interrupted at cutoff (CDP received bytes)

| Resource | Requests | Body bytes received median/p75 | Encoded bytes received median/p75 | CDP failures |
|---|---:|---:|---:|---:|
| `/assets/provinces-8857.json` | 3 | 21949462/21950743 | 7669887/7670303 | 3 |
| `/api/game` | 3 | 0/0 | 0/0 | 3 |

The client's normal unchanged-state poll returned HTTP 204 166 times. The source route deliberately returns 204 with no body for an unchanged version; these entries have Resource Timing responseEnd but Chromium CDP reports net::ERR_ABORTED without loadingFinished. They are retained in raw JSON but excluded from the interrupted-resource table and are not treated as application errors.

## slow (400 ms RTT emulation, 0.4 Mbps down)

Map-ready proxy reached in 0/3 runs; remaining runs are right-censored at the 60,000 ms deadline.

| Metric | Median | p75 | n |
|---|---:|---:|---:|
| fcpMs | 2716 | 2732 | 3 |
| domContentLoadedMs | 8537.5 | 8604 | 3 |
| loadEventMs | 58708.8 | 58716.2 | 3 |
| documentResponseStartMs | 3.4 | 4.6 | 3 |
| documentTransferBytes | 119202 | 119202 | 3 |
| readyProxyMs | n/a | n/a | 0 |
| intervalTbtProxyMs | 0 | 0 | 3 |

Provisional baseline guardrail (measured p75 reference; not a pass/fail target): FCP 2732 ms; DCL 8604 ms; map-ready not established; interval TBT proxy n/a ms; document 119202 B; Resource Timing transferSize sum n/a B.

### Direct loopback server samples (unshaped Node HTTP; separate from browser network emulation)

| Route | TTFB median/p75 (ms) | Complete median/p75 (ms) | Bytes median/p75 |
|---|---:|---:|---:|
| / | 1.4/2.19 | 1.54/2.34 | 118902/118902 |
| /api/game | 28.84/35.13 | 29.72/35.83 | 1784527/1784527 |

### Resource Timing transfer breakdown (median transferSize for observed entry; see CDP cutoff records below)

| Resource | Entries | Transferred bytes | Encoded body bytes | Duration ms |
|---|---:|---:|---:|---:|
| `/assets/terrain/natural-earth-4096.jpg` | 3 | 845714 | 845414 | 56008.1 |
| `/public/js/night-atlas.js` | 3 | 35595 | 35295 | 6059.6 |
| `/public/css/command-hud.css` | 3 | 18099 | 17799 | 2189.4 |
| `/public/data/country-identity.json` | 3 | 14099 | 13799 | 1619.8 |
| `/public/css/command-ui.css` | 3 | 12265 | 11965 | 1619.1 |
| `/public/js/research-ui.js` | 3 | 11183 | 10883 | 6598.3 |
| `/public/js/terrain-tiles.js` | 3 | 9320 | 9020 | 2548.7 |
| `/public/js/unit-markers.js` | 3 | 8884 | 8584 | 5039.2 |
| `/public/js/map-display.js` | 3 | 7253 | 6953 | 2909.8 |
| `/public/js/sea-passages.js` | 3 | 5026 | 4726 | 5159.1 |
| `/public/js/session-recovery.js` | 3 | 4654 | 4354 | 4110 |
| `/public/js/terrain-relief.js` | 3 | 4333 | 4033 | 1678.6 |
| `/public/js/map-geometry.js` | 3 | 3808 | 3508 | 899.7 |
| `/public/js/unit-routing.js` | 3 | 3789 | 3489 | 5818.4 |
| `/public/js/waterways.js` | 3 | 3738 | 3438 | 3060.1 |
| `/public/js/recruit-client.js` | 3 | 2733 | 2433 | 3539.7 |
| `/public/js/country-identity.js` | 3 | 2655 | 2355 | 2310.1 |
| `/public/js/unit-capabilities.js` | 3 | 2647 | 2347 | 4978.6 |
| `/public/js/infantry-model.js` | 3 | 2253 | 1953 | 4229.4 |
| `/public/js/map-viewport.js` | 3 | 2188 | 1888 | 719.5 |
| `/public/js/movement-eta.js` | 3 | 2048 | 1748 | 5759.6 |
| `/public/js/sea-zones.js` | 3 | 1837 | 1537 | 3749.4 |
| `/public/js/tech-groups.js` | 3 | 1516 | 1216 | 2069.7 |
| `/public/js/state-version.js` | 3 | 1086 | 786 | 3150.1 |
| `/public/js/map-depth.js` | 3 | 896 | 596 | 1259.5 |
| `/public/js/city-population.js` | 3 | 891 | 591 | 2609.7 |
| `/assets/provinces-8857.json` | 3 | 300 | 0 | 61001.3 |
| `/api/game` | 117 | 300 | 0 | 503.9 |
| `/assets/natural-earth-50m-countries.geojson` | 3 | 300 | 0 | 38436.8 |

### Requests in flight or interrupted at cutoff (CDP received bytes)

| Resource | Requests | Body bytes received median/p75 | Encoded bytes received median/p75 | CDP failures |
|---|---:|---:|---:|---:|
| `/assets/provinces-8857.json` | 3 | 2809597/2812950 | 979647/981147 | 3 |
| `/assets/natural-earth-50m-countries.geojson` | 3 | 630476/630476 | 628976/628976 | 3 |
| `/api/game` | 2 | 0/0 | 0/0 | 0 |

The client's normal unchanged-state poll returned HTTP 204 114 times. The source route deliberately returns 204 with no body for an unchanged version; these entries have Resource Timing responseEnd but Chromium CDP reports net::ERR_ABORTED without loadingFinished. They are retained in raw JSON but excluded from the interrupted-resource table and are not treated as application errors.

## Interpretation and limitations

- The raw JSON artifact retains each run's observed post-load Resource Timing entries and CDP request/response/data/finish/failure records, including in-flight request progress at the cutoff. Resource Timing transferSize can reflect a truncated response; consult CDP received-byte progress for in-flight assets.
- Ongoing polling means there is no natural network-idle point. Capture ends after map-ready or the 60-second readiness deadline, followed by the configured settle delay and a 100 ms CDP terminal-event flush. Resource Timing entries can be partial; the raw CDP records retain request completion/failure evidence.
- Browser profile throttling is CDP network emulation, not real mobile carrier routing. Server-response samples are deliberately unshaped local HTTP measurements.
- TBT/TTI are unavailable as standards-defined values. The reported long-task sum is an explicit app-ready interval proxy; no metric is called a pass.
- Do not tune production from one benchmark run; use repeated comparisons with the same browser build and host conditions.
