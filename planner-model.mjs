// Transparent priorities for this PvP-first Arcane guide. A score ranks candidates,
// it is not a predicted DPS increase. Comparisons use stats shared by both sources.
export function combatGear(gear, luffa) {
  const result = {...gear};
  const slots = ['leftTrinket', 'rightTrinket'];
  const carrot = slots.find(slot => gear[slot]?.id === 11122);
  if (carrot) {
    if (slots.some(slot => gear[slot]?.id === 19141)) delete result[carrot];
    else result[carrot] = {id:19141, ...luffa};
  }
  return result;
}

function score(item, pvp = false) {
  const stats = item?.stats || {};
  return (stats['Spell Power'] || 0) + (stats.Intellect || 0) * 0.35 +
    (pvp ? (stats.Stamina || 0) * 1.5 : 0);
}

export function validSnapshot(s) {
  return s?.version === 1 && s.character === 'shab-so' && Number.isFinite(Date.parse(s.updated)) &&
    s.gear && Object.keys(s.gear).length >= 8 && Object.values(s.gear).every(
      item => item && Number.isInteger(item.id) && typeof item.name === 'string' && item.stats &&
        Object.values(item.stats).every(Number.isFinite) && Array.isArray(item.bonus));
}

const TRACKED_QUESTS = [7463,7500,4903,4941,4974,6569,6602,8253];
export function parseReport(raw, catalog, now = Date.now()) {
  if (!raw || raw.length > 8192) throw Error('Paste the report selected by /shabguide.');
  let data;
  try { data = JSON.parse(raw); } catch { throw Error('The report is incomplete. Copy the entire selected line in WoW.'); }
  if (data?.version !== 1 || data.character !== 'shab-so') throw Error('Use a version 1 report from Shab So.');
  const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  if (!integer(data.captured, now / 1000 + 300) || data.captured < 1700000000)
    throw Error('The report has an invalid capture time.');
  if (!Array.isArray(data.owned) || data.owned.length > 100 || !data.owned.every(i => integer(i, 10000000)) ||
      !data.marks || !['Warsong','Arathi','Alterac','Darkspear'].every(k => integer(data.marks[k], 100000)) ||
      (data.honor != null && !integer(data.honor, 10000000)) || (data.rank != null && !integer(data.rank,14)) ||
      (data.completed != null && (!Array.isArray(data.completed) || !data.completed.every(q => TRACKED_QUESTS.includes(q)))))
    throw Error('Missing or invalid addon fields. Make a fresh export in game.');
  return {version:1, character:'shab-so', captured:data.captured, rank:data.rank ?? null, honor:data.honor ?? null,
    marks:Object.fromEntries(['Warsong','Arathi','Alterac','Darkspear'].map(k => [k,data.marks[k]])),
    owned:data.owned.filter(id => catalog.items[id] || [11122,260308].includes(id)), completed:data.completed ?? null};
}

