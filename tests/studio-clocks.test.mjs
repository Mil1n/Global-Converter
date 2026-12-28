import {test} from "node:test";
import assert from "node:assert/strict";
import {wallCandidates, localWorking, clockOverview, calendarEvent} from "../src/studio-clocks.js";
const iso=x=>x.map(n=>new Date(n).toISOString());
test("normal and fractional zones",()=>{
  assert.deepEqual(iso(wallCandidates("2026-12-28T15:00","Asia/Kathmandu")),["2026-12-28T09:15:00.000Z"]);
  assert.deepEqual(iso(wallCandidates("2026-12-28T15:00","Europe/Moscow")),["2026-12-28T12:00:00.000Z"]);
});
test("DST skipped and repeated local times",()=>{
  assert.deepEqual(wallCandidates("2026-03-08T02:30","America/New_York"),[]);
  assert.deepEqual(iso(wallCandidates("2026-11-01T01:30","America/New_York")),["2026-11-01T05:30:00.000Z","2026-11-01T06:30:00.000Z"]);
  assert.deepEqual(iso(wallCandidates("2026-04-05T01:45","Australia/Lord_Howe")),["2026-04-04T14:45:00.000Z","2026-04-04T15:15:00.000Z"]);
  assert.deepEqual(wallCandidates("2026-10-04T02:15","Australia/Lord_Howe"),[]);
});
test("strict wall input and zone validation",()=>{
  for(const [w,z] of [["2026-02-30T12:00","UTC"],["2026-01-01T24:00","UTC"],["2026-01-01T11:00Z","UTC"],["2026-01-01T11:00","Not/Real"]]) assert.throws(()=>wallCandidates(w,z),RangeError);
});
test("working-hour points across zone dates and weekends",()=>{
  assert.equal(localWorking(Date.parse("2026-12-28T09:00Z"),"UTC"),true);
  assert.equal(localWorking(Date.parse("2026-12-28T18:00Z"),"UTC"),false);
  assert.equal(localWorking(Date.parse("2026-12-27T13:00Z"),"UTC"),false);
  const rows=clockOverview(Date.parse("2026-12-28T09:00Z"),["UTC","America/New_York"]);
  assert.equal(rows.length,24);
  assert.equal(rows[0].common,false);
  assert.equal(rows[5].common,true);
  assert.equal(rows[9].common,false);
  assert.equal(rows[23].cells[0].wall,"2026-12-29T08:00");
});
test("calendar UTC start/end crossing day and title injection protection",()=>{
  const text=calendarEvent({start:Date.parse("2026-12-28T23:45Z"),duration:30,title:"Title\r\nATTENDEE:a;b,c\\d",now:0,uid:"fixed@local"});
  assert.match(text,/DTSTART:20261228T234500Z\r\nDTEND:20261229T001500Z/);
  assert.match(text,/SUMMARY:Title  ATTENDEE:a\\;b\\,c\\\\d/);
  assert.ok(!text.includes("\r\nATTENDEE:"));
  assert.throws(()=>calendarEvent({start:0,duration:481,title:"x"}),RangeError);
  const long=calendarEvent({start:0,duration:5,title:"Я".repeat(120),now:0});
  assert.ok(long.split("\r\n").every(s=>new TextEncoder().encode(s).length<=75));
  assert.ok(long.replace(/\r\n /g,"").includes("SUMMARY:"+"Я".repeat(120)));
});
