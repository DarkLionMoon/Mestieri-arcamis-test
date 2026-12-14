import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'data/mestieri.js';
const YML = '.github/workflows/lighthouse-performance.yml';
const LADDER = {alchimista:[25,100],architetto:[70,250],artigiano:[40,200],artista:[40,200],falegname:[40,200],meccanico:[12,100],metallurgo:[40,200],oste:[5,25],sarto:[40,200]};
const COMMON = new Set(['Spellwoven Robe']);
const TOOLS = ['+1 Tools of the Master','https://5e.tools/items.html#%2B1%20tools%20of%20the%20master_exploringeberron24','Se usati per craftare riducono i DT necessari di 1. I DT del crafting non possono scendere sotto 1.'];
let text = readFileSync(FILE, 'utf8');
const CAT = new Function(text + '\nreturn MESTIERI;')();
const key = s => String(s || '').toLowerCase().replace(/×/g, 'x').replace(/[^a-z0-9+]/g, '');
const existing = new Map(CAT.map(m => [m.id, new Set(m.livelli.flatMap(l => l.items.map(i => key(i.n))))]));
const mat = (prof, name) => {
  const n = name.toLowerCase();
  if (prof === 'sarto') return /boots|gloves|belt|collar|cap of|scholar|slippers|bracers|marchers/.test(n) ? 'Cuoio Pregiato' : 'Tessuto Pregiato';
  if (prof === 'artigiano') {
    if (/ring|amulet|bangle|gilder|charm|signet|brooch|compass|headband|circlet|magnifier/.test(n)) return 'Argento e Gemme';
    if (/deck|card|primer|guide|book/.test(n)) return 'Carta e Inchiostro';
    if (/belt|boots|gloves/.test(n)) return 'Cuoio Pregiato';
    if (/bottle|jug|vessel|ammunition|dust/.test(n)) return 'Vetro e Metallo';
    return 'Materiali Pregiati';
  }
  return {alchimista:'Vetro Incantato',architetto:'Pietra Lavorata',artista:'Carta e Pigmenti',falegname:'Legno Pregiato',meccanico:'Ottone e Ingranaggi',metallurgo:'Acciaio Forgiato',oste:'Ingredienti Pregiati'}[prof];
};
const findEnd = (src, open) => {
  const pairs = {'[':']','{':'}'};
  const stack = [];
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      for (i++; i < src.length && src[i] !== q; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === ']' || c === '}') { stack.pop(); if (!stack.length) return i; }
  }
  throw new Error('parentesi non chiuse');
};
const levels = (src, prof) => {
  const s = src.indexOf("  { id:'" + prof + "'");
  if (s < 0) throw new Error('mestiere assente: ' + prof);
  const o = src.indexOf('livelli: [', s);
  if (o < 0) throw new Error('livelli assenti: ' + prof);
  const open = o + 'livelli: '.length;
  return {open, close: findEnd(src, open)};
};
const itemsRange = (src, prof, lv) => {
  const r = levels(src, prof);
  const needle = '{ lv:' + lv + ', items:[';
  const i = src.slice(r.open, r.close).indexOf(needle);
  if (i < 0) throw new Error('livello assente: ' + prof + ' ' + lv);
  const open = r.open + i + needle.length - 1;
  return {open, close: findEnd(src, open)};
};
const rows = readFileSync('work/items.txt', 'utf8').split('\n').map(l => l.trim()).filter(Boolean).map(l => l.split('|'));
const list = rows.map(r => ({prof: r[0].trim(), name: r[1].trim(), url: r[2].trim(), desc: (r[3] || '').trim()}));
for (const prof of Object.keys(LADDER)) list.push({prof, name: TOOLS[0], url: TOOLS[1], desc: TOOLS[2]});
const pending = new Map();
const added = new Map(Object.keys(LADDER).map(p => [p, new Set()]));
const skipped = [];
let count = 0;
for (const it of list) {
  const prof = it.prof;
  if (!LADDER[prof]) throw new Error('mestiere sconosciuto: ' + prof);
  if (existing.get(prof).has(key(it.name)) || added.get(prof).has(key(it.name))) { skipped.push(prof + ': ' + it.name); continue; }
  added.get(prof).add(key(it.name));
  const common = COMMON.has(it.name);
  const lv = common ? 1 : 2;
  const costo = LADDER[prof][common ? 0 : 1];
  const mp = common ? costo : Math.round(costo * 0.8);
  const ms = costo - mp;
  const ml = CAT.find(m => m.id === prof).materLav;
  const dt = ml.slice(lv - 1).map(c => Math.ceil(costo / c));
  const parts = ['n:' + JSON.stringify(it.name), 'mp:' + JSON.stringify(mp + ' MO ' + mat(prof, it.name)), 'ms:' + JSON.stringify(ms > 0 ? ms + ' MO Polvere Arcana' : '—'), 'tip:' + JSON.stringify(common ? 'Comune' : 'Non Comune')];
  if (it.desc) parts.push('desc:' + JSON.stringify(it.desc));
  parts.push('url:' + JSON.stringify(it.url), 'costo:' + costo, 'vend:' + costo * 2, 'dt:[' + dt.join(',') + ']');
  const literal = '{' + parts.join(', ') + '}';
  if (!pending.has(prof)) pending.set(prof, new Map());
  if (!pending.get(prof).has(lv)) pending.get(prof).set(lv, []);
  pending.get(prof).get(lv).push(literal);
  count++;
}
for (const [prof, byLv] of pending) {
  for (const lv of [...byLv.keys()].sort((a, b) => b - a)) {
    const r = itemsRange(text, prof, lv);
    const lineStart = text.lastIndexOf('\n', r.close) + 1;
    const indent = text.slice(lineStart, r.close).trim() === '' ? text.slice(lineStart, r.close) : '';
    const at = indent ? lineStart : r.close;
    text = text.slice(0, at) + byLv.get(lv).map(l => '        ' + l + ',\n').join('') + indent + text.slice(at + indent.length);
  }
}
writeFileSync(FILE, text);
writeFileSync(YML, readFileSync(YML, 'utf8').replace('mestieri-arcamis-test.pages.dev', 'mestieri-arcamis.pages.dev'));
console.log('Aggiunti ' + count + ' oggetti. Saltati ' + skipped.length);
if (skipped.length) console.log(skipped.join('\n'));
