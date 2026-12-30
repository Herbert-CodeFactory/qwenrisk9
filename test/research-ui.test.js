const fs = require('fs');
const path = require('path');
const ResearchUI = require('../public/js/research-ui');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

function makeDocument() {
  const document = {
    createElement(tagName) {
      return {
        tagName, ownerDocument: document, children: [], attributes: {}, listeners: {},
        appendChild(child) { this.children.push(child); return child; },
        replaceChildren(...children) { this.children = children; },
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(name, callback) { this.listeners[name] = callback; }
      };
    }
  };
  return document;
}

function findElement(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children || []) {
    const found = findElement(child, predicate);
    if (found) return found;
  }
  return null;
}

test('formats game-time research durations for the catalog', () => {
  expect(ResearchUI.formatDuration(60_000)).toBe('1 game minute');
  expect(ResearchUI.formatDuration(24 * 60 * 60_000)).toBe('24 game hours');
});

test('formats live research countdowns without exposing raw millisecond values', () => {
  expect(ResearchUI.formatCountdown(60_000)).toBe('1m 0s');
  expect(ResearchUI.formatCountdown(24 * 60 * 60_000)).toBe('24h 0m 0s');
});

test('groups every catalog technology under ascending research tiers', async () => {
  const document = makeDocument();
  const root = document.createElement('div');
  const note = document.createElement('p');
  const payload = {
    currentDay: 3,
    technologies: [
      { id: 'fighter-jet-l2', name: 'Fighter Jet L2', level: 2, cost: {}, prerequisites: [] },
      { id: 'motorized-infantry-l1', name: 'Motorized Infantry L1', level: 1, cost: {}, prerequisites: [] },
      { id: 'tank-l1', name: 'Tank L1', level: 1, cost: {}, prerequisites: [] }
    ],
    active: [], completed: []
  };
  const ui = ResearchUI.create({
    root, note, fetch: async () => ({ ok: true, json: async () => payload }),
    getToken: () => 'test-session', getPlayer: () => ({ cash: 0, stockpile: {} }),
    setIntervalImpl: () => 1, clearIntervalImpl: () => {}
  });

  await ui.open();

  const tiers = root.children[0].children;
  expect(tiers.map(tier => tier.children[0].textContent)).toEqual(['Tier 1', 'Tier 2']);
  expect(tiers[0].children[1].children.map(card => card.children[0].children[0].textContent))
    .toEqual(['Motorized Infantry L1', 'Tank L1']);
  expect(tiers[1].children[1].children.map(card => card.children[0].children[0].textContent))
    .toEqual(['Fighter Jet L2']);
});

test('reports research availability from day, prerequisites, and resources', () => {
  const technology = {
    id: 'tank-l1',
    cost: { credits: 5000, components: 1000 },
    earliestDay: 3,
    prerequisites: ['motorized-infantry-l1']
  };
  const player = { cash: 6000, stockpile: { components: 1200 } };

  expect(ResearchUI.getTechnologyState(technology, { currentDay: 2, player })).toMatchObject({
    status: 'locked', canStart: false, reason: 'Available from Day 3'
  });
  expect(ResearchUI.getTechnologyState(technology, { currentDay: 3, player })).toMatchObject({
    status: 'locked', canStart: false, reason: 'Complete Motorized Infantry L1 first'
  });
  expect(ResearchUI.getTechnologyState(technology, {
    currentDay: 3, completedTechnologyIds: ['motorized-infantry-l1'], player: { cash: 100, stockpile: { components: 1200 } }
  })).toMatchObject({ status: 'unaffordable', canStart: false, reason: 'Insufficient Credits' });
  expect(ResearchUI.getTechnologyState(technology, {
    currentDay: 3, completedTechnologyIds: ['motorized-infantry-l1'], player
  })).toMatchObject({ status: 'available', canStart: true, reason: '' });
});

test('keeps completed and active research non-startable', () => {
  const technology = { id: 'motorized-infantry-l1', cost: {}, prerequisites: [], earliestDay: null };
  const options = { currentDay: 1, player: { cash: 0, stockpile: {} } };

  expect(ResearchUI.getTechnologyState(technology, {
    ...options, completedTechnologyIds: [technology.id]
  })).toMatchObject({ status: 'completed', canStart: false });
  expect(ResearchUI.getTechnologyState(technology, {
    ...options, activeTechnologyIds: [technology.id]
  })).toMatchObject({ status: 'researching', canStart: false });
});

