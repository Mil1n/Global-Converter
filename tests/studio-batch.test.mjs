import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBatch,parseBatchNumber,convertBatch,batchCsv,spreadsheetCell,BATCH_LIMITS,numericCategories} from '../src/studio-batch.js';

const cfg={category:'length',from:'meter',to:'centimeter',column:1};
test('auto preserves decimal commas and parses semicolon/tab data',()=>{
  let p=parseBatch('1,5\n2,75\n3');
  assert.deepEqual(p.rows,[['1,5'],['2,75'],['3']]);
  assert.deepEqual(convertBatch(p,cfg).records.map(r=>r.result),[150,275,300]);
  p=parseBatch('id;amount\nA;1,5\nB;2,25',{header:true});
  assert.deepEqual(p.headers,['id','amount']);assert.deepEqual(p.rows,[['A','1,5'],['B','2,25']]);
  assert.deepEqual(parseBatch('id\tamount\nA\t3').rows,[['id','amount'],['A','3']]);
});
test('explicit comma CSV supports BOM, CRLF, escaped quotes, delimiters and embedded lines',()=>{
  const p=parseBatch('\uFEFFid,value,note\r\n"001","12,5","a,b; c"\r\n"002","2","a""b\r\nc"\r\n',{separator:'comma',header:true});
  assert.deepEqual(p.rows,[['001','12,5','a,b; c'],['002','2','a"b\nc']]);
  assert.equal(p.width,3);
  assert.throws(()=>parseBatch('a,"b',{separator:'comma'}),/invalidCSV/);
  assert.throws(()=>parseBatch('a,"b"x',{separator:'comma'}),/invalidCSV/);
});
test('number validation supports decimal styles, exponent, signs and grouped spaces',()=>{
  for(const [input,n] of [['1,25',1.25],['1.25',1.25],['1 234,5',1234.5],['1\u202f234.5',1234.5],['−40',-40],['.5',.5],['2e3',2000]])assert.equal(parseBatchNumber(input),n);
  for(const input of ['1,234.5','2 3','1 00','5m','NaN','Infinity','1e999','', '=2+2','0x12'])assert.throws(()=>parseBatchNumber(input),/badNumber/);
});
test('per-row conversion errors preserve valid values, uneven rows and headers',()=>{
  const p=parseBatch('id;amount\nA;1,25\nB;oops\nC\nD;-5\nE;0',{header:true});
  const result=convertBatch(p,{...cfg,column:2});
  assert.deepEqual(result.records.map(r=>[r.row,r.result,r.error]),[[2,125,''],[3,null,'badNumber'],[4,null,'missing'],[5,null,'negative'],[6,0,'']]);
});
test('numeric special categories use established engine; nonnumeric excluded',()=>{
  const p=parseBatch('-40\n0\n100');
  const r=convertBatch(p,{category:'temperature',from:'celsius',to:'fahrenheit'});
  assert.deepEqual(r.records.map(r=>r.result),[-40,32,212]);
  assert.equal(convertBatch(parseBatch('0'),{category:'fuel',from:'l100',to:'mpg'}).records[0].error,'positive');
  assert.ok(!numericCategories.includes('timezone')&&!numericCategories.includes('radix')&&!numericCategories.includes('color'));
  assert.throws(()=>convertBatch(p,{category:'color',from:'hex',to:'rgb'}),/unsupported/);
  assert.throws(()=>convertBatch(p,{...cfg,column:0}),/invalidColumn/);
});
test('bounds enforced including UTF-8 bytes and header row',()=>{
  assert.throws(()=>parseBatch('я'.repeat(50001)),/tooLarge/);
  assert.equal(parseBatch(Array(BATCH_LIMITS.rows).fill('1').join('\n')).rows.length,500);
  assert.throws(()=>parseBatch(Array(501).fill('1').join('\n')),/tooMany/);
  assert.equal(parseBatch('value\n'+Array(500).fill('1').join('\n'),{header:true}).rows.length,500);
  assert.throws(()=>parseBatch(Array(31).fill('1').join(';')),/tooMany/);
  assert.throws(()=>parseBatch('onlyHeader',{header:true}),/empty/);
});
test('CSV export preserves source rows and blocks formula text in arbitrary columns',()=>{
  const p=parseBatch('id;amount;note\n001;1,5;"=HYPERLINK(""x"")"\n002;bad;" @SUM(1)"\n003;2;"quoted;text"',{header:true});
  const csv=batchCsv(convertBatch(p,{...cfg,column:2}),'en');
  const back=parseBatch(csv,{separator:'comma',header:true});
  assert.deepEqual(back.headers,['id','amount','note','Result (cm)','Error']);
  assert.deepEqual(back.rows[0],['001','1,5',"'=HYPERLINK(\"x\")",'150','']);
  assert.equal(back.rows[1][2],"' @SUM(1)");
  assert.match(back.rows[1][4],/number/i);
  assert.equal(back.rows[2][2],'quoted;text');
});
test('spreadsheet guard accepts finite numeric signed fields, escaping dangerous text and invisible leading characters',()=>{
  assert.equal(spreadsheetCell(-1),'"-1"');
  assert.equal(spreadsheetCell('−1'),'"−1"');
  assert.equal(spreadsheetCell('001'),'"001"');
  assert.equal(spreadsheetCell(' +3 '),'"3"');
  for(const s of ['=1+2','\t=1','\u200b+1+2','-1+2','＠x','\rx'])assert.ok(spreadsheetCell(s).startsWith("\"'"),JSON.stringify(s));
  assert.equal(spreadsheetCell('a"b'),'"a""b"');
});
