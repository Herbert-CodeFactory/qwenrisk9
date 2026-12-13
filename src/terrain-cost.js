'use strict';

// Provisional user-approved policy, applied only by a caller with valid routes.
const DEFAULTS = Object.freeze({ slopeFactor: 5, maxSlopePenalty: 1,
  elevationThresholdM: 2000, elevationScaleM: 4000, maxElevationPenalty: 0.5 });

function movementMultiplier(metrics, options = {}) {
  const { grade, fromElevation, toElevation } = metrics || {};
  if (![grade, fromElevation, toElevation].every(Number.isFinite)) throw new Error('Invalid terrain metrics');
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      Object.keys(options).some(key => !Object.prototype.hasOwnProperty.call(DEFAULTS, key))) throw new Error('Invalid terrain configuration');
  const config = { ...DEFAULTS, ...options };
  if (!Object.values(config).every(Number.isFinite) || config.slopeFactor < 0 || config.maxSlopePenalty < 0 ||
      config.elevationScaleM <= 0 || config.maxElevationPenalty < 0) throw new Error('Invalid terrain configuration');
  const mean = fromElevation / 2 + toElevation / 2;
  const slopePenalty = Math.min(config.maxSlopePenalty, config.slopeFactor * Math.abs(grade));
  const altitudePenalty = Math.min(config.maxElevationPenalty, Math.max(0, mean - config.elevationThresholdM) / config.elevationScaleM);
  const result = 1 + slopePenalty + altitudePenalty;
  if (!Number.isFinite(result)) throw new Error('Invalid terrain configuration');
  return result;
}

module.exports = { movementMultiplier, DEFAULTS };
