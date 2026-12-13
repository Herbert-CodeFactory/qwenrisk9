'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StateVersion = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function isStale(current, incoming) {
    if (!current || !incoming || current.id !== incoming.id) return false;
    return Number.isSafeInteger(current.revision) && Number.isSafeInteger(incoming.revision) &&
      incoming.revision < current.revision;
  }
  return { isStale };
});