test('starts affordable research with the session and refreshes it as active', async () => {
  const document = makeDocument();
  const root = document.createElement('div');
  const note = document.createElement('p');
  const technology = {
    id: 'motorized-infantry-l1', name: 'Motorized Infantry L1',
    cost: { credits: 1000, components: 50, manpower: 2500 },
    durationGameMs: 60_000, earliestDay: null, prerequisites: [], provisionalCost: true
  };
  const payload = { currentDay: 1, technologies: [technology], active: [], completed: [] };
  const calls = [];
  const fetch = jest.fn(async (url, options) => {
    calls.push({ url, options });
    if (url === '/api/actions/research') {
      payload.active = [{ technologyId: technology.id, startedAt: 1000, readyAt: 61000, cost: technology.cost }];
      return { ok: true, json: async () => ({ success: true }) };
    }
    return { ok: true, json: async () => payload };
  });
  const ui = ResearchUI.create({
    root, note, fetch, getToken: () => 'test-session',
    getPlayer: () => ({ cash: 2000, stockpile: { components: 100, manpower: 3000 } }),
    getNow: () => 1000, setIntervalImpl: () => 1, clearIntervalImpl: () => {}
  });

  await ui.open();
  const startButton = findElement(root, item => item.className === 'research-start');
  expect(startButton.disabled).toBe(false);
  await startButton.listeners.click();

  expect(calls.map(call => call.url)).toEqual([
    '/api/research', '/api/actions/research', '/api/research'
  ]);
  expect(calls[1].options.headers.Authorization).toBe('Bearer test-session');
  expect(JSON.parse(calls[1].options.body)).toEqual({ technologyId: technology.id });
  expect(findElement(root, item => item.className === 'research-status').textContent).toBe('In progress');
  expect(findElement(root, item => item.className === 'research-provisional').textContent).toBe('Provisional costs');
});

test('keeps a server rejection visible after refreshing the research catalog', async () => {
  const document = makeDocument();
  const root = document.createElement('div');
  const note = document.createElement('p');
  const payload = { currentDay: 1, technologies: [{
    id: 'motorized-infantry-l1', name: 'Motorized Infantry L1', cost: {},
    durationGameMs: 60_000, earliestDay: null, prerequisites: []
  }], active: [], completed: [] };
  const fetch = async url => url === '/api/actions/research'
    ? { ok: false, status: 400, json: async () => ({ error: 'Research order rejected' }) }
    : { ok: true, json: async () => payload };
  const ui = ResearchUI.create({
    root, note, fetch, getToken: () => 'test-session',
    getPlayer: () => ({ cash: 1000, stockpile: {} }),
    getNow: () => 1000, setIntervalImpl: () => 1, clearIntervalImpl: () => {}
  });

  await ui.open();
  await findElement(root, item => item.className === 'research-start').listeners.click();

  expect(note.textContent).toBe('Research order rejected');
});

test('does not render a late research response after the panel closes', async () => {
  const document = makeDocument();
  const root = document.createElement('div');
  const note = document.createElement('p');
  const payload = { currentDay: 1, technologies: [], active: [], completed: [] };
  let resolveResponse;
  const fetch = () => new Promise(resolve => { resolveResponse = resolve; });
  const ui = ResearchUI.create({
    root, note, fetch, getToken: () => 'test-session',
    getPlayer: () => ({ cash: 0, stockpile: {} }),
    setIntervalImpl: () => 1, clearIntervalImpl: () => {}
  });

  const pending = ui.open();
  ui.close();
  resolveResponse({ ok: true, json: async () => payload });
  await pending;

  expect(root.children).toEqual([]);
});

test('does not overwrite another panel with a late research error', async () => {
  const document = makeDocument();
  const root = document.createElement('div');
  const note = document.createElement('p');
  const payload = { currentDay: 1, technologies: [{
    id: 'motorized-infantry-l1', name: 'Motorized Infantry L1', cost: {},
    durationGameMs: 60_000, earliestDay: null, prerequisites: []
  }], active: [], completed: [] };
  let researchReads = 0;
  let resolveRefresh;
  const fetch = url => {
    if (url === '/api/actions/research') {
      return Promise.resolve({ ok: false, status: 400, json: async () => ({ error: 'Research order rejected' }) });
    }
    researchReads += 1;
    if (researchReads === 1) return Promise.resolve({ ok: true, json: async () => payload });
    return new Promise(resolve => { resolveRefresh = resolve; });
  };
  const ui = ResearchUI.create({
    root, note, fetch, getToken: () => 'test-session',
    getPlayer: () => ({ cash: 1000, stockpile: {} }),
    setIntervalImpl: () => 1, clearIntervalImpl: () => {}
  });

  await ui.open();
  const pendingStart = findElement(root, item => item.className === 'research-start').listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  ui.close();
  note.textContent = 'Other panel';
  resolveRefresh({ ok: true, json: async () => payload });
  await pendingStart;

  expect(note.textContent).toBe('Other panel');
});

test('adds a research entry point and loads its client module', () => {
  expect(html).toContain('id="researchBtn"');
  expect(html).toContain('<script src="/public/js/research-ui.js"></script>');
});
