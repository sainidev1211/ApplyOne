'use strict';
const { summarizeAgentTasks } = require('../agent/dashboard-activity.js');
const { createHash } = require('node:crypto');
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const MIME = 'application/vnd.google-apps.spreadsheet';
const HEADERS = ['Application key', 'Company', 'Position', 'Status', 'Created (UTC)', 'Updated (UTC)', 'Attempt date (UTC)', 'Verified submission (UTC)', 'Reported by candidate (UTC)', 'Method', 'Candidate-reported progress', 'Application date (UTC)'];
const ROW_LIMIT = 400;
const str = (value, limit = 250) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const date = value => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : '';
};
function logRows(tasks) {
  // Canonical, deduplicated application statuses only. Do not export resume,
  // user IDs/contact info, URLs, receipts, reasons, notes or custom form fields.
  const rows = summarizeAgentTasks(Array.isArray(tasks) ? tasks.filter(t => t?.sourceName !== 'CONTROLLED LOCAL TEST FIXTURE') : []).rows;
  return [HEADERS, ...rows.slice(0, ROW_LIMIT).map(t => [
    str(t.key, 100), str(t.company), str(t.title), t.state,
    date(t.createdAt), date(t.updatedAt), date(t.attemptedAt),
    date(t.submittedAt), date(t.reportedAt), str(t.method,20), str(t.manualStatus,30), date(t.appliedAt),
  ])];
}
function logDigest(rows) {
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}
function cellRows(rows) {
  // Explicit stringValue prevents untrusted spreadsheet formulas from executing.
  return rows.map(row => ({values: row.map(value => ({userEnteredValue: {stringValue: String(value)}}))}));
}
function configured(config, driveConfigured) {
  return !!config.sheetsEnabled && driveConfigured(config);
}
async function writeLog(client, parent, key, rows, stillConsented) {
  if (!(await stillConsented())) return null;
  const id = await client.ensureSpreadsheet(parent, key);
  if (!(await stillConsented())) return null;
  const file = await client.verifiedChild(id, parent);
  if (file.mimeType !== MIME || file.appProperties?.archiveRecord !== key || file.appProperties?.kind !== 'sheet')
    throw Error('Archive spreadsheet is not the designated applicant log');
  const metadata = await (await client.request(`${SHEETS}/${id}?fields=sheets(properties(sheetId,gridProperties))`)).json();
  if (!Array.isArray(metadata.sheets) || metadata.sheets.length !== 1)
    throw Error('Archive workbook must contain exactly one worksheet');
  const tab = metadata.sheets[0].properties;
  if (!Number.isInteger(tab?.sheetId) || !Number.isInteger(tab.gridProperties?.rowCount) || tab.gridProperties.rowCount < ROW_LIMIT + 1 ||
      !Number.isInteger(tab.gridProperties?.columnCount) || tab.gridProperties.columnCount < HEADERS.length)
    throw Error('Archive worksheet dimensions invalid');
  if (!(await stillConsented())) return null;
  // This workbook/tab belongs exclusively to the archive. Rewrite the bounded log
  // in one atomic update, clearing trailing old values, never append duplicates.
  const final = await client.verifiedChild(id,parent);
  if (final.mimeType !== MIME || final.appProperties?.archiveRecord !== key || final.appProperties?.kind !== 'sheet')
    throw Error('Archive spreadsheet no longer matches applicant record');
  if (!(await stillConsented())) return null;
  await client.request(`${SHEETS}/${id}:batchUpdate`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({requests:[{updateCells:{
      range:{sheetId:tab.sheetId,startRowIndex:0,endRowIndex:ROW_LIMIT+1,startColumnIndex:0,endColumnIndex:HEADERS.length},
      rows:cellRows(rows), fields:'userEnteredValue',
    }}]}),
  });
  return id;
}
module.exports = { HEADERS, ROW_LIMIT, MIME, SHEETS, logRows, logDigest, cellRows, configured, writeLog };
