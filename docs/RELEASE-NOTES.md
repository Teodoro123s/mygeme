# Release Notes

## SQL Barangay: Life by Query v0.1.0

Release identity: **Life by Query v0.1.0 — Static Release Candidate**  
Release date: **2026-12-06**  
Build identifier: supplied from `VITE_BUILD_ID`; local builds display `local`, and the manual Pages workflow uses the commit SHA.

### Included

- SQL-only barangay exploration, travel, resident conversations, quest progression, and optional mystery endings/story arcs.
- Fixed-price shopping, employment, survival, health treatment, fishing, cooking, errands, social discovery, community events, and nighttime safety.
- Protected state-changing SQL action pipeline and separate public query projection.
- Browser-local IndexedDB save, migration, archive, and fresh-life behavior.
- Lazy editor/world chunks and on-demand SQL Worker/SQLite initialization.
- Static GitHub Pages build configuration and reproducible browser acceptance tests.

### Release preparation changes

- Added a manual-only GitHub Pages workflow with repository-subpath asset handling.
- Displayed package version and build identifier in the application footer.
- Documented save scope, deployment steps, SQL gameplay, architecture, and limitations.
- Redirected Playwright reports/results to ignored `.artifacts/` so browser runs do not overwrite tracked reports.

### Known limitations

- This is a client-side prototype; local code and IndexedDB can be modified by the browser owner.
- Saves do not sync and have no export/import backup.
- Safari and manual screen-reader testing were unavailable in the Phase 4.1 validation.
- The Phaser world chunk remains large; refer to the Phase 4.1 report for measured sizes.
- The optional Google Fonts request requires internet for the intended typeface; fallback fonts are used otherwise.
- No public deployment has been run or authorized for this release preparation.
