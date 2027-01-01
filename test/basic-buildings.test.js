'use strict';
const world = require('../src/world-operations');
const cities = require('../src/cities');
const economy = require('../src/city-economy');
function fixture() {
  const state = { provinces:{ A:{city:'Harbor',capital:true,coastal:true,population:5,ownerId:'a',neighbors:['B']}, B:{city:'Hill',population:4,ownerId:'b',neighbors:['A']} }, players:[{ownerId:'a',country:'A',cash:5000},{ownerId:'b',country:'B',cash:5000}] };
  world.initializeWorld(state,0);
  for (const player of state.players) player.stockpile = { manpower: 1000, supplies: 1000, components: 1000, fuel: 0, research: 0, electronics: 0 };
  state.economy.dayLengthMs=1000;return state;
}
test('coastal capital seeds and inland restrictions; production requires army base',()=>{
 const s=fixture();
 expect(economy.forecast(s,cities.ownerOf).get('a').cash).toBe(62.5);
 expect(cities.upgrade(s,'b','city:B','port',1,0).error).toMatch(/coast/i);
 expect(world.recruitInfantry(s,'b','B',0).error).toMatch(/Army Base/);
 const job=cities.upgrade(s,'b','city:B','army',1,0).order;
 world.advanceWorld(s,job.readyAt,1000);
 expect(world.recruitInfantry(s,'b','B',job.readyAt).unit.status).toBe('queued');
});
test('hospital growth, healing, manpower and industry stack by completed level only',()=>{
 const s=fixture();const b=s.units[1];b.hp=1;b.maxHp=100;
 for(const [type,level] of [['hospital',3],['industry',2],['recruitment',1],['fort',3]])s.buildings[type]={cityId:'city:B',type,level};
 expect(world.attackUnit(s,'a',s.units[0].id,b.id,0).damage).toBeCloseTo(1/3.32);
 world.advanceWorld(s,1000,1000);
 expect(b.hp).toBeCloseTo(26-1/3.32);
 expect(s.players[1].cash).toBe(5050);
 expect(s.players[1].stockpile.manpower).toBeGreaterThan(4);
 expect(s.cities['city:B'].growth).toBe(1300);
 world.advanceWorld(s,8000,1000);expect(s.cities['city:B'].population).toBe(5);
});
