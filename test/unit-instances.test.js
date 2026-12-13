/**
 * Tests for Explicit Unit Instance System (Task 32)
 */

'use strict';

const { describe, it, expect } = require('@jest/globals');
const unitInstances = require('../src/unit-instances.js');

describe('Unit Instances - Separate Identity from Units (Task 32)', () => {
  
  let testOwnerId = 'p_france';
  
  it('should create a unit instance with unique ID', () => {
    const unit = unitInstances.createUnitInstance({
      ownerId: testOwnerId,
      provinceId: 'prov_001',
      typeId: 'infantry'
    });
    
    expect(unit.id).toMatch(/unit_\d+_/);
    expect(unit.ownerId).toBe(testOwnerId);
    expect(unit.provinceId).toBe('prov_001');
    expect(unit.type).toBe('infantry');
  });

  it('should create units with HP derived from unit definition', () => {
    const infantry = unitInstances.createUnitInstance({ typeId: 'infantry' });
    const armor = unitInstances.createUnitInstance({ typeId: 'armor' });
    
    // Different unit types have different maxHp
    expect(infantry.maxHp).toBe(10);
    expect(armor.maxHp).toBe(6);
  });

  it('should create formation with multiple units', () => {
    const formation = unitInstances.createFormation(
      'prov_001',
      testOwnerId,
      { infantry: 2, armor: 1 }
    );
    
    expect(formation.formationId).toContain('prov_001');
    expect(formation.unitCount).toBe(3);
    expect(formation.units.length).toBe(3);
    expect(formation.totalHp).toBeGreaterThan(0);
  });

  it('should separate units from owner ID properly', () => {
    const unit = unitInstances.createUnitInstance({
      ownerId: testOwnerId,
      provinceId: 'prov_001',
      typeId: 'infantry'
    });
    
    // Unit has its own unique ID different from owner ID
    expect(unit.id).not.toBe(testOwnerId);
    expect(unit.id).not.toMatch(/p_/);  // Owner IDs start with "p_"
  });

  it('should handle multiple units for same owner', () => {
    const unit1 = unitInstances.createUnitInstance({
      ownerId: testOwnerId,
      provinceId: 'prov_001',
      typeId: 'infantry'
    });
    
    const unit2 = unitInstances.createUnitInstance({
      ownerId: testOwnerId,
      provinceId: 'prov_001',
      typeId: 'armor'
    });
    
    // Both units belong to same owner
    expect(unit1.ownerId).toBe(testOwnerId);
    expect(unit2.ownerId).toBe(testOwnerId);
    // But are different objects with unique IDs
    expect(unit1.id).not.toBe(unit2.id);
  });

  it('should get units filtered by owner ID', () => {
    const u1 = unitInstances.createUnitInstance({ ownerId: 'p_france', typeId: 'infantry' });
    const u2 = unitInstances.createUnitInstance({ ownerId: 'p_france', typeId: 'armor' });
    const u3 = unitInstances.createUnitInstance({ ownerId: 'p_germany', typeId: 'infantry' });
    
    const frenchUnits = unitInstances.getUnitsByOwnerId([u1, u2, u3], 'p_france');
    const germanUnits = unitInstances.getUnitsByOwnerId([u1, u2, u3], 'p_germany');
    const neutralUnits = unitInstances.getUnitsByOwnerId([u1, u2, u3], 'neutral');
    
    expect(frenchUnits.length).toBe(2);
    expect(germanUnits.length).toBe(1);
    expect(neutralUnits.length).toBe(0);
  });

  it('should track unit HP as separate property', () => {
    const unit = unitInstances.createUnitInstance({
      ownerId: testOwnerId,
      typeId: 'infantry',
      hp: 3
    });
    
    expect(unit.hp).toBe(3);
    expect(typeof unit.isAlive).toBe('boolean');
  });

  it('should handle null/undefined options gracefully', () => {
    const unit = unitInstances.createUnitInstance();
    
    expect(unit.type).toBeDefined();
    expect(typeof unit.id).toBe('string');
  });

  it('should mark units as alive when HP > 0', () => {
    const aliveUnit = unitInstances.createUnitInstance({ hp: 5, typeId: 'infantry' });
    const deadUnit = unitInstances.createUnitInstance({ hp: 0, typeId: 'infantry' });
    
    expect(aliveUnit.isAlive).toBe(true);
    expect(deadUnit.isAlive).toBe(false);
    
    // When no HP is provided (undefined), unit defaults to default maxHp (alive)
    const noHpUnit = unitInstances.createUnitInstance({ typeId: 'infantry' });
    expect(noHpUnit.hp).toBeGreaterThan(0);  // Has default maxHp
    expect(noHpUnit.isAlive).toBe(true);
  });

  it('keeps hit points and alive status consistent at the zero boundary', () => {
    expect(unitInstances.createUnitInstance({ hp: 0, typeId: 'infantry' })).toMatchObject({ hp: 0, isAlive: false });
    expect(unitInstances.createUnitInstance({ hp: 0.5, typeId: 'infantry' })).toMatchObject({ hp: 0, isAlive: false });
    expect(unitInstances.createUnitInstance({ hp: 1, typeId: 'infantry' })).toMatchObject({ hp: 1, isAlive: true });
  });

  it('should allow overriding HP via options', () => {
    const unit = unitInstances.createUnitInstance({
      ownerId: testOwnerId,
      typeId: 'infantry',
      hp: 20
    });
    
    expect(unit.hp).toBe(20);
  });

  it('should handle different unit type definitions', () => {
    const units = ['infantry', 'cavalry', 'artillery', 'armor', 'aircraft'].map(type => 
      unitInstances.createUnitInstance({ typeId: type })
    );
    
    // Each should have correct typeId
    expect(units[0].typeId).toBe('infantry');
    expect(units[1].typeId).toBe('cavalry');
    expect(units[2].typeId).toBe('artillery');
  });

  it('should initialize terrain bonus at 1.0', () => {
    const unit = unitInstances.createUnitInstance({ ownerId: testOwnerId });
    expect(unit.terrainBonus).toBe(1);
  });

  it('should add order and mark unit as busy', () => {
    const unit = unitInstances.createUnitInstance({ ownerId: testOwnerId });
    
    unitInstances.addOrder(unit, { type: 'move', target: 'prov_002' });
    
    expect(unit.isOrdered).toBe(true);
    expect(unit.status).toBe('busy');
    expect(typeof unit.orders[0].id).toBe('string');
  });

  it('should check if unit has orders via hasOrders function', () => {
    const unit = unitInstances.createUnitInstance({ ownerId: testOwnerId });
    
    expect(unitInstances.hasOrders(unit)).toBe(false);
    
    unitInstances.addOrder(unit, { type: 'move' });
    expect(unitInstances.hasOrders(unit)).toBe(true);
  });

  it('should handle empty formation request gracefully', () => {
    const formation = unitInstances.createFormation(
      'prov_002',
      'p_france',
      {} // Empty counts
    );
    
    expect(formation.formationId).toBeDefined();
    expect(formation.unitCount).toBe(0);
  });

  it('should provide DEFAULT_UNITS for reference', () => {
    const defs = unitInstances.DEFAULT_UNITS;
    expect(typeof defs).toBe('object');
    expect('infantry' in defs).toBe(true);
  });
});
