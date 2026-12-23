import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {combatGear, parseReport, recommend} from '../planner-model.mjs';

function data(file) {return JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url)));}
const cat=data('targets.json');
function fixture() {
  const s=data('armory.json');
  s.rank=0;
  s.acquiredPvp=[];
  return s;
}
function addon(fields={}) {
  return parseReport(JSON.stringify({version:1,character:'shab-so',captured:Math.floor(Date.now()/1000),
    owned:[],honor:0,marks:{Warsong:0,Arathi:0,Alterac:0,Darkspear:0},...fields}),cat);
}
test('Carrot can occupy either slot. Luffa is never duplicated or substituted for new combat gear.',()=>{
  for(const [travel,other] of [['leftTrinket','rightTrinket'],['rightTrinket','leftTrinket']]){
    const gear={[travel]:{id:11122},[other]:{id:274444}};
    assert.equal(combatGear(gear,cat.items[19141])[travel].id,19141);
    assert.equal(gear[travel].id,11122);
    gear[other]={id:19141};
    assert.equal(combatGear(gear,cat.items[19141])[travel],undefined);
    gear[travel]={id:274444};
    assert.deepEqual(combatGear(gear,cat.items[19141]),gear);
  }
});
test('water and book completion remove the library goal; equipped or carried target removes repeat farm',()=>{
  const s=fixture();
  let plan=recommend(s,cat,addon({completed:[7463,7500],owned:[13938]}));
  assert.ok(!plan.runs.some(r=>r.key==='dm-east'));
  assert.ok(!plan.runs.flatMap(r=>r.reasons).some(r=>r.id===13938));
  s.gear.ranged={id:999999,name:'Raid wand',stats:{'Spell Power':60}};
  plan=recommend(s,cat,null,new Set(['dm-return']));
  assert.ok(!plan.runs.flatMap(r=>r.reasons).some(r=>r.id===13938 || r.quest===7463));
});
test('a staff must beat both weapon slots combined',()=>{
  const s=fixture();
  s.gear.weapon={id:1,stats:{'Spell Power':50}};
  s.gear.offhand={id:2,stats:{'Spell Power':40}};
  assert.ok(!recommend(s,cat,null).runs.some(r=>r.key==='shapers'));
});
test('gear and rank alter PvP goals; wallet distinguishes affordable pieces and owned seals',()=>{
  const s=fixture();
  assert.notEqual(recommend(s,cat,null).buys[0].id,274444);
  s.rank=2;
  assert.equal(recommend(s,cat,null).buys[0].id,274444);
  s.acquiredPvp=[274444];
  const report=addon({honor:6350,marks:{Warsong:0,Arathi:10,Alterac:0,Darkspear:0}});
  const buys=recommend(s,cat,report).buys;
  assert.equal(buys[0].id,272680);assert.equal(buys[0].ready,true);
  s.gear.shoulder={id:11,name:'Raid shoulders',stats:{Stamina:60,'Spell Power':60}};
  assert.ok(!recommend(s,cat,report).buys.some(b=>b.id===272680));
  s.rank=10;
  const upgrade=recommend(s,cat,addon({owned:[272455,275239]})).buys[0];
  assert.equal(upgrade.id,275239);assert.ok(upgrade.useOwned);
  assert.ok(!recommend(s,cat,addon({owned:[272505]})).buys.some(b=>[275239,272455].includes(b.id)));
});
test('invalid imports are rejected and older rank observations cannot supersede the armory',()=>{
  assert.throws(()=>addon({character:'alt'}));assert.throws(()=>addon({honor:-1}));
  assert.throws(()=>addon({marks:{Warsong:10}}));assert.throws(()=>parseReport('truncated',cat));
  const s=fixture();s.rank=4;
  assert.equal(recommend(s,cat,addon({rank:0,captured:1701000000})).rank,4);
});
