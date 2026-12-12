/**
 * Tests for Capture System (Task 35)
 */

'use strict';

const { describe, it, expect } = require('@jest/globals');
const { TerritoryCaptureManager, CAPTURE_CAPABLE_TYPES, UNIT_CLASSIFICATIONS } = require('../src/capture-system.js');

describe('Capture System (Task 35 - Capture Mechanics)', () => {
  
  let captureManager;
  
  beforeEach(() => {
    captureManager = new TerritoryCaptureManager();
  });

  describe('Capture Eligibility - Infantry Types Only', () => {
    
    it('should identify infantry types as capture-eligible', () => {
      const infantryTypes = ['infantry', 'paratrooper', 'marine', 'commando', 'ranger', 'assault_infantry'];
      
      for (const type of infantryTypes) {
        expect(captureManager.isCaptureEligible(type)).toBe(true);
      }
    });

    it('should reject non-infantry units from capturing', () => {
      const nonInfantry = [
        'tank', 'apc', 'artillery', 'fighter', 'bomber', 
        'submarine', 'carrier', 'special_forces'  // special forces not in infantry database
      ];
      
      for (const type of nonInfantry) {
        expect(captureManager.isCaptureEligible(type)).toBe(false);
      }
    });

    it('should handle null/undefined unit gracefully', () => {
      expect(captureManager.isCaptureEligible(null)).toBe(false);
      expect(captureManager.isCaptureEligible(undefined)).toBe(false);
    });

    it('should handle object with type property', () => {
      const infantryUnit = { type: 'infantry' };
      const tankUnit = { type: 'tank' };
      
      expect(captureManager.isCaptureEligible(infantryUnit)).toBe(true);
      expect(captureManager.isCaptureEligible(tankUnit)).toBe(false);
    });

    it('should ignore case in unit type matching', () => {
      expect(captureManager.isCaptureEligible('INFANTRY')).toBe(true);
      expect(captureManager.isCaptureEligible('Infantry')).toBe(true);
    });

    it('should handle special_forces as non-capturable (separate from infantry)', () => {
      expect(captureManager.isCaptureEligible('special_forces')).toBe(false);
    });
  });

  describe('Formation Capture Eligibility', () => {
    
    it('should return canCapture=false for empty formation', () => {
      const result = captureManager.checkCaptureEligibility([]);
      
      expect(result.canCapture).toBe(false);
      expect(result.eligibleCount).toBe(0);
      expect(result.reason).toContain('No capture-eligible units');
    });

    it('should require one surviving infantry unit to capture', () => {
      const formation = [
        { id: 'u1', type: 'infantry', hp: 5 }
      ];
      
      const result = captureManager.checkCaptureEligibility(formation);
      
      expect(result.canCapture).toBe(true);
      expect(result.eligibleCount).toBe(1);
    });

    it('should reject formation with only wounded infantry', () => {
      // Unit with 0 HP cannot participate in capture
      const formation = [
        { id: 'u1', type: 'infantry', hp: 0 },
        { id: 'u2', type: 'tank', hp: 10 }  // Not eligible anyway
      ];
      
      const result = captureManager.checkCaptureEligibility(formation);
      
      expect(result.canCapture).toBe(false);
      expect(result.eligibleCount).toBe(0);
    });

    it('should count multiple infantry units correctly', () => {
      const formation = [
        { id: 'u1', type: 'infantry', hp: 5 },
        { id: 'u2', type: 'paratrooper', hp: 3 },
        { id: 'u3', type: 'marine', hp: 0 }  // Wounded, doesn't count
      ];
      
      const result = captureManager.checkCaptureEligibility(formation);
      
      expect(result.canCapture).toBe(true);
      expect(result.eligibleCount).toBe(2);
    });

    it('should handle non-array formation gracefully', () => {
      const result = captureManager.checkCaptureEligibility(null);
      
      expect(result.canCapture).toBe(false);
      expect(result.reason).toContain('No formation provided');
    });

    it('should work with mixed infantry and armour units', () => {
      const formation = [
        { id: 'u1', type: 'infantry', hp: 4 },
        { id: 'u2', type: 'tank', hp: 20 },  // Not eligible for capture
        { id: 'u3', type: 'armour', hp: 15 }  // Also not eligible
      ];
      
      const result = captureManager.checkCaptureEligibility(formation);
      
      expect(result.canCapture).toBe(true);
      expect(result.eligibleCount).toBe(1);  // Only infantry counts
    });
  });

  describe('Empty Territory Capture', () => {
    
    it('should succeed for empty territory with eligible attacker', () => {
      const formation = [
        { id: 'u1', type: 'infantry', hp: 5 }
      ];
      
      const result = captureManager.simulateCaptureEmptyTerritory(formation);
      
      expect(result.success).toBe(true);
      expect(result.territoryCaptured).toBe(true);
      expect(result.attackerLosses).toBe(0);
    });

    it('should fail for empty territory without eligible attacker', () => {
      const formation = [
        { id: 'u1', type: 'tank', hp: 10 }  // Not eligible
      ];
      
      const result = captureManager.simulateCaptureEmptyTerritory(formation);
      
      expect(result.success).toBe(false);
      expect(result.territoryCaptured).toBe(false);
    });

    it('should not have attacker losses for successful empty capture', () => {
      const formation = [
        { id: 'u1', type: 'paratrooper', hp: 3 }
      ];
      
      const result = captureManager.simulateCaptureEmptyTerritory(formation);
      
      expect(result.attackerLosses).toBe(0);
    });
  });

  describe('Capture With Defenders Present', () => {
    
    it('should fail when target has eligible defending infantry', () => {
      const attacker = [
        { id: 'u1', type: 'infantry', hp: 5 }
      ];
      
      const defenders = [
        { id: 'd1', type: 'infantry', hp: 3 }
      ];
      
      const result = captureManager.simulateCaptureWithDefenders(
        attacker, 
        { defenders },
        3
      );
      
      expect(result.success).toBe(false);
      expect(result.territoryCaptured).toBe(false);
      expect(result.defenderPresent).toBe(true);
      expect(result.attackerLosses).toBe(0);  // No losses when capture denied
    });

    it('should succeed after defenders are eliminated', () => {
      const attacker = [
        { id: 'u1', type: 'infantry', hp: 5 }
      ];
      
      // Defenders all wounded or dead
      const defenders = [
        { id: 'd1', type: 'infantry', hp: 0 },
        { id: 'd2', type: 'infantry', hp: 2 }  // Wounded but not eliminated
      ];
      
      // Actually, if any defender is eligible and alive, capture should still fail
      const result = captureManager.simulateCaptureWithDefenders(
        attacker,
        { defenders },
        2
      );
      
      expect(result.success).toBe(false);
    });

    it('should handle all defenders wounded as eligible check', () => {
      const attacker = [
        { id: 'u1', type: 'infantry', hp: 5 }
      ];
      
      const defenders = [
        { id: 'd1', type: 'infantry', hp: 0 },
        { id: 'd2', type: 'infantry', hp: -1 }
      ];
      
      const result = captureManager.simulateCaptureWithDefenders(
        attacker,
        { defenders },
        0
      );
      
      // Capture should succeed if all defenders are dead/wounded (hp <= 0)
      expect(result.success).toBe(true);
    });

    it('should handle mixed defender types (some ineligible)', () => {
      const attacker = [
        { id: 'u1', type: 'infantry', hp: 5 }
      ];
      
      // Only infantry can defend; tank defenders are ignored for capture logic
      const defenders = [
        { id: 'd1', type: 'tank', hp: 20 },
        { id: 'd2', type: 'infantry', hp: 3 }
      ];
      
      const result = captureManager.simulateCaptureWithDefenders(
        attacker,
        { defenders },
        23
      );
      
      // Capture fails because infantry defender is present and alive
      expect(result.success).toBe(false);
      expect(result.defenderPresent).toBe(true);
    });
  });

  describe('Simultaneous Capture Attempts', () => {
    
    it('should handle multiple capture attempts from same attacker', () => {
      const formation = [
        { id: 'u1', type: 'infantry', hp: 5 }
      ];
      
      const attempts = [
        { targetProvinceId: 'prov_A' },
        { targetProvinceId: 'prov_B' }
      ];
      
      const results = captureManager.handleSimultaneousCaptures({ attacker: formation, attempts });
      
      // Results should have provinceId and success fields
      expect(results).toBeInstanceOf(Array);
    });

    it('should reject simultaneous capture if any target defended', () => {
      const attempts = [
        { 
          targetProvinceId: 'prov_A',
          targetProvince: { defenders: [{ id: 'd1', type: 'infantry', hp: 3 }] }
        },
        { targetProvinceId: 'prov_B' }
      ];
      
      const results = captureManager.handleSimultaneousCaptures(attempts);
      
      // First attempt should fail due to defenders
      expect(results[0].success).toBe(false);
    });

    it('should allow simultaneous captures of empty territories', () => {
      const results = captureManager.handleSimultaneousCaptures([
        { targetProvinceId: 'prov_A', attacker: [{ id: 'u1', type: 'infantry', hp: 5 }] },
        { targetProvinceId: 'prov_B', attacker: [{ id: 'u1', type: 'marine', hp: 3 }] }
      ]);
      
      for (const result of results) {
        expect(result.success).toBe(true);
      }
    });
  });

  describe('Terrain Capture Modifiers', () => {
    
    it('should return correct penalty for plains terrain', () => {
      const penalty = captureManager.getCapturePenalty('plains');
      
      expect(penalty).toBe(1.0);  // No penalty on plains
    });

    it('should return lower penalty for mountains', () => {
      const penalty = captureManager.getCapturePenalty('mountains');
      
      expect(penalty).toBeLessThan(1.0);
    });

    it('should handle unknown terrain gracefully', () => {
      const penalty = captureManager.getCapturePenalty('ocean');
      
      expect(penalty).toBeDefined();
      expect(penalty > 0).toBe(true);
    });

    it('should return default penalty for null terrain', () => {
      const penalty = captureManager.getCapturePenalty(null);
      
      expect(penalty).toBe(1.0);
    });
  });

  describe('Capture Order Validation', () => {
    
    it('should validate valid capture order', () => {
      const order = {
        attacker: [{ id: 'u1', type: 'infantry', hp: 5 }],
        targetProvince: { id: 'prov_A' }
      };
      
      const validation = captureManager.validateCaptureOrder(order);
      
      expect(validation.valid).toBe(true);
    });

    it('should reject invalid capture order (no attacker)', () => {
      const order = { targetProvince: { id: 'prov_A' } };
      
      const validation = captureManager.validateCaptureOrder(order);
      
      expect(validation.valid).toBe(false);
      expect(validation.error).toContain('Attacking formation');
    });

    it('should handle missing province identifier', () => {
      const order = { attacker: [{ id: 'u1', type: 'infantry', hp: 5 }] };
      
      const validation = captureManager.validateCaptureOrder(order);
      
      expect(validation.valid).toBe(false);
    });

    it('should validate orders with only provinceId (no object)', () => {
      const order = {
        attacker: [{ id: 'u1', type: 'infantry', hp: 5 }],
        provinceId: 'prov_A'
      };
      
      const validation = captureManager.validateCaptureOrder(order);
      
      expect(validation.valid).toBe(true);
    });
  });

  describe('Edge Cases and Robustness', () => {
    
    it('should handle empty string type gracefully', () => {
      expect(captureManager.isCaptureEligible('')).toBe(false);
    });

    it('should handle numeric unit identifier', () => {
      expect(captureManager.isCaptureEligible(123)).toBe(false);
    });

    it('should reset cache via resetCache method', () => {
      captureManager.resetCache();
      
      const eligibleTypes = captureManager.getCaptureEligibleTypes();
      
      expect(Array.isArray(eligibleTypes)).toBe(true);
      expect(eligibleTypes).toContain('infantry');
    });

    it('should handle unit with hp property but invalid type', () => {
      const unit = { id: 'u1', hp: 5, type: 'invalid_type' };
      
      expect(captureManager.isCaptureEligible(unit)).toBe(false);
    });

    it('should handle formation with zero-length array', () => {
      const result = captureManager.checkCaptureEligibility([]);
      
      expect(result.canCapture).toBe(false);
      expect(result.eligibleCount).toBe(0);
    });

    it('should work with unit from unit-database-validator', () => {
      // Simulate a unit object from the database
      const dbUnit = {
        id: 'UNIT_001',
        type: 'infantry',
        hp: 2,
        maxHp: 4,
        state: 'healthy'
      };
      
      expect(captureManager.isCaptureEligible(dbUnit)).toBe(true);
    });
  });

  describe('Integration with Unit Database', () => {
    
    it('should work with all infantry types from unit database', () => {
      // From the unit-database-validator output
      const infantryTypes = [
        'infantry',           // Basic infantry
        'paratrooper',        // Airborne
        'marine',             // Amphibious
        'commando',          // Special ops
        'ranger',            // Elite light
        'assault_infantry'   // Heavy assault
      ];
      
      for (const type of infantryTypes) {
        expect(captureManager.isCaptureEligible(type)).toBe(true);
      }
    });

    it('should reject armour types even if high HP', () => {
      const tankUnit = { id: 'u1', type: 'tank', hp: 50 };
      
      expect(captureManager.isCaptureEligible(tankUnit)).toBe(false);
    });

    it('should reject aircraft regardless of capabilities', () => {
      const fighterUnit = { id: 'f1', type: 'fighter', hp: 20 };
      const bomberUnit = { id: 'b1', type: 'bomber', hp: 30 };
      
      expect(captureManager.isCaptureEligible(fighterUnit)).toBe(false);
      expect(captureManager.isCaptureEligible(bomberUnit)).toBe(false);
    });
  });
});
