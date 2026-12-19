'use strict';

// Four-neighbour weighted grid routing. Traversability and positive edge cost
// are provided by the caller; this module does not set gameplay balance.
function findPath(grid, start, destination) {
  const { width, height, canTraverse, canCross, edgeCost, wrapX = false, maxVisited = 1000000 } = grid || {};
  if (!Number.isSafeInteger(width) || width < 1 || !Number.isSafeInteger(height) || height < 1 ||
      !Number.isSafeInteger(width * height) || !Number.isSafeInteger(maxVisited) || maxVisited < 1 ||
      typeof canTraverse !== 'function' || (canCross !== undefined && typeof canCross !== 'function') ||
      typeof edgeCost !== 'function' || typeof wrapX !== 'boolean') {
    throw new Error('Invalid terrain graph');
  }
  const size = width * height;
  if (!Number.isSafeInteger(start) || start < 0 || start >= size || !Number.isSafeInteger(destination) || destination < 0 || destination >= size) {
    throw new Error('Invalid terrain endpoint');
  }
  if (!canTraverse(start) || !canTraverse(destination)) return null;

  const queue = [], distances = new Map([[start, 0]]), previous = new Map();
  const less = (a, b) => a.cost < b.cost || (a.cost === b.cost && a.index < b.index);
  function push(entry) {
    queue.push(entry);
    let i = queue.length - 1;
    while (i > 0) {
      const p = Math.floor((i - 1) / 2);
      if (!less(queue[i], queue[p])) break;
      [queue[i], queue[p]] = [queue[p], queue[i]]; i = p;
    }
  }
  function pop() {
    const result = queue[0], last = queue.pop();
    if (queue.length) {
      queue[0] = last;
      let i = 0;
      while (i < queue.length) {
        const l = 2 * i + 1, r = l + 1;
        let next = i;
        if (l < queue.length && less(queue[l], queue[next])) next = l;
        if (r < queue.length && less(queue[r], queue[next])) next = r;
        if (next === i) break;
        [queue[i], queue[next]] = [queue[next], queue[i]]; i = next;
      }
    }
    return result;
  }

  push({ index: start, cost: 0 });
  let visited = 0;
  while (queue.length) {
    const current = pop();
    if (current.cost !== distances.get(current.index)) continue;
    if (++visited > maxVisited) return { error: 'Search limit exceeded' };
    if (current.index === destination) {
      const path = [destination];
      while (path[path.length - 1] !== start) path.push(previous.get(path[path.length - 1]));
      return { path: path.reverse(), cost: current.cost };
    }
    const x = current.index % width, y = Math.floor(current.index / width);
    const adjacent = [];
    if (y > 0) adjacent.push(current.index - width);
    if (y + 1 < height) adjacent.push(current.index + width);
    if (x > 0) adjacent.push(current.index - 1);
    else if (wrapX && width > 1) adjacent.push(current.index + width - 1);
    if (x + 1 < width) adjacent.push(current.index + 1);
    else if (wrapX && width > 1) adjacent.push(current.index - width + 1);
    for (const next of adjacent) {
      if (!canTraverse(next)) continue;
      if (canCross) {
        const allowed = canCross(current.index, next);
        if (typeof allowed !== 'boolean') throw new Error('Invalid terrain crossing');
        if (!allowed) continue;
      }
      const cost = edgeCost(current.index, next);
      if (!Number.isFinite(cost) || cost <= 0) throw new Error('Invalid terrain edge cost');
      const total = current.cost + cost;
      if (!Number.isFinite(total)) throw new Error('Invalid terrain edge cost');
      if (total >= (distances.get(next) ?? Infinity)) continue;
      distances.set(next, total); previous.set(next, current.index); push({ index: next, cost: total });
    }
  }
  return null;
}

module.exports = { findPath };
