'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {PDFDocument,StandardFonts}=require('../../../node_modules/pdf-lib');
const {extractEvidence,readResumeEvidence}=require('../../src/agent/resume-evidence.js');
test('resume evidence is extracted in bounded backend worker, no raw file returned',async()=>{
 const pdf=await PDFDocument.create(),page=pdf.addPage(),font=await pdf.embedFont(StandardFonts.Helvetica);
 const lines=['Fixture Candidate','Skills: React and JavaScript','Education','Controlled degree','Experience','Controlled internship'];
 lines.forEach((line,i)=>page.drawText(line,{x:30,y:700-i*20,font,size:12}));
 const bytes=Buffer.from(await pdf.save());
 const result=await readResumeEvidence({mimeType:'application/pdf',fileData:bytes});
 assert.equal(result.status,'EXTRACTED_FOR_REVIEW');assert.ok(result.skills.includes('React'));assert.ok(result.education.some(s=>s.includes('Controlled degree')));
 assert.equal(result.fileData,undefined);
 const invalid=await readResumeEvidence({mimeType:'application/pdf',fileData:Buffer.from('not a pdf')});assert.equal(invalid.status,'REVIEW_REQUIRED');
 const direct=extractEvidence('Skills\nReact\nEducation\nControlled degree');assert.ok(direct.skills.includes('React'));
});
