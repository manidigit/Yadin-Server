import test from 'node:test';
import assert from 'node:assert/strict';
import {compare,decodeDelta} from '../web/js/ui/g23Preview.js';

function run(changes) {
  const live = {
    concepts:new Map([['a',{language_code:'fa',full_text:'بُعد',priority_stage:2,has_card:1}],['b',{language_code:'es',full_text:'la dimensión'}]]),
    translations:new Map(), contents:new Map(), concept_relations:new Map()
  };
  return compare({changes,review:{concepts:['a']}},live);
}

test('Exact text and shared dependencies',()=>{
  const result = run([
    ['concepts','a',{full_text:'بعد'},{full_text:'بَعد'}],
    ['translations','t',null,{es_public_id:'b',fa_public_id:'a'}],
    ['concepts','c',null,{language_code:'fa',full_text:'بُعد'}],
    ['contents','d',null,{concept_uuid:'absent'}]
  ]);
  assert.deepEqual(result.counts,{conflict:1,blocked:1,duplicate:1,missing:1});
  assert.equal(result.withCard,2);
});
test('Already applied, new targets and retirements',()=>{
  assert.deepEqual(run([
    ['concepts','a',{priority_stage:null},{priority_stage:2}],
    ['translations','t',null,{es_public_id:'b',fa_public_id:'c'}],
    ['concepts','c',null,{language_code:'fa',full_text:'بَعد'}],
    ['contents','gone',{content_text:'old'},null]
  ]).counts,{same:2,add:2});
});
test('Type and partial changes',()=>{
  assert.equal(run([['concepts','a',{priority_stage:'2'},{priority_stage:3}]]).counts.conflict,1);
  assert.equal(run([['concepts','a',{priority_stage:2},{priority_stage:3}]]).counts.edit,1);
});
test('Reject wrong archive before decompression',async()=>{
  await assert.rejects(decodeDelta(new Blob(['x'])));
  await assert.rejects(decodeDelta(new Blob([new Uint8Array(1528150)])));
});
