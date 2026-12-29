# Customer list performance

Measured on 25 December on an Apple M4 with 16 GiB memory and local PostgreSQL in Colima. Run `npx vitest run --config vitest.benchmark.ts` with the local test services. The benchmark prepares the test database, inserts 100,000 contacts and 100,000 phone identities in one tenant and refreshes the query planner statistics. The application role performs every measured read with the normal grants and forced tenant policies.

Each case has two warm-ups followed by 20 timed reads. The 19th sorted time is p95. Times include a full tenant transaction, permission checks and the list query. They exclude HTTP and rendering. See `docs/logs/contacts-speed.log` in the private work directory.

| Case | Records returned | Median ms | p95 ms |
| --- | ---: | ---: | ---: |
| First page | 50 | 5.9 | 8.0 |
| Name, Arabic letters and Persian digits | 1 | 41.0 | 44.5 |
| Local phone in Persian digits | 1 | 61.1 | 76.8 |
| No matching name | 0 | 40.6 | 46.7 |

All four measurements were below the 300 ms objective in ARCHITECTURE section 8. Concurrent HTTP traffic and production hardware still need separate measurements.
