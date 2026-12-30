(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ResearchUI = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';

  const RESOURCE_NAMES = Object.freeze({
    credits: 'Credits', components: 'Components', manpower: 'Manpower',
    electronics: 'Electronics', fuel: 'Fuel'
  });
  const TECHNOLOGY_NAMES = Object.freeze({
    'motorized-infantry-l1': 'Motorized Infantry L1',
    'fighter-jet-l1': 'Fighter Jet L1',
    'tank-l1': 'Tank L1'
  });

  function formatDuration(durationGameMs) {
    if (!Number.isFinite(durationGameMs) || durationGameMs <= 0) return 'Unknown duration';
    if (durationGameMs % 86_400_000 === 0) {
      const days = durationGameMs / 86_400_000;
      return `${days * 24} game hours`;
    }
    if (durationGameMs % 3_600_000 === 0) return `${durationGameMs / 3_600_000} game hours`;
    if (durationGameMs % 60_000 === 0) {
      const minutes = durationGameMs / 60_000;
      return `${minutes} game minute${minutes === 1 ? '' : 's'}`;
    }
    return `${Math.ceil(durationGameMs / 1000)} game seconds`;
  }

  function formatCountdown(remainingMs) {
    const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const rest = seconds % 60;
    return hours ? `${hours}h ${minutes}m ${rest}s` : minutes ? `${minutes}m ${rest}s` : `${rest}s`;
  }

  function getTechnologyState(technology, options = {}) {
    const {
      currentDay = 0, activeTechnologyIds = [], completedTechnologyIds = [], player = null
    } = options;
    if (completedTechnologyIds.includes(technology.id)) return { status: 'completed', canStart: false, reason: '' };
    if (activeTechnologyIds.includes(technology.id)) return { status: 'researching', canStart: false, reason: '' };
    if (!player) return { status: 'locked', canStart: false, reason: 'Join a country to conduct research' };
    if (technology.earliestDay !== null && technology.earliestDay !== undefined && currentDay < technology.earliestDay) {
      return { status: 'locked', canStart: false, reason: `Available from Day ${technology.earliestDay}` };
    }
    const missingPrerequisite = (technology.prerequisites || []).find(id => !completedTechnologyIds.includes(id));
    if (missingPrerequisite) {
      return {
        status: 'locked', canStart: false,
        reason: `Complete ${TECHNOLOGY_NAMES[missingPrerequisite] || missingPrerequisite} first`
      };
    }
    for (const [resource, amount] of Object.entries(technology.cost || {})) {
      const balance = resource === 'credits' ? player.cash : player.stockpile?.[resource];
      if (!Number.isFinite(balance) || balance < amount) {
        return { status: 'unaffordable', canStart: false, reason: `Insufficient ${RESOURCE_NAMES[resource] || resource}` };
      }
    }
    return { status: 'available', canStart: true, reason: '' };
  }

  function create({ root, note, fetch: fetchImpl, getToken, getPlayer, getNow = Date.now, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval }) {
    if (!root || !note || typeof fetchImpl !== 'function' || typeof getToken !== 'function' || typeof getPlayer !== 'function') {
      throw new TypeError('Research UI requires root, note, fetch, token, and player accessors');
    }
    let payload = null;
    let timer = null;
    let loading = false;
    let viewOpen = false;
    let generation = 0;

    function element(tag, className, text) {
      const item = root.ownerDocument.createElement(tag);
      if (className) item.className = className;
      if (text !== undefined) item.textContent = text;
      return item;
    }

    function activeOrder(technologyId) {
      return payload?.active?.find(item => item.technologyId === technologyId);
    }

    function render() {
      if (!payload) return;
      root.replaceChildren();
      const activeIds = payload.active.map(item => item.technologyId);
      const completedIds = payload.completed.map(item => item.technologyId);
      const now = getNow();
      const list = element('div', 'research-list');
      const tiers = new Map();

      for (const technology of payload.technologies) {
        const level = Number.isSafeInteger(technology.level) && technology.level > 0 ? technology.level : 1;
        if (!tiers.has(level)) tiers.set(level, []);
        tiers.get(level).push(technology);
      }

      for (const [level, technologies] of [...tiers].sort(([left], [right]) => left - right)) {
        const tier = element('section', 'research-tier');
        const tierHeading = element('h3', 'research-tier-heading', `Tier ${level}`);
        tierHeading.id = `research-tier-${level}`;
        tier.setAttribute('aria-labelledby', tierHeading.id);
        tier.appendChild(tierHeading);
        const tierList = element('div', 'research-tier-list');

        for (const technology of technologies) {
          const state = getTechnologyState(technology, {
            currentDay: payload.currentDay, activeTechnologyIds: activeIds,
            completedTechnologyIds: completedIds, player: getPlayer()
          });
          const card = element('section', `research-card research-${state.status}`);
          const heading = element('div', 'research-card-heading');
          heading.appendChild(element('h4', '', technology.name));
          const statusLabel = state.status === 'researching' ? 'In progress' :
            state.status === 'completed' ? 'Completed' : state.status === 'available' ? 'Available' :
              state.status === 'unaffordable' ? 'Insufficient resources' : 'Locked';
          heading.appendChild(element('span', 'research-status', statusLabel));
          card.appendChild(heading);

          const cost = Object.entries(technology.cost || {})
            .map(([resource, amount]) => `${amount.toLocaleString()} ${RESOURCE_NAMES[resource] || resource}`).join(' · ') || 'No resource cost';
          card.appendChild(element('p', 'research-cost', `Cost · ${cost}`));
          if (technology.provisionalCost) card.appendChild(element('p', 'research-provisional', 'Provisional costs'));
          card.appendChild(element('p', 'research-duration', `Duration · ${formatDuration(technology.durationGameMs)}`));

          const order = activeOrder(technology.id);
          if (order) {
            const remaining = Math.max(0, Math.ceil((order.readyAt - now) / 1000));
            card.appendChild(element('p', 'research-remaining', remaining ? `Completes in ${formatCountdown(order.readyAt - now)}` : 'Completing…'));
            const progress = element('progress', 'research-progress');
            progress.max = 1;
            progress.value = order.readyAt > order.startedAt
              ? Math.max(0, Math.min(1, (now - order.startedAt) / (order.readyAt - order.startedAt))) : 1;
            progress.setAttribute('aria-label', `${technology.name} research progress`);
            card.appendChild(progress);
          } else if (state.reason) {
            card.appendChild(element('p', 'research-reason', state.reason));
          }

          const button = element('button', 'research-start', state.status === 'researching' ? 'Researching' :
            state.status === 'completed' ? 'Researched' : 'Start research');
          button.type = 'button';
          button.disabled = !state.canStart || loading;
          button.setAttribute('aria-label', `${button.textContent}: ${technology.name}`);
          if (state.canStart) button.addEventListener('click', () => start(technology.id));
          card.appendChild(button);
          tierList.appendChild(card);
        }

        tier.appendChild(tierList);
        list.appendChild(tier);
      }
      root.appendChild(list);
      note.textContent = `Day ${payload.currentDay} · Research is recorded for your country.`;
    }

    async function readResponse(response) {
      let body = {};
      try { body = await response.json(); } catch (_) { /* Use an HTTP fallback below. */ }
      if (!response.ok) throw new Error(body.error || `Research request failed (${response.status})`);
      return body;
    }

    async function refresh() {
      if (!viewOpen || loading || !getToken()) return;
      const requestGeneration = generation;
      loading = true;
      try {
        const response = await fetchImpl('/api/research', {
          cache: 'no-store', headers: { Authorization: `Bearer ${getToken()}` }
        });
        const nextPayload = await readResponse(response);
        if (!viewOpen || requestGeneration !== generation) return;
        payload = nextPayload;
        loading = false;
        render();
      } catch (error) {
        if (!viewOpen || requestGeneration !== generation) return;
        loading = false;
        payload = null;
        root.replaceChildren(element('p', 'research-error', error.message || 'Unable to load research'));
        note.textContent = 'Research data could not be loaded.';
      } finally {
        loading = false;
      }
    }

    async function start(technologyId) {
      if (!viewOpen || loading || !getToken()) return;
      const requestGeneration = generation;
      loading = true;
      render();
      try {
        const response = await fetchImpl('/api/actions/research', {
          method: 'POST', cache: 'no-store',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
          body: JSON.stringify({ technologyId })
        });
        await readResponse(response);
        if (!viewOpen || requestGeneration !== generation) {
          loading = false;
          return;
        }
        payload = null;
        loading = false;
        await refresh();
      } catch (error) {
        if (!viewOpen || requestGeneration !== generation) {
          loading = false;
          return;
        }
        loading = false;
        const message = error.message || 'Unable to start research.';
        await refresh();
        if (viewOpen && requestGeneration === generation) note.textContent = message;
      }
    }

    function open() {
      viewOpen = true;
      if (!getToken()) {
        root.replaceChildren(element('p', 'research-empty', 'Join a country or restore a session to view and manage research.'));
        note.textContent = 'Research is available to joined countries.';
        return;
      }
      const pending = refresh();
      if (timer === null) timer = setIntervalImpl(() => void refresh(), 4000);
      return pending;
    }

    function close() {
      viewOpen = false;
      generation += 1;
      if (timer !== null) clearIntervalImpl(timer);
      timer = null;
    }

    return { open, close, refresh };
  }

  return { create, formatCountdown, formatDuration, getTechnologyState };
});
