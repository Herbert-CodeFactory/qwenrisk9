/**
 * QwenRisk9 Research System
 * Phase 2: Technology Progression for Unit Unlocking
 */

const UNIT_TYPES = {
  INFANTRY: { id: 'infantry', shortName: 'INF', researchCost: 5, unlockLevel: 1 },
  CAVALRY: { id: 'cavalry', shortName: 'CVR', researchCost: 8, unlockLevel: 2 },
  ARTILLERY: { id: 'artillery', shortName: 'ART', researchCost: 12, unlockLevel: 3 },
  TANK: { id: 'tank', shortName: 'TANK', researchCost: 18, unlockLevel: 4 },
  AIRBORNE: { id: 'airborne', shortName: 'AIR', researchCost: 25, unlockLevel: 5 }
};

/**
 * Get available units for a province based on tech level
 * @param {number} techLevel - Current technology level (1-10)
 * @returns {Array} List of unlocked unit types
 */
function getAvailableUnits(techLevel) {
  if (!techLevel || techLevel < 1) {
    return [UNIT_TYPES.INFANTRY]; // Always have infantry at level 1
  }
  
  const available = [];
  for (const unitId of Object.keys(UNIT_TYPES)) {
    const config = UNIT_TYPES[unitId];
    if (techLevel >= config.unlockLevel) {
      available.push({
        ...config,
        level: Math.min(techLevel, config.unlockLevel + 2) // Allow bonus levels
      });
    }
  }
  
  return available.sort((a, b) => a.level - b.level);
}

/**
 * Parse research data from owner ID string
 * Format: "playerId|research:N|INFANTRY:5,CVR:3" where N is tech level
 */
function parseResearchFromOwnerId(ownerId) {
  if (!ownerId || typeof ownerId !== 'string') {
    return { baseOwner: ownerId, researchLevel: 1 };
  }
  
  const parts = ownerId.split('|');
  let baseOwner = parts[0] || '';
  
  // Look for research level indicator (format: |research:N| or end of string)
  let researchData = parts.slice(1).join('|') || '';
  let researchLevel = 1;
  
  const researchMatch = researchData.match(/^research:(\d+)$/);
  if (researchMatch) {
    // This is just the research level part
    researchLevel = parseInt(researchMatch[1]);
    const unitData = researchData.substring(researchMatch[0].length).trim();
    return { baseOwner, researchLevel, unitData };
  } else if (/^research:\d+/.test(researchData.split(',')[0])) {
    // Extract first part as research level if followed by comma
    const firstPart = researchData.split(',')[0];
    const match = firstPart.match(/^research:(\d+)/);
    if (match) {
      researchLevel = parseInt(match[1]);
    }
  }
  
  return { baseOwner, researchLevel, unitData: researchData };
}

/**
 * Rebuild owner ID string with proper formatting
 */
function rebuildOwnerId(baseOwner, units, researchLevel) {
  if (!baseOwner) return '';
  
  const unitString = Array.isArray(units) && units.length > 0 
    ? units.map(u => `${u.shortName}:${u.count}`).join(',') 
    : '';
  
  // Format: playerId|research:N|UNIT1:C1,UNIT2:C2
  let result = `${baseOwner}|research:${researchLevel}`;
  if (unitString) {
    result += `|${unitString}`;
  }
  
  return result;
}

module.exports = {
  UNIT_TYPES,
  getAvailableUnits,
  parseResearchFromOwnerId,
  rebuildOwnerId
};
