/**
 * Game Loop Timing Configuration
 * 
 * This module defines the semi-real-time simulation timing parameters
 * for QwenRisk9. These values control:
 * - Resource collection intervals (5 minutes per province)
 * - Research cooldowns (30 seconds)
 * - AI decision triggers (1 minute)
 * - Event tick rate (1 second)
 */

'use strict';

const DEFAULT_TIMING_CONFIG = {
  // Resource collection runs every 5 minutes to accumulate troops
  RESOURCE_COLLECTION_INTERVAL_MS: 5 * 60 * 1000,  // 300,000 ms
  
  // Research actions can cool down 30 seconds before retrying
  RESEARCH_COOLDOWN_MS: 30 * 1000,                 // 30,000 ms
  
  // AI opponent decisions trigger every minute
  AI_DECISION_INTERVAL_MS: 60 * 1000,               // 60,000 ms
  
  // Main simulation tick processes events at 1 second intervals
  TICK_RATE_MS: 1000,                               // 1,000 ms
  
  // Default game duration before auto-end turn (optional, can be disabled)
  MAX_DAYS_PER_TURN: 7,                             // 7 days between turns
};

/**
 * Timing decisions summary
 * 
 * **Simulation Time**: Unix timestamp-based, authoritative on server.
 * Clients display/interpolate but cannot tell server elapsed time.
 * 
 * **Event Order**: Events sorted by (timestamp, priority, eventId).
 * Simultaneous actions evaluated against same pre-resolution snapshot.
 * 
 * **Command Idempotency**: Orders have stable IDs and persist results.
 * Validation on acceptance + re-validation at execution prevents duplicates.
 * 
 * **Persistence**: State includes clock, orders, event IDs, random state.
 * JSON writes should be considered transactional; test crash boundaries separately.
 * 
 * **Downtime Handling**: Pauses simulation while server offline.
 * Player disconnection alone must not pause running server.
 * Unbounded catch-up requires product decision.
 * 
 * **End Turn Replacement**: Existing flow kept until timed transitions, UI,
 * and save compatibility are implemented and verified.
 */

module.exports = {
  DEFAULT_TIMING_CONFIG,
};
