// Run with Node 22. Uses only public read endpoints. No credentials or database writes.
// node scripts/audit-relations.mjs before.json
// node scripts/audit-relations.mjs after.json before.json
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const base = 'https://yadin.manico.es/yadin/api/v1/vocabulary/';
async function read(path) {
  const res = await fetch(base + path, {signal: AbortSignal.timeout(60000)});
  if (!res.ok) throw Error(path + ' HTTP ' + res.status);
  return res.json();
}
const pair = (a,b) => [a,b].sort().join('/');
function audit(words, links) {
  const byId = new Map(words.map(w=>[w.id,w]));
  const taken = new Set(), pairs = new Map(), index = new Map();
  for (const word of words) {
    const term = word.es.toLowerCase().trim().replace(/^(el|la|los|las|un|una) /,'');
    if (!index.has(term)) index.set(term,[]);
    index.get(term).push(word);
  }
  for (const {sourceConceptId:a,targetConceptId:b,relationType:type,isBidirectional:bi} of links) {
    assert(a !== b && byId.has(a) && byId.has(b));
    assert.equal(bi,['CONTRAST','RELATED_TO','SYNONYM','ANTONYM'].includes(type));
    const key = pair(a,b);
    if (!pairs.has(key)) pairs.set(key,new Set());
    pairs.get(key).add(type);
    taken.add(a);
    taken.add(b);
  }
  const conflicts = [...pairs].filter(([,s]) => s.has('ANTONYM') && s.has('SYNONYM')).map(([p])=>p);
  const unlinked = {};
  for (const w of words) if (!taken.has(w.id)) (unlinked[w.level] ??= []).push(w.id);
  const masks = new Map(), candidates = [];
  for (const [s,rows] of index) {
    if (rows.length!==1 || rows[0].kind!=='WORD' || !/^[a-záéíóúñü]{4,}$/.test(s)) continue;
    const id = rows[0].id;
    for (let i=0;i<s.length;i++) {
      const key = s.slice(0,i)+'_'+s.slice(i+1);
      const others = masks.get(key) || [];
      for (const other of others) if (!pairs.has(pair(id,other))) candidates.push([id,other]);
      masks.set(key,[...others,id]);
    }
  }
  return {unlinked,conflicts,candidates};
}
async function main() {
  const [output,prev] = process.argv.slice(2);
  assert(output, 'Provide a new output file name');
  const first = await read('manifest');
  async function pages(path,limit) {
    const entries = new Map(), cursors = new Set();
    let cursor = '0';
    do {
      assert(!cursors.has(cursor));
      cursors.add(cursor);
      const page = await read(path+'?cursor='+encodeURIComponent(cursor)+'&limit='+limit);
      assert.equal(page.revisionNumber,first.revisionNumber);
      for (const row of page.items) entries.set(row.id,row);
      cursor = page.hasMore ? page.nextCursor : null;
    } while (cursor != null);
    return [...entries.values()];
  }
  const words = (await pages('snapshot',500)).map(w=>({id:w.id,level:w.defaultDifficulty,kind:w.entryType,
    es:w.contents.find(c=>c.languageCode==='es')?.text || '',fa:w.contents.filter(c=>c.languageCode==='fa').map(c=>c.text)}));
  const links = await pages('relations',1000);
  assert.equal(first.revisionNumber,(await read('manifest')).revisionNumber);
  assert.equal(words.length,first.conceptCount);
  assert.equal(links.length,first.relationsCount);
  const report = {revision:first.revisionNumber, words, links, ...audit(words,links)};
  if (prev) {
    const before = JSON.parse(readFileSync(prev,'utf8'));
    const old = new Map(before.links.map(l=>[l.id,l]));
    const now = new Map(links.map(l=>[l.id,l]));
    report.added = links.filter(l=>!old.has(l.id)).map(l=>l.id);
    report.removed = before.links.filter(l=>!now.has(l.id)).map(l=>l.id);
    report.changed = links.filter(l=>old.has(l.id) && JSON.stringify(old.get(l.id))!==JSON.stringify(l)).map(l=>l.id);
  }
  writeFileSync(output, JSON.stringify(report,null,2), {flag:'wx'});
  console.log(first.revisionNumber,words.length,links.length,report.conflicts.length,report.candidates.length);
}
await main();
