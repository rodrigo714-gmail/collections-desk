# Changelog

Changes a user or reviewer would notice. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [1.2.0] - 2026-12-23

### Added

- The queue and the invoice show how many promises a customer has broken, even while a new date is pending. The order does not change.
- `docs/decisions.md`: the main choices, what was rejected, and what would change them.
- 28 collection situations with their expected advice, and 5 comparisons of which invoice goes first, written before running the code.
- Pull requests are tested in Firefox, WebKit and two emulated phones as well, with automatic accessibility checks and a dependency audit.

## [1.1.0] - 2026-12-23

Result of an outside review of 1.0.0. Entries saved with 1.0.0 still load.

### Added

- Finishing a planned action asks whether anyone reached the customer.
- A warning when logging a follow-up on a disputed invoice, and when an entry will drop a planned action.
- The browser asks before a reload discards an unsaved entry.
- `AGENTS.md`, `ROADMAP.md` and this file. Tests now also run on pull requests.

### Changed

- A follow-up, or an update to a dispute, no longer removes a pending planned action. The earlier date brings the invoice back.
- An invoice waiting on a promise that ends before its next action shows the promise date.
- Acting on an invoice that was only waiting no longer uses one of the three daily slots.
- The browser's Back button closes the open invoice instead of leaving the app.
- Development needs Node 22.12 or later in the 22 line, 24, or 26 and later.

### Fixed

- The account manager is not suggested again after already stepping in, unless the customer answers and goes quiet again.
- A customer reached through a planned action is no longer described as never contacted, and one who replied is no longer described as silent.
- "Show all resolved" shows the finished queue even while a search is active.
- Two tabs saving at the same moment keep both entries. An entry that no longer applies is refused with a reason.
- Damaged saved data is reported in every case, instead of showing "undefined" or a blank page.
- Impossible dates are named as such, and messages about short text state the minimum length.
- Moving to another day closes the open form.
- Long links no longer widen the page.
- Keyboard focus is no longer lost after "Clear filters", "Review resolved invoices" or "Cancel".
- `npm test` finds its tests on Windows when the terminal uses a lowercase drive letter.

## [1.0.0] - 2026-12-23

- First version: prioritized queue of six sample invoices, eight actions, undo, totals that keep promises apart from cash, and changes saved in the browser.

[1.2.0]: https://github.com/rodrigo714-gmail/collections-desk/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/rodrigo714-gmail/collections-desk/compare/3ef5e78...v1.1.0
[1.0.0]: https://github.com/rodrigo714-gmail/collections-desk/tree/3ef5e78
