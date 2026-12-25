import test from 'node:test';import assert from 'node:assert/strict';
import {applicationHistoryCsv} from '../src/utils/applicationExport.ts';
test('filtered history export neutralizes formulas and excludes private notes/receipt and URL parameters',()=>{
 const csv=applicationHistoryCsv([{company:' =SUM(1,2)',title:'"A" role',location:'@danger',method:'MANUAL',state:'USER_REPORTED',manualStatus:'INTERVIEW',appliedAt:'2026-12-24',reportedAt:'2026-12-24',submittedAt:'2026-12-24',notes:'SECRET NOTE',receipt:'SECRET RECEIPT',applicationUrl:'https://jobs.lever.co/example/id?email=hidden@example.test#x'}]);
 assert.ok(csv.includes('"\' =SUM(1,2)"'));assert.ok(csv.includes('"""A"" role"'));assert.ok(csv.includes('"\'@danger"'));
 assert.ok(!csv.includes('SECRET'));assert.ok(!csv.includes('hidden@example.test'));assert.ok(csv.includes('https://jobs.lever.co/example/id'));assert.ok(csv.includes('USER_REPORTED'));assert.ok(csv.includes('INTERVIEW'));
});
test('a non-official or credential URL cannot be included',()=>{assert.ok(!applicationHistoryCsv([{company:'A',title:'B',state:'READY_FOR_REVIEW',applicationUrl:'https://user:pass@jobs.lever.co/example/id'}]).includes('pass'));assert.ok(!applicationHistoryCsv([{company:'A',title:'B',state:'READY_FOR_REVIEW',applicationUrl:'https://evil.invalid/path'}]).includes('evil.invalid'));});
