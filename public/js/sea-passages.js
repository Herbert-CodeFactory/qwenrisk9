/* Land-crossing registry and blockade rules shared by server and client. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SeaPassages = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  // Øresund fixed link: bridge from Malmö to Peberholm and tunnel toward Copenhagen.
  // The marker is the bridge midpoint, projected from 55°34′14″N 12°50′58″E to EPSG:8857.
  function districtPassage(id, name, countries, seaZoneId, a, b) {
    return Object.freeze({ id, name, countries, seaZoneId, districtOnly:true,
      projected:[(a[0]+b[0])/2,(a[1]+b[1])/2], displayEndpoints:[a,b] });
  }
  const aland = [1445219,6945235];
  const passages = Object.freeze({
    alandWest:districtPassage('alandWest','Stockholm – Åland',['SWE','ALD'],'baltic-9',[1314020,6865216],aland),
    alandEast:districtPassage('alandEast','Åland – Turku',['ALD','FIN'],'baltic-9',aland,[1600679,6962920]),
    oland:districtPassage('oland','Kalmar – Öland',['SWE','SWE'],'baltic-3',[1217227,6629836],[1239052,6629824]),
    // Strategic gameplay link across the western Baltic, not a physical bridge.
    gotland:districtPassage('gotland','Gotland – Kalmar coast',['SWE','SWE'],'baltic-3',
      [1345645.98,6683470.89],[1265540.2,6686857.81]),
    // Strategic gameplay link across the Strait of Belle Isle; endpoints sit inside the mapped districts.
    saintAugustin:districtPassage('saintAugustin','Saint-Augustin – St. John\'s',['CAN','CAN'],'sea-16-13',
      [-4444171.42,6136364.14],[-4434837.83,6118816.96]),
    // Gameplay link across the Strait of Messina, not a physical land border.
    messina: Object.freeze({ id:'messina', name:'Strait of Messina crossing', countries:Object.freeze(['ITA','ITA']),
      seaZoneId:'sea-15-18', projected:Object.freeze([1341029.9385,4718722.2279]),
      displayEndpoints:Object.freeze([Object.freeze([1335095.2298,4717590.4108]),Object.freeze([1345563.7634,4715326.5188])]) }),
    oresund: Object.freeze({ id: 'oresund', name: 'Øresundsbron', countries: Object.freeze(['DNK', 'SWE']),
      seaZoneId: 'oresund', projected: Object.freeze([968619.3057, 6526750.6924]),
      // Approximate city approaches, adjusted inside the coarse country polygons.
      displayEndpoints: Object.freeze([Object.freeze([946087.2611, 6537040.8283]), Object.freeze([979944.8863, 6529958.9508])]) }),
    // Provisional game crossing, not a real-world bridge: Tarifa–Moroccan coast.
    gibraltar: Object.freeze({ id: 'gibraltar', name: 'Strait of Gibraltar crossing', countries: Object.freeze(['ESP', 'MAR']),
      seaZoneId: 'gibraltar', projected: Object.freeze([-485134.0705, 4461951.0580]),
      displayEndpoints: Object.freeze([Object.freeze([-487964.1128, 4471151.6809]), Object.freeze([-481021.4907, 4451594.2690])]) }),
    // Navigable Suez Canal corridor from Bur Said to Suez. The intermediate
    // projected points follow the generated canal tiles from Port Said through
    // Ismailia and the Bitter Lakes to the Gulf of Suez approach (EPSG:8857).
    suezCanal: Object.freeze({ id: 'suezCanal', name: 'Suez Canal', countries: Object.freeze(['EGY', 'EGY']),
      seaZoneId: 'suez-canal-3', districtOnly: true,
      displayEndpoints: Object.freeze([Object.freeze([2880276.7116, 3895164.2364]), Object.freeze([2902138.1412, 3788172.8089])]),
      displayWaypoints: Object.freeze([
        Object.freeze([2878862.2023, 3915313.6295]), Object.freeze([2881518.9119, 3899907.0088]),
        Object.freeze([2884304.7641, 3883302.6402]), Object.freeze([2885566.3628, 3864310.2768]),
        Object.freeze([2885922.3099, 3845301.0084]), Object.freeze([2886228.4852, 3834600.9049]),
        Object.freeze([2889248.2062, 3815565.4299]), Object.freeze([2895972.4384, 3795322.0078]),
        Object.freeze([2908200.3843, 3773867.4590]), Object.freeze([2918744.9818, 3759552.8760]),
        Object.freeze([2921064.8599, 3754779.3039])
      ]), projected: Object.freeze([2886228.4852, 3834600.9049]) })
  });
  const navalTypes = new Set(['corvette', 'destroyer', 'carrier']);

  const shores = { oresund: ['DNK', 'SWE_1'], gibraltar: ['ESP_3', 'MAR_5'], messina: ['ITA_2','ITA_8'],
    alandWest:['SWE','ALD'], alandEast:['ALD','FIN_2'], oland:['SWE_kalmar','SWE_oland'],
    gotland:['SWE_gotland','SWE_kalmara'], saintAugustin:['CAN_r36cf','CAN_5'], suezCanal:['EGY_4','EGY_7'] };
  function endpoints(state, passage) {
    const ids = shores[passage.id];
    return ids.every((id, i) => state.provinces[id]?.countryId === passage.countries[i]) ? ids : passage.countries;
  }
  function between(a, b) {
    return Object.values(passages).find(p => a !== b && (p.districtOnly ? [shores[p.id]] : [p.countries, shores[p.id]]).some(pair => pair.includes(a) && pair.includes(b))) || null;
  }
  function exists(state, passage) {
    if (passage?.districtOnly) return shores[passage.id].every((id,i) => state.provinces?.[id]?.countryId === passage.countries[i]) &&
      (passage.id !== 'alandWest' || !!state.provinces.SWE.cityId || !!state.provinces.SWE.city);
    if (passage === passages.messina) return shores.messina.every(id => state.provinces?.[id]?.countryId === 'ITA');
    return !!passage && passage.countries.every(id => state.provinces?.[id]?.countryId === id);
  }
  function activeBlockaders(state, passage) {
    return (state.units || []).filter(unit => unit && navalTypes.has(unit.typeId) &&
      typeof unit.ownerId === 'string' && unit.ownerId && Number.isFinite(unit.hp) && unit.hp > 0 &&
      unit.status === 'idle' && unit.seaZoneId === passage.seaZoneId && unit.blockadePassageId === passage.id);
  }
  function isBlocked(state, passage, ownerId) {
    return activeBlockaders(state, passage).some(unit => unit.ownerId !== ownerId);
  }
  return { passages, navalTypes, between, endpoints, exists, activeBlockaders, isBlocked };
});
