# Independent backend agent acceptance — 24 December 2026

Latest requirement: run a real backend process that performs the job application work independently of the website, not another UI feature.

- Frontend: **104 source files, all byte-for-byte unchanged**. The existing website/dashboard remains.
- Backend: 120/120 existing focused regression tests passed after separating the scheduler. No browser or frontend code changed.
- Independent real OS worker test: started the headless Node entrypoint against actual isolated Mongo plus PostgreSQL-compatible SQL; HTTP API absent, no applicant session or browser.
- Three synthetic due applicants: all processed automatically with zero transmissions in dry-run. In a second independent process, two explicitly authorized synthetic candidates each applied once per employer (different job at same company blocked); the third without background consent did not submit. Controlled receiver observed exactly four mock submissions, with three verified receipts and one ambiguous outcome. A further worker restart never resent.
- Actual independent Mongo cycle lease: second process skipped while held; expired stale token fenced from newer completed status. Existing global per-candidate locks and unique reservation claims also remain.
- The actual Nest HTTP API was started again against the same isolated database only after the worker had completed. Existing candidate report endpoints returned their own persisted outcomes; cross-candidate access to admin reporting was denied.
- Durable cycle heartbeat and phase status tested, and the status CLI returned completed when the website was not running.
- Existing isolated multi-user workflow, controlled Sheets transport, quotas, potential receipt uncertainty and process recovery regression checks passed in the first complete repeat. The final headless acceptance rerun specifically passed the new lease and reopened-API checks.

The four mock submissions are synthetic and used a test-only loopback receiver. No real candidate details, approval, external employer, live Google writing, or production billing was used. The actual production agent needs an approved always-on backend host, current private databases, explicit user consent, verified paid entitlements, and authorized employer provider credentials before real submissions. When the Mac is only a local development host, shutting it down stops its databases/worker; this does not prove laptop-off production operation.
