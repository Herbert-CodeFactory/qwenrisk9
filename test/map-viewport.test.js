const { createViewport, screenToWorld, zoomAt, panBy, pointInPolygon, backingSize, clientToCanvas } = require('../public/js/map-viewport');
const { fitProjectedBounds, projectedToScreen, screenToProjected } = require('../public/js/map-geometry');

test('legacy coordinates fit inside a widescreen viewport and remain selectable', () => {
  const fit = fitProjectedBounds([0, -700, 800, 0], 800, 450, 0);
  const center = projectedToScreen(fit, 400, -350);
  expect(center.x).toBeCloseTo(400);
  expect(center.y).toBeCloseTo(225);
  const point = projectedToScreen(fit, 200, -300);
  const back = screenToProjected(fit, point.x, point.y);
  expect(back.x).toBeCloseTo(200);
  expect(back.y).toBeCloseTo(-300);
  expect(pointInPolygon(back.x, -back.y, [[100, 200], [300, 200], [300, 400], [100, 400]])).toBe(true);
});

test('zoom preserves the world point under the cursor', () => {
  const view = createViewport(800, 700);
  const before = screenToWorld(view, 320, 220);
  zoomAt(view, 320, 220, 2);
  expect(screenToWorld(view, 320, 220)).toEqual(before);
  expect(view.scale).toBe(2);
});

test('panning and zoom clamping preserve usable coordinates', () => {
  const view = createViewport(800, 700);
  panBy(view, 30, -20);
  expect(screenToWorld(view, 30, -20)).toEqual({ x: 0, y: 0 });
  zoomAt(view, 0, 0, 1000);
  expect(view.scale).toBe(128);
  zoomAt(view, 0, 0, 0.000001);
  expect(view.scale).toBe(1);
});

test('deep zoom keeps the pointer anchored beyond the previous eight-times limit', () => {
  const view = createViewport(800, 450);
  panBy(view, 30, -20);
  const anchor = screenToWorld(view, 320, 220);
  zoomAt(view, 320, 220, 64);
  expect(view.scale).toBe(64);
  expect(screenToWorld(view, 320, 220).x).toBeCloseTo(anchor.x);
  expect(screenToWorld(view, 320, 220).y).toBeCloseTo(anchor.y);
  panBy(view, 120, -40);
  expect(screenToWorld(view, 440, 180).x).toBeCloseTo(anchor.x);
  expect(screenToWorld(view, 440, 180).y).toBeCloseTo(anchor.y);
});

test('a cropped full-viewport canvas can zoom out to its visible-width limit', () => {
  const view = createViewport(800, 450);
  view.minScale = 0.26;
  const anchor = screenToWorld(view, 400, 225);
  zoomAt(view, 400, 225, 0.01);
  expect(view.scale).toBe(0.26);
  expect(screenToWorld(view, 400, 225).x).toBeCloseTo(anchor.x);
  expect(screenToWorld(view, 400, 225).y).toBeCloseTo(anchor.y);
});

test('high-DPI backing resolution does not change logical click positions', () => {
  expect(backingSize(1200, 1050, 2)).toEqual({ width: 2400, height: 2100 });
  expect(backingSize(1200, 1050, 4)).toEqual({ width: 2400, height: 2100 });
  expect(clientToCanvas(613, 548, { left: 13, top: 23, width: 1200, height: 1050 }, 800, 700))
    .toEqual({ x: 400, y: 350 });
});

test('point selection uses the polygon, not an approximate center box', () => {
  const polygon = [[0, 0], [100, 0], [0, 100]];
  expect(pointInPolygon(10, 10, polygon)).toBe(true);
  expect(pointInPolygon(90, 90, polygon)).toBe(false);
});
