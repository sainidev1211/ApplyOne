# ApplyOne — efficiency and candidate workflow iteration

New independent cloud source revision; the earlier integrated source archive remains unchanged. The disconnected Mac was not overwritten or restarted. To integrate on Mac, compare its current working tree first and use the existing local setup in LOCAL_REAL_README.md. Additive nullable log fields need a Prisma generate and db push only against dedicated development SQL, never production.

## Measured improvements

All measurements are controlled local synthetic workloads, not production service latency or job-selection guarantees. Benchmarks exclude external provider latency. Outputs/counts were compared for equality or exact expected behavior.

| Workload | Before | After | Interpretation |
|---|---:|---:|---|
| Import identity reconciliation (2,000 incoming, 1,800 owned, 7 alternating rounds) | 1,869.59 ms median | 46.71 ms median | ~40.03× lookup/planning only; same planned IDs |
| Actual isolated PGlite/Prisma unchanged refresh (200 jobs, 5 alternating rounds) | 368.68 ms; 207 SQL statements | 43.35 ms; 9 SQL statements | ~8.50×; 95.65% fewer statements |
| Same actual SQL first insert (200 jobs, one trial) | 685.11 ms; 207 statements | 203.95 ms; 8 statements | ~3.36× single controlled trial |
| Public-only grounded retrieval (24 postings × 12 test candidates; 288 retrievals; 7 alternating rounds) | 336.335 ms median | 84.504 ms median | ~3.98×; exact deep equality of all outputs |
| Actual isolated SQL public search (40 simultaneous identical requests, 5 alternating rounds) | 209.135 ms; 80 job queries | 41.007 ms; 2 job queries | ~5.10× test workload; 40 source queries before and after, same rows |
| Scheduler synthetic delayed-work fixture | 10 simultaneous tasks; 16–23 ms | 3 simultaneous tasks; 61–62 ms | 70% peak concurrency reduction; intentional backpressure, not faster individual work |

- Source refresh: linear ID/identity indexes, validated content compare (not stale hash), batch insert and unchanged freshness updates, per-row timestamp fences on actual changed content, complete transactional snapshot reconciliation and rollback. New persisted change/unchanged counters are nullable so historical logs stay unknown rather than reporting fictitious zero. Process-local source-import limit 2 and overlap guard; distributed correctness remains per-source durable SQL lease. No generic scraping.
- Agent runs: process-local limit 3 shared by manual and cron, per-account duplicate coalescing, oldest due first, durable 60-second manual cooldown and capped exponential retry 2–60 minutes. Expired lease recovery and revision fencing prevent stale queue writes. Profile/evidence checkpoints persist. UI shows actual run status, retry and next schedule, failures, run attempts and recoveries. A busy process honestly skips rather than inventing a completed run. Process-local capacity is not a multi-replica global rate limit.
- Retrieval: bounded 128-entry, 10-minute content-keyed TTL/LRU cache of public-job tokenization/corpus statistics only. Candidate skills, profile and draft answers are never cached. Changed job text fingerprints invalidate, and source links remain current per posting.
- Public search: bounded 64 in-flight only identical filter+freshness-watermark sharing; no completed query cache or retained raw search strings. Concurrent requests share the same SQL read pair without stale future results. Autocomplete now suggests fresh job titles rather than another applicant's search history.

## Useful candidate tools

- Private saved-job watchlist: bookmark vetted current official listings without applying. Dashboard shows current SQL-backed OPEN/CLOSED/STALE/unavailable state, last refresh, safe link only while OPEN, bounded private note/follow-up date and due indicator. Owner/job uniqueness prevents concurrent duplicate saves; list resolves a page using two batched SQL lookups, not N+1. No outside notification or application.
- Application history: download the currently filtered CSV locally, no external sharing, private notes/receipt references excluded and formula-injection neutralization enabled.
- Candidate and admin scheduler transparency remains separate from submission status. Existing manual report, explicit form-assist packet, extension follow-up, source refresh, ATS, privacy and payment-disabled boundaries remain. No employer API submission without employer-authorized integration plus candidate review; no fake receipt.

## Tests and limitations

- Integrated frontend and Nest backend builds passed. 72 backend focused tests + 9 browser-assist tests + 2 safe CSV export tests + pricing test (84 total) passed.
- Actual isolated PGlite schema migrated the nullable import-log columns without data loss. Actual optimized production Nest minute cron fired against real SQL controlled source, with explicitly simulated Mongo CAS (cloud sandbox cannot run genuine Mongo). Persisted stage sequence -> RAG -> draft -> queue -> candidate-reviewed packet -> manual report/dedup passed.
- Actual Nest saved-job HTTP routes with real isolated SQL and explicitly simulated Mongo verified idempotent save, tenant isolation, note/date/due, closed listing link hiding and unsave. No employer requests.
- Actual compiled HTTP frontend routes /jobs, /dashboard, /dashboard/automation and separate admin login served 200. Candidate host admin path returned 404 and admin host candidate path 302. Full login/UI interaction remains to verify on Mac; real Mongo binary startup fails in cloud sandbox and Chrome headless download unavailable. Earlier previous version had actual Mongo on Mac; this optimization release has not been merged there. No production deploy, live payment/email, authorized employer submit or Drive/Google calls.
- Reproduce measured benchmarks: node backend/scripts/benchmark-import-identity.cjs, node backend/scripts/benchmark-import-sql.cjs /path/to/prior/ApplyOne-cloud-integrated-source.zip, node backend/scripts/benchmark-retrieval.cjs. For SQL public search run backend/scripts/test-refresh-sql.cjs against a fresh isolated PGlite fixture then backend/scripts/benchmark-public-search.cjs. Run backend/scripts/test-watchlist-sql-fixture.cjs on the same isolated SQL fixture. Never point test scripts at production.
