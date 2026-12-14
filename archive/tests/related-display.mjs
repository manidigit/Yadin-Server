import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../../web/js/domain/relatedReview.js', import.meta.url), 'utf8');
const { studySections, deduplicateConceptRelations, relationScore, orderRelatedReview } =
  await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));

function check(condition, name) { if (!condition) throw Error(name); }
const link = (id, type) => ({ relatedConceptId:id, relatedConcept:{id}, relatedEs:'igual', relationType:type });
const labels = {CONTRAST:'contrast', RELATED_TO:'other'};
for (const n of [1, 3, 30]) {
  const links = Array.from({length:n}, (_, i) => link('id'+i, 'RELATED_TO'));
  const sections = studySections('owner', links, [], x=>x, labels);
  check(sections[0].items.length === n, 'homographs and long lists');
}
const merged = deduplicateConceptRelations([
  link('b','ANTONYM'), link('c','SYNONYM'), {...link('a','RELATED_TO'), source:'USER'},
  {...link('a','CONTRAST'), note:'difference'}, link('owner','RELATED_TO')
]);
const group = {type:'ROOT_FAMILY',titleFa:'family',members:[
  {conceptId:'a',concept:{primaryEs:'igual'}}, {conceptId:'d',concept:{primaryEs:'otra'}}]};
const sections = studySections('owner',merged,[group],x=>x,labels);
check(sections.map(s=>s.rank).join() === '0,1,2,3','display order and self exclusion');
check(sections.flatMap(s=>s.items).length === 4,'deduplicate across groups');
const row = sections[0].items[0];
check(row.tags.size === 3 && row.notes.has('difference'),'personal link and note preserved');
check(merged.find(x=>x.relatedConceptId==='a').blocksPromotion,'spacing guard');
check(relationScore('CONTRAST',1) === 0 && relationScore('SYNONYM',1) === 0,'interference');
check(orderRelatedReview(['a','b','c'],()=>new Map([['c',1]]),id=>id==='a'?0:1).join()==='a,b,c','due tier');
