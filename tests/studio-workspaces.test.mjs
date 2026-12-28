import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWorkspaces,TOOL_IDS} from '../src/studio.js';
test('defaults and travel workspace filter',()=>{
 assert.deepEqual(normalizeWorkspaces(null),{active:'all',selected:TOOL_IDS[0],custom:[]});
 assert.equal(normalizeWorkspaces({active:'travel',selected:'custom'}).selected,'finance');
});
test('custom workspace names, IDs, choices and duplicate validation',()=>{
 let input={active:'custom-good',selected:'custom',custom:[
  {id:'custom-good',name:'Study',tools:['custom','bad','batch','batch']},
  {id:'custom-good',name:'Duplicate',tools:['finance']},
  {id:'all',name:'Override',tools:['batch']},
  {id:'custom-nothing',name:'Empty',tools:['bad']}
 ]};let out=normalizeWorkspaces(input);
 assert.equal(out.active,'custom-good');assert.equal(out.selected,'custom');assert.deepEqual(out.custom,[{id:'custom-good',name:'Study',tools:['custom','batch']}]);
});
test('workspace bound and invalid selection',()=>{
 const custom=Array.from({length:20},(_,i)=>({id:'custom-'+i,name:'x'.repeat(50),tools:['clocks']}));
 const data=normalizeWorkspaces({active:'custom-19',custom,selected:'unknown'});
 assert.equal(data.custom.length,8);assert.equal(data.custom[0].name.length,40);assert.equal(data.active,'all');assert.equal(data.selected,'batch');
});
