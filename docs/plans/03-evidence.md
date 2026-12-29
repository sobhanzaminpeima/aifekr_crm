# Stage 03 acceptance on macOS

These results use synthetic data on local PostgreSQL, Redis and S3-compatible storage.

| Requirement | Result | Reproducible evidence |
| --- | --- | --- |
| 10,000 rows with mistakes and undo | Pass | tests/integration/import-service.test.ts imports 9,997, skips two duplicates and rejects one invalid row. It checks the error CSV, retries delivery and restores the starting records. tests/e2e/customers.spec.ts exercises the download. |
| Merge history and undo | Pass | tests/integration/contacts.test.ts previews shared normalized addresses, reads combined history and reverses the merge. Source records remain linked. |
| Concurrent editing | Pass | tests/integration/contacts.test.ts rejects a stale customer edit and a second write with an old entry version. It also verifies that a colleague editing public values preserves restricted fields. |
| Search performance | Pass locally | See 03-performance.md for the 100,000-contact fixture and p95 measurements. |
| Messy input | Pass | tests/unit/import/xlsx.test.ts covers merged cells and Excel dates. table.test.ts finds title rows and reordered mappings. dates.test.ts checks date ambiguity. The import integration test counts duplicates. |

The browser suite uses Chromium with local sessions. Customer forms, record definitions, saved views, pipeline, daily list and import screens have 360 and 1440 px light and dark checks. Full-page screenshots include the fixed mobile navigation at the viewport boundary.

The scanner double only exercises the storage contract. Missing scan results keep files locked. Real Excel or LibreOffice rendering, physical devices and independent review remain unverified.
