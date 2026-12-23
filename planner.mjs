import {parseReport, recommend, validSnapshot} from './planner-model.mjs';

const FEED = 'https://raw.githubusercontent.com/Shabbso/forever-mage-fieldguide/armory-data/armory.json';
const SNAPSHOT_KEY = 'shab-armory-v1';
const REPORT_KEY = 'shab-addon-v1';
const $ = id => document.getElementById(id);
const labels = {head:'Head',neck:'Neck',shoulder:'Shoulder',back:'Back',chest:'Chest',wrist:'Wrist',
  hand:'Hands',waist:'Waist',leg:'Legs',foot:'Feet',leftFinger:'Ring 1',rightFinger:'Ring 2',
  leftTrinket:'Trinket 1',rightTrinket:'Trinket 2',weapon:'Main hand',offhand:'Off-hand',ranged:'Wand',shirt:'Shirt',tabard:'Tabard'};
let catalog, snapshot, report;
let syncing = false, lastCheck = 0, editedPrecision = false, editedHit = false;
const when = date => new Date(date).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
function read(key) { try {return localStorage.getItem(key);} catch {return null;} }
function save(key, value) { try {localStorage.setItem(key, JSON.stringify(value));return true;} catch {return false;} }
function node(tag, ...children) {
  const el = document.createElement(tag);
  el.append(...children);
  return el;
}
function entity(id, name, kind = 'item', bonus = []) {
  const a = node('a', name || catalog.items[id]?.name || String(id));
  const record = kind + '=' + id + (bonus.length ? '&bonus=' + bonus.join(':') : '');
  a.href = 'https://www.wowhead.com/forever/' + record;
  a.dataset.wowhead = record + '&domain=forever';
  a.className = 'entity ' + kind;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}