const utilityTrinkets = [19141,11122,260308,274444];
const BOOTSTRAP_QUESTS = {7463:'dm-return',4903:'lbrs',4941:'wisdom',4974:'rend',6569:'eyes',6602:'amulet'};
export function recommend(snapshot, catalog, report, journal = new Set()) {
  const gear = combatGear(snapshot.gear, catalog.items[19141]);
  const owned = new Set([...Object.values(gear).map(v => v.id), ...(snapshot.acquiredPvp || []), ...(report?.owned || [])]);
  const completed = id => report?.completed?.includes(id) || journal.has(BOOTSTRAP_QUESTS[id]) ||
    (id === 7463 && journal.has('water'));
  const questKnown = Array.isArray(report?.completed);
  const rank = report?.rank != null && (snapshot.rank == null || report.captured * 1000 >= Date.parse(snapshot.updated))
    ? report.rank : snapshot.rank;
  const hitOf = item => item?.hit ?? catalog.items[item?.id]?.hit ?? 0;
  const equippedHit = Object.values(gear).reduce((sum,item) => sum + hitOf(item),0);
  const gearCap = 17 - 2 * (snapshot.precision ?? 0);
  function valueInSlot(item, removedHit) {
    const usefulHit = Math.max(0, gearCap - equippedHit + removedHit);
    return score(item) + 10 * Math.min(usefulHit, hitOf(item));
  }
  const bagOptions = new Map();
  function addBagItem(id, slot) {
    if (!owned.has(id)) return;
    const list = bagOptions.get(slot) || [];
    list.push({id,...catalog.items[id]});
    bagOptions.set(slot,list);
  }
  for (const run of catalog.dungeons) for (const t of run.targets) addBagItem(t.id,t.slot);
  for (const t of catalog.pvp) {
    addBagItem(t.id,t.slot);
    addBagItem(t.epic,t.slot);
  }
  const occupiedDamageTrinkets = new Set([...owned].filter(id =>
    (bagOptions.get('trinket') || []).some(item => item.id === id)));
  for (const slot of ['leftTrinket','rightTrinket']) {
    if (gear[slot] && !utilityTrinkets.includes(gear[slot].id)) occupiedDamageTrinkets.add(gear[slot].id);
  }
  const runs = [];
  for (const run of catalog.dungeons) {
    const reasons = [];
    if (run.key === 'dm-east' && !completed(7463)) reasons.push({gain:34, text:questKnown ? 'Learn rank-7 water from Arcane Refreshment.' : 'Rank-7 water is unconfirmed. Check the water goal if you already learned it.', quest:7463});
    if (run.key === 'lbrs' && !completed(4903) && !completed(4974) && !completed(6602))
      reasons.push({gain:15, text:'Advance the opening Horde Onyxia quest if still needed. Pick it up in Kargath first.',quest:4903});
    for (const target of run.targets) {
      if (owned.has(target.id)) continue;
      if ((run.key === 'temple' && completed(8253)) || (target.id === 18468 && completed(7500)) ||
          (target.id === 13968 && completed(4974))) continue;
      const item = catalog.items[target.id];
      let gain;
      let compare;
      if (target.slot === 'trinket') {
        const slot = ['leftTrinket','rightTrinket'].find(s => !gear[s] || utilityTrinkets.includes(gear[s].id));
        if (!slot || occupiedDamageTrinkets.size >= 2) continue;
        gain = target.id === 20036 ? 8 : 18;
        compare = gear[slot]?.name || 'empty trinket slot';
      } else if (target.slot === 'twohand') {
        const weaponHit = hitOf(gear.weapon) + hitOf(gear.offhand);
        const availableHit = Math.max(0, gearCap - equippedHit + weaponHit);
        const currentValue = score(gear.weapon) + score(gear.offhand) + 10 * Math.min(weaponHit, availableHit);
        gain = valueInSlot(item, weaponHit) - currentValue;
        compare = [gear.weapon?.name,gear.offhand?.name].filter(Boolean).join(' + ') || 'empty weapon slots';
      } else {
        const removedHit = hitOf(gear[target.slot]);
        const options = [gear[target.slot], ...(bagOptions.get(target.slot) || [])].filter(Boolean);
        const best = options.sort((a,b) => valueInSlot(b,removedHit)-valueInSlot(a,removedHit))[0];
        gain = valueInSlot(item,removedHit) - valueInSlot(best,removedHit);
        compare = best?.name || 'empty slot';
      }
      if (gain > 0) reasons.push({id:target.id, gain, text:target.source + ' · compare with ' + compare + '.'});
    }
    reasons.sort((a,b) => b.gain - a.gain);
    if (reasons.length) runs.push({...run, reasons, weight:reasons[0].gain + reasons.slice(1).reduce((sum,r) => sum+r.gain*0.35,0)});
  }
  runs.sort((a,b) => b.weight-a.weight);

  const isSet = slot => !['waist','wrist'].includes(slot);
  const bluePieces = catalog.pvp.filter(t => isSet(t.slot) && owned.has(t.id) && !owned.has(t.epic)).length;
  const epicPieces = catalog.pvp.filter(t => isSet(t.slot) && owned.has(t.epic)).length;
  function bonus(pieces, epic) {
    return (pieces >= 2 ? (epic ? 30 : 23) : 0) + (pieces >= (epic ? 3 : 4) ? 12 : 0) + (pieces >= 6 ? 16 : 0);
  }
  const buys = [];
  for (const t of catalog.pvp) {
    if (owned.has(t.epic)) continue;
    const upgrade = owned.has(t.id);
    if (upgrade && (rank == null || rank < t.rank)) continue;
    const item = catalog.items[upgrade ? t.epic : t.id];
    const required = upgrade ? t.sealCost : t.honor;
    const price = upgrade && owned.has(t.seal) ? 0 : required;
    const marks = upgrade ? 0 : t.marks;
    const options = [gear[t.slot], ...(bagOptions.get(t.slot) || [])].filter(Boolean);
    const best = options.sort((a,b) => score(b,true)-score(a,true))[0];
    const baseline = score(best,true);
    let gain = score(item,true) - baseline;
    if (isSet(t.slot)) {
      gain += bonus(bluePieces + (upgrade ? -1 : 1),false) - bonus(bluePieces,false);
      if (upgrade) gain += bonus(epicPieces+1,true)-bonus(epicPieces,true);
      if (!upgrade && bluePieces === 0) gain += 7;
    }
    if (t.slot === 'hand' && !upgrade) gain += 10; // Mana Shield utility.
    if (gain <= 0) continue;
    buys.push({id:upgrade ? t.seal : t.id, result:upgrade ? t.epic : null, useOwned:upgrade && !price,
      price, marks, bg:t.bg, rank:upgrade ? t.rank : 0, gain, baseline:best?.name || 'empty slot'});
  }
  if (!owned.has(274444) && rank >= 2) buys.push({id:274444,price:5250,marks:0,rank:2,gain:1000,baseline:'control-break trinket'});
  for (const b of buys) {
    b.honorLeft = report?.honor != null ? Math.max(0,b.price-report.honor) : null;
    b.marksLeft = !b.marks ? 0 : report ? Math.max(0,b.marks-report.marks[b.bg]) : null;
    b.ready = b.useOwned || (b.honorLeft === 0 && b.marksLeft === 0);
  }
  buys.sort((a,b) => Number(b.useOwned || false)-Number(a.useOwned || false) ||
    Number(b.ready)-Number(a.ready) || b.gain-a.gain);
  return {gear, runs, buys, rank, needsInsignia:!owned.has(274444), report};
}
