// Provisional UI classifications; they do not change game mechanics.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TechGroups = api;
})(typeof window !== 'undefined' ? window : null, function () {
  const TECH_GROUPS = ['western', 'asian', 'nordic', 'baltic', 'russian', 'american', 'european'];
  const overrides = {
    DNK: 'nordic', FIN: 'nordic', ISL: 'nordic', NOR: 'nordic', SWE: 'nordic',
    EST: 'baltic', LVA: 'baltic', LTU: 'baltic',
    RUS: 'russian', BLR: 'russian',
    CAN: 'western', GBR: 'western', AUS: 'western', NZL: 'western'
  };

  function getTechGroup(properties) {
    const code = properties.ADM0_A3;
    if (Object.prototype.hasOwnProperty.call(overrides, code)) return overrides[code];
    if (properties.CONTINENT === 'Asia') return 'asian';
    if (properties.CONTINENT === 'Europe') return 'european';
    if (properties.CONTINENT === 'North America' || properties.CONTINENT === 'South America') return 'american';
    // Coverage placeholder for Africa, Oceania and remaining features; user review required.
    return 'western';
  }

  return { TECH_GROUPS, getTechGroup };
});