function chapterLink(id, title) {
  const link = node('a', title);
  link.href = '#' + id;
  return link;
}
function displayPrice(buy) {
  if (buy.useOwned) return 'Seal already owned. Use it with the matching blue piece.';
  let price = buy.price.toLocaleString() + ' Honor';
  if (buy.marks) price += ' + ' + buy.marks + ' ' + buy.bg + ' marks';
  if (buy.id === 274444) price += ' + vendor coin charge';
  if (buy.rank) price += ' · Rank ' + buy.rank;
  if (buy.ready) return price + '. Your report covers the Honor and marks.';
  const needs = [];
  if (buy.honorLeft > 0) needs.push(buy.honorLeft.toLocaleString() + ' Honor');
  if (buy.marksLeft > 0) needs.push(buy.marksLeft + ' ' + buy.bg + ' marks');
  return price + '.' + (needs.length ? ' Still needed: ' + needs.join(' and ') + '.' : '');
}
function reasonText(reason) {
  if (reason.quest) return node('li',entity(reason.quest,reason.quest === 7463 ? 'Arcane Refreshment' : 'Warlord’s Command','quest'),' · ',reason.text);
  return node('li',entity(reason.id),' · ',reason.text);
}
function formatSlots(rawGear) {
  const entries = Object.entries(labels).map(([slot,label]) => {
    const item = rawGear[slot];
    if (!item) return node('tr',node('td',label),node('td','Empty'),node('td','—'));
    const stats = Object.entries(item.stats).map(([k,v]) => v+' '+k).concat(item.effects || []);
    return node('tr',node('td',label),node('td',entity(item.id,item.name,'item',item.bonus)),node('td',stats.join(' · ') || '—'));
  });
  $('armory-slots').replaceChildren(...entries);
}
function render() {
  if (!snapshot || !catalog) return;
  const journal = new Set([...document.querySelectorAll('[data-task]:checked')].map(el => el.dataset.task));
  const plan = recommend(snapshot,catalog,report,journal);
  const [buy] = plan.buys;
  const [best] = plan.runs;
  const summary = $('next-goals');
  summary.replaceChildren();
  function nextGoal(label, title, chapter, action, description) {
    const card = node('div', node('small', label), node('h4', title));
    card.className = 'next-goal';
    if (description) card.append(node('p', description));
    card.append(chapterLink(chapter, action));
    return card;
  }
  summary.append(nextGoal(
    buy?.ready ? 'PvP purchase available' : 'Next PvP target',
    buy ? entity(buy.id) : 'No eligible Honor upgrade',
    'battlegrounds', 'See cost and alternatives →', buy ? displayPrice(buy) : ''
  ));
  if (best) {
    const reason = best.reasons[0];
    summary.append(nextGoal('Next run', best.name, 'dungeons', 'See ranked runs →',
      reason.id ? entity(reason.id) : reason.text));
  } else {
    summary.append(nextGoal('Next run', 'No remaining dungeon upgrade', 'dungeons', 'Review dungeon targets →'));
  }
  const actual = ['leftTrinket','rightTrinket'].map(k=>snapshot.gear[k]?.name || 'Empty');
  const effective = ['leftTrinket','rightTrinket'].map(k=>plan.gear[k]?.name || 'Empty');
  summary.append(node('p',node('strong','Combat trinkets · '),effective.join(' + '),
    actual.join() !== effective.join() ? (effective.includes('Empty') ? '. Travel Carrot excluded; second combat trinket unknown.' : '. Luffa stands in for your equipped travel Carrot.') : '.'));
  const pvp = $('buy-plan');
  pvp.replaceChildren(node('p','Rank ',String(plan.rank ?? 'unknown'),
    report ? ' · Addon balances from '+when(report.captured*1000)+'.' : ' · Import a report to compare your Honor and marks against prices.'));
  if (plan.needsInsignia && (plan.rank == null || plan.rank < 2))
    pvp.append(node('p',node('strong','Next rank unlock · '),entity(274444),' at Rank 2. Reserve 5,250 Honor plus the coin charge if that is your immediate goal.'));
  if (buy?.id !== 274444 && plan.needsInsignia && plan.rank >= 2)
    pvp.append(node('p','Rank 2 unlock available · ',entity(274444),'. Save 5,250 Honor if you want the control break before another purchase.'));
  for (const [i,b] of plan.buys.slice(0,3).entries()) {
    const p = node('div',node('small',i === 0 ? 'Next purchase' : 'Alternative'),entity(b.id));
    p.className = 'purchase-row';
    if (b.result) p.append(' for ',entity(b.result));
    p.append(node('p',displayPrice(b)));
    if (b.id !== 274444) p.append(node('small','Compared with ',b.baseline,'.'));
    pvp.append(p);
  }
  if (!buy) pvp.append(node('p','No eligible improvement in the tracked rare pieces, seals or insignia. Recheck after gaining rank or changing equipment.'));
  pvp.append(node('p','Ready purchases come first. Armor compares Stamina, spell power and Intellect, with bonuses for set thresholds and the gloves’ shield effect. Owned items count toward reachable sets. Inspect other stats and equipped bonuses before buying.'));
  const runs = $('run-plan');
  runs.replaceChildren();
  for (const [i,run] of plan.runs.slice(0,4).entries()) {
    runs.append(node('h4',(i+1)+'. '+run.name),node('ul',...run.reasons.map(reasonText)));
  }
  if (!best) runs.append(node('p','No remaining target in this dungeon list. Look at raid rewards or use the field notes for other objectives.'));
  formatSlots(snapshot.gear);
  $('gear-asof').textContent = 'Blizzard equipment as of '+when(snapshot.updated)+'. These are the actual logout slots. Combat planning substitutes Luffa only for Carrot.';
  if (!editedPrecision && Number.isInteger(snapshot.precision)) {
    $('precision').value = snapshot.precision;
    $('precision').dispatchEvent(new Event('input',{bubbles:true}));
  }
  if (!editedHit && Object.values(snapshot.gear).every(item => Number.isFinite(item.hit))) {
    $('hit').value = Number(Object.values(snapshot.gear).reduce((sum,item) => sum + item.hit,0).toFixed(1));
    $('hit').dispatchEvent(new Event('input',{bubbles:true}));
  }
  $('forget-report').hidden = !report;
  for (const section of [summary,pvp,runs,$('armory-slots')]) window.WH?.Tooltips?.attachTouchTooltips?.(section);
}
function describeReport() {
  $('report-status').textContent = report ?
    'Applied '+when(report.captured*1000)+' · '+report.owned.length+' tracked items observed · Honor '+(report.honor ?? 'unavailable')+
      '. Balances reflect the export time.' : 'No addon report applied.';
}
async function loadJSON(url) {
  const response = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('Source unavailable');
  return response.json();
}
async function refresh() {
  if (syncing || !catalog) return;
  syncing=true;
  $('refresh-feed').disabled=true;
  $('planner-status').textContent='Checking the published armory feed…';
  try {
    const latest=await loadJSON(FEED+'?t='+Math.floor(Date.now()/60000));
    if (!validSnapshot(latest)) throw Error('Invalid snapshot');
    if (!snapshot || Date.parse(latest.updated)>=Date.parse(snapshot.updated)) {
      snapshot=latest;
      save(SNAPSHOT_KEY,snapshot);
    }
    $('planner-status').textContent='Blizzard updated '+when(snapshot.updated)+' · Feed checked '+when(Date.now())+'.';
  } catch {
    $('planner-status').textContent=snapshot ? 'Feed unavailable. Showing saved Blizzard equipment from '+when(snapshot.updated)+'.' :
      'Equipment unavailable. The field notes below are still accessible.';
  } finally {
    lastCheck=Date.now();
    syncing=false;
    $('refresh-feed').disabled=false;
    render();
  }
}
function updateCalculator() {
  if (!report) return;
  const option = $('purchase-item').value.split(',');
  if (report.honor != null) $('honor').value = report.honor;
  if (option[2] in report.marks) $('marks').value = report.marks[option[2]];
  $('honor').dispatchEvent(new Event('input',{bubbles:true}));
}
$('purchase-item').addEventListener('change', updateCalculator);
$('hit').addEventListener('input', event => {if (event.isTrusted) editedHit=true;});
$('precision').addEventListener('change', () => {editedPrecision=true;});
$('refresh-feed').addEventListener('click', refresh);
$('import-report').addEventListener('click', () => {
  try {
    if (!catalog) throw Error('Wait for the guide data to load.');
    const next=parseReport($('addon-report').value,catalog);
    if (report && next.captured < report.captured) throw Error('This report predates the applied report. Copy a fresh export.');
    report=next;
    const stored=save(REPORT_KEY,report);
    $('addon-report').value='';
    updateCalculator();render();describeReport();
    if (!stored) $('report-status').append(' Browser storage unavailable; applied for this visit.');
  } catch (error) { $('report-status').textContent=error.message; }
});
$('forget-report').addEventListener('click', () => {
  report=null;
  try {localStorage.removeItem(REPORT_KEY);} catch {}
  $('honor').value=0; $('marks').value=0;
  $('honor').dispatchEvent(new Event('input',{bubbles:true}));
  render();describeReport();
});
document.addEventListener('change',event=>{if(event.target.matches('[data-task]')) render();});
window.addEventListener('storage', event=>{
  if (event.key==='shab-so-mage-guide-v1') render();
  if (event.key===REPORT_KEY && catalog) {
    try {report=event.newValue ? parseReport(event.newValue,catalog) : null;} catch {return;}
    updateCalculator();render();describeReport();
  }
});
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden && Date.now()-lastCheck>10*60*1000) refresh();
});
async function start() {
  catalog=await loadJSON('./data/targets.json');
  try {
    const saved=JSON.parse(read(SNAPSHOT_KEY));
    if (validSnapshot(saved)) snapshot=saved;
  } catch {}
  try {
    const bundled=await loadJSON('./data/armory.json');
    if (validSnapshot(bundled) && (!snapshot || Date.parse(bundled.updated)>Date.parse(snapshot.updated))) snapshot=bundled;
  } catch {}
  try {const raw=read(REPORT_KEY); if(raw) report=parseReport(raw,catalog);} catch {}
  updateCalculator();render();describeReport();
  await refresh();
}
start().catch(()=>{$('planner-status').textContent='Planner data could not load. Reload the guide to try again.';});
