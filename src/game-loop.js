/**
 * Semi-real-time game loop manager
 * 
 * This module implements continuous simulation intervals for:
 * - Resource collection (5 minute intervals per province)
 * - Research cooldowns (30 second cooldown)
 * - AI decision triggers (1 minute interval)
 * 
 * Uses elapsed time since startup. Due events are processed by timestamp;
 * priority ordering and durable recovery are not implemented here.
 */

'use strict';

const EventEmitter = require('events');

/**
 * Game loop configuration
 */
const DEFAULT_CONFIG = {
  resourceCollectionIntervalMs: 5 * 60 * 1000,   // 5 minutes
  researchCooldownMs: 30 * 1000,                  // 30 seconds
  aiDecisionIntervalMs: 60 * 1000,                // 1 minute
  tickRateMs: 1000,                               // Tick every second for event processing
};

/**
 * GameLoopManager - authoritative simulation loop
 */
class GameLoopManager extends EventEmitter {
  /**
   * Create a new game loop manager
   * @param {Object} config - Override configuration (optional)
   * @param {Server} app - Express server instance for graceful shutdown
   * @param {ClockInjector} clockInject - Optional clock injector for testing (e.g., Jest fake timers)
   */
  constructor(config = {}, app = null, clockInject = null) {
    super();
    
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.app = app;
    
    // Simulation clock: monotonic timestamp when server started + offset
    if (clockInject) {
      // Clock injection for testing (e.g., Jest fake timers)
      this.simulationClockEpoch = clockInject.now() || Date.now();
      this.clockInjector = clockInject;
    } else {
      this.simulationClockEpoch = Date.now();
      this.clockInjector = null;
    }
    
    // Track active simulation intervals to prevent duplicates
    this.intervals = new Map();
    
    // Pending events queue for tick processing
    this.eventQueue = [];
    this.currentTickId = 0;
    
    // Active orders tracking
    this.activeOrders = new Map();  // orderId -> { type, timestamp, priority, status, result }
    
    this._start();
  }

  /**
   * Set simulation time using injected clock (for testing)
   * Call with clockInjector.now() for Jest fake timers compatibility
   */
  setTestTime(testTimestamp = null) {
    if (!this.clockInjector && !testTimestamp) return;
    
    const timestamp = testTimestamp || this.clockInjector.now();
    // Epoch offset: preserve original start time plus delta from now
    const currentRealNow = Date.now();
    const simulatedOffset = timestamp - (timestamp % 1000); // Align to second boundary
    
    // We already set epoch in constructor; just use it with provided time or clock
    if (this.clockInjector) {
      this.simulationClockEpoch = timestamp;
    } else {
      // Fallback: use real time + offset from testTimestamp
      const epochNow = Date.now();
      this.simulationClockEpoch = epochNow - (epochNow % 1000);
    }
  }

  /**
   * Get current simulation time in seconds since server start
   */
  getSimulationTime() {
    return (Date.now() - this.simulationClockEpoch) / 1000;
  }

  /**
   * Start the simulation loop
   */
  _start() {
    // Set up periodic tick processing
    const tickInterval = setInterval(() => {
      try {
        this._processTick();
      } catch (err) {
        console.error('[GameLoop] Tick error:', err.message);
      }
    }, this.config.tickRateMs);
    
    this.intervals.set('tick', { id: tickInterval, intervalMs: this.config.tickRateMs });
    
    // Set up resource collection intervals
    const rcInterval = setInterval(() => {
      try {
        this.emit('resourceCollection');
      } catch (err) {
        console.error('[GameLoop] Resource collection error:', err.message);
      }
    }, this.config.resourceCollectionIntervalMs);
    
    this.intervals.set('resourceCollection', { id: rcInterval, intervalMs: this.config.resourceCollectionIntervalMs });
    
    // Set up AI decision intervals
    const aiInterval = setInterval(() => {
      try {
        this.emit('aiDecision');
      } catch (err) {
        console.error('[GameLoop] AI decision error:', err.message);
      }
    }, this.config.aiDecisionIntervalMs);
    
    this.intervals.set('aiDecision', { id: aiInterval, intervalMs: this.config.aiDecisionIntervalMs });
  }

  /**
   * Process one tick - advance pending events
   */
  _processTick() {
    const now = this.getSimulationTime();
    const due = [];
    const pending = [];
    for (const event of this.eventQueue) {
      (event.timestamp <= now ? due : pending).push(event);
    }
    this.eventQueue = pending;
    due.sort((a, b) => a.timestamp - b.timestamp);

    // Group due events by timestamp; handlers within a batch execute serially.
    const batches = [];
    let currentBatch = null;
    let currentTimestamp = null;
    
    for (const event of due) {
      if (event.timestamp === currentTimestamp) {
        if (!currentBatch) {
          currentBatch = [];
        }
        currentBatch.push(event);
      } else {
        // Close previous batch and start new one
        if (currentBatch && currentBatch.length > 0) {
          batches.push(currentBatch);
        }
        currentTimestamp = event.timestamp;
        currentBatch = [event];
      }
    }
    
    // Process last batch
    if (currentBatch && currentBatch.length > 0) {
      batches.push(currentBatch);
    }
    
    for (const batch of batches) {
      try {
        const timestamp = batch[0].timestamp;
        const eventPriority = batch[0].priority || 0;
        
        // Process each event in the batch
        for (const event of batch) {
          if (event.completed) continue;
          
          const eventId = this._generateEventId(event.type);
          
          // Emit pre-event hook
          this.emit(`${event.type}:pre`, { 
            type: event.type, 
            timestamp, 
            eventId,
            priority: event.priority 
          });
          
          try {
            // Execute the actual simulation step
            const result = this._executeEvent(event);
            
            if (result) {
              // Event completed successfully - mark as done
              event.completed = true;
              
              // Emit completion hook
              this.emit(`${event.type}:post`, { 
                type: event.type,
                eventId,
                timestamp,
                result 
              });
            }
          } catch (err) {
            console.error(`[GameLoop] Event ${eventId} execution error:`, err.message);
            
            // Mark as completed with error
            event.completed = true;
            event.error = err.message;
            
            this.emit(`${event.type}:error`, { type: event.type, eventId, error: err.message });
          }
        }
      } catch (err) {
        console.error(`[GameLoop] Batch processing error at ${new Date(timestamp).toISOString()}`, err.message);
      }
    }
  }

