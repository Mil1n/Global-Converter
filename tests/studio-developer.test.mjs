import test from 'node:test';
import assert from 'node:assert/strict';
import {jsonToCsv,csvToJson,parseCsv,guardCsvFormula,urlEncode,urlDecode,utf8ToBase64,base64ToUtf8,timestamp,parseColor,colorPalette} from '../src/studio-developer.js';

test('flat JSON -> CSV handles headers, escaped quotes, separators and missing values',()=>{
  const text=jsonToCsv(JSON.stringify([{name:'Ada, A',note:'line\n"quote"',count:1},{name:'Bob',other:true}]));
  assert.equal(text,'name,note,count,other\r\n"Ada, A","line\n""quote""",1,\r\nBob,,,true');
  assert.deepEqual(JSON.parse(csvToJson(text)),[{name:'Ada, A',note:'line\n"quote"',count:'1',other:''},{name:'Bob',note:'',count:'',other:'true'}]);
  assert.equal(jsonToCsv('[{"name":"a;b"}]',';'),'name\r\n"a;b"');
  assert.deepEqual(parseCsv('\ufeffa;b\r\n1;2\r\n',';'),[['a','b'],['1','2']]);
});
test('spreadsheet formula guard includes dangerous header/text and whitespace prefixes',()=>{
  assert.equal(guardCsvFormula(' \t=HYPERLINK("x")'),"' \t=HYPERLINK(\"x\")");
  assert.equal(guardCsvFormula('\tvalue'),"'\tvalue");
  assert.equal(guardCsvFormula('-1+2'),"'-1+2");
  assert.equal(guardCsvFormula('ordinary'),'ordinary');
  assert.equal(jsonToCsv('[{"=x":"@SUM(A1)","number":-5}]'),"'=x,number\r\n'@SUM(A1),-5");
  assert.throws(()=>jsonToCsv('[{"=x":1,"\\u0027=x":2}]'),/header/);
});
test('invalid/nested JSON, unsafe integers, reserved headers, malformed CSV and inconsistent rows rejected',()=>{
  for(const s of ['{}','[null]','[{"a":{}}]','[{"a":[]}]','[{"__proto__":1}]','[{"constructor":1}]','[{}]','[{"a":9007199254740993}]','[{"a":1e999}]','not JSON'])assert.throws(()=>jsonToCsv(s));
  for(const s of ['a,a\n1,2','__proto__,b\n1,2','a,b\n1','a\n"unfinished','a\n"x"junk','a\nx"bad'])assert.throws(()=>csvToJson(s));
  assert.deepEqual(parseCsv('a,b\r\n"one\r\ntwo","""quoted"""\r\n'),[['a','b'],['one\r\ntwo','"quoted"']]);
  assert.throws(()=>jsonToCsv('x'.repeat(262145)),/limit/);
});
test('URL component conversion is strict and plus stays literal',()=>{
  const value='Привіт 🌍 + &=?';
  assert.equal(urlDecode(urlEncode(value)),value);
  assert.equal(urlDecode('a+b'),'a+b');
  assert.equal(urlEncode('a+b'),'a%2Bb');
  for(const text of ['%','%GG','%E0%A4%A','%FF'])assert.throws(()=>urlDecode(text),/url/);
  assert.throws(()=>urlEncode('\ud800'));
});
test('Unicode UTF-8 Base64 preserves BOM and rejects bad padding, UTF-8 and unused bits',()=>{
  const s='\ufeffHello — Україна 🧑‍💻';
  assert.equal(base64ToUtf8(utf8ToBase64(s)),s);
  assert.equal(utf8ToBase64(''), '');
  assert.equal(base64ToUtf8(''),'');
  assert.equal(utf8ToBase64('é'),'w6k=');
  for(const value of ['abc','Zg=','Zg===','Zh==','Zm9=','Zg==\n','_A==','/w=='])assert.throws(()=>base64ToUtf8(value));
  assert.throws(()=>utf8ToBase64('\udfff'));
});
test('ISO timestamps require explicit zone, validate leap day, and normalize UTC',()=>{
  assert.deepEqual(timestamp('2026-01-01T12:00:00+03:00','iso'),{iso:'2026-01-01T09:00:00.000Z',seconds:'1767258000',milliseconds:'1767258000000'});
  assert.equal(timestamp('2024-02-29T00:00:00Z','iso').iso,'2024-02-29T00:00:00.000Z');
  assert.equal(timestamp('0099-01-01T00:00:00Z','iso').iso,'0099-01-01T00:00:00.000Z');
  for(const value of ['2025-02-29T00:00:00Z','2026-01-01T00:00:00','2026-01-01T24:00:00Z','2026-13-01T00:00:00Z','2026-01-01T00:60:00Z','2026-01-01T00:00:60Z','2026-01-01T00:00:00+24:00'])assert.throws(()=>timestamp(value,'iso'));
});
test('Unix seconds and milliseconds are explicit and preserve negative subsecond exactness',()=>{
  assert.deepEqual(timestamp('-0.001','seconds'),{iso:'1969-12-31T23:59:59.999Z',seconds:'-0.001',milliseconds:'-1'});
  assert.equal(timestamp('-1234','ms').seconds,'-1.234');
  assert.equal(timestamp('+123.450','seconds').milliseconds,'123450');
  assert.equal(timestamp('1000','ms').seconds,'1');
  assert.equal(timestamp('1000','seconds').milliseconds,'1000000');
  assert.throws(()=>timestamp('123.4567','seconds'));
  assert.throws(()=>timestamp('1.5','ms'));
  assert.throws(()=>timestamp('8640000000000001','ms'));
});
test('HEX/RGB/HSL conversion and local palette',()=>{
  assert.deepEqual(parseColor('#f00'),{hex:'#FF0000',rgb:'rgb(255, 0, 0)',hsl:'hsl(0, 100%, 50%)'});
  assert.equal(parseColor('hsl(120, 100%, 50%)').hex,'#00FF00');
  assert.equal(parseColor('hsl(-120, 100%, 50%)').hex,'#0000FF');
  assert.equal(parseColor('rgb(128, 128, 128)').hsl,'hsl(0, 0%, 50.2%)');
  assert.equal(colorPalette('#f00\n#00FF00\nrgb(0,0,255)').length,3);
  assert.equal(colorPalette('#fff\n\n#000')[1].hex,'#000000');
  for(const value of ['#ffff','rgb(256,0,0)','hsl(1,101%,5%)','rgba(0,0,0,0.5)','red','url(x)'])assert.throws(()=>parseColor(value));
  assert.throws(()=>colorPalette('#fff\n'.repeat(33)));
});