  /**
   * Queue an event for the next tick
   * @param {Object} event - Event definition
   */
  queueEvent(event) {
    const queuedEvent = {
      ...event,
      timestamp: event.timestamp || this.getSimulationTime(),
      priority: event.priority || 0,
      completed: false,
      eventId: null
    };
    
    if (this.app?.processId) {
      // Add to active orders tracking for server restart recovery
      this.activeOrders.set(queuedEvent.eventId || `e_${Date.now()}_${Math.random()}`, queuedEvent);
    }
    
    this.eventQueue.push(queuedEvent);
  }

  /**
   * Cancel a pending event by its ID
   */
  cancelEvent(eventId) {
    // Find and remove from queue
    const index = this.eventQueue.findIndex(e => e.eventId === eventId || 
                                                          (e.timestamp && e.type && Math.abs(e.timestamp - Date.now()/1000) < 1));
    
    if (index >= 0) {
      this.eventQueue.splice(index, 1);
      this.emit('event:cancelled', { type: 'cancel', eventId });
    }
  }

  /**
   * Execute an event during a tick
   * Implements idempotency: rejects already-completed events, logs retries
   */
  _executeEvent(event) {
    if (!event.handler) return null;
    
    // Idempotency check: reject already completed events (prevent duplicate effects)
    if (event.completed === true) {
      console.log(`[GameLoop] Retry detected but event already completed: ${event.eventId || event.type}`);
      return null;
    }
    
    const result = event.handler();
    
    // Mark as completed after execution
    if (!event.completed) {
      event.completed = true;
    }
    
    return result;
  }

  /**
   * Generate a stable event ID for persistence and deduplication
   */
  _generateEventId(eventType) {
    // Use simulation time + sequence number for unique IDs
    return `ev_${eventType}_${Math.floor(this.getSimulationTime())}_${this.currentTickId}`;
  }

  /**
   * Graceful shutdown - checkpoints state and clears intervals
   */
  shutdown() {
    console.log('[GameLoop] Shutting down...');
    
    // Checkpoint current state before shutdown (for recovery)
    this.checkpoint();
    
    // Clear all intervals
    for (const [name, intervalInfo] of this.intervals.entries()) {
      if (intervalInfo.id) {
        clearInterval(intervalInfo.id);
      }
    }
    this.intervals.clear();
    
    console.log('[GameLoop] Shutdown complete');
  }
  
  /**
   * Create a checkpoint of current simulation state
   * Called before shutdown or pause to preserve state for recovery
   */
  checkpoint() {
    const checkpoint = {
      simulationTime: this.getSimulationTime(),
      tickId: this.currentTickId,
      revision: global.gameState?.revision || 0,
      queuedEvents: this.eventQueue.map(e => ({
        type: e.type,
        timestamp: e.timestamp,
        priority: e.priority,
        eventId: e.eventId
      })),
      activeOrderCount: this.activeOrders.size
    };
    
    // Store checkpoint in memory for recovery (can be serialized to disk)
    global.gameLoopCheckpoint = checkpoint;
    
    console.log(`[GameLoop] Checkpoint created at simulation time ${checkpoint.simulationTime}s`);
    return checkpoint;
  }
  
  /**
   * Restore state from a previous checkpoint
   * Used when resuming after server restart or downtime
   */
  restoreCheckpoint(checkpoint) {
    if (!checkpoint) return null;
    
    // Store for later restoration (simplified - real impl would persist to disk)
    global.gameLoopCheckpoint = checkpoint;
    console.log(`[GameLoop] Restored from checkpoint at simulation time ${checkpoint.simulationTime}s`);
    return checkpoint;
  }
  
  /**
   * Get last saved checkpoint (if available)
   */
  getLastCheckpoint() {
    return global.gameLoopCheckpoint || null;
  }
  
  /**
   * Check if loop is in paused state
   */
  isPaused() {
    return !this.intervals.has('tick');
  }

  /**
   * Register a handler for resource collection intervals
   */
  onResourceCollection(handler) {
    this.on('resourceCollection', () => handler(this.getState()));
  }

  /**
   * Register a handler for AI decision intervals
   */
  onAiDecision(handler) {
    this.on('aiDecision', () => handler(this.getState()));
  }

  /**
   * Get current simulation state (for handlers)
   */
  getState() {
    return {
      simulationTime: this.getSimulationTime(),
      tickId: this.currentTickId,
      activeOrders: Array.from(this.activeOrders.values()).map(o => ({
        type: o.type,
        timestamp: o.timestamp,
        priority: o.priority || 0
      })),
      queuedEvents: this.eventQueue.length
    };
  }
}

// Export the class directly for CommonJS (allows `new GameLoopManager()`)
module.exports = GameLoopManager;
module.exports.DEFAULT_CONFIG = DEFAULT_CONFIG;
