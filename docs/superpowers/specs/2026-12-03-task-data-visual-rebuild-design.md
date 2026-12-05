# Task Data visual rebuild

**Status:** implementation authorized by Kayleigh; design decisions recorded 2026-12-03.

## Goal

Replace the crowded Task Data tab row with a visual-first experience that makes household task history easy to scan, filter, and open. Charts are navigation: selecting a day, room, member, or task opens the records represented by that selection.

## Chosen structure

1. **Overview** — one interactive chart at a time, with Day, Week, Month, and 12 months ranges. A chart-mode control switches among completion activity, room mix (pie/donut), and recorded member comparison. Shared filters cover member, room, task, and date. Tapping a chart point or slice opens its matching completion records in place.
2. **History** — dated completion records in the selected range. Each row retains its existing task hierarchy and existing correction/Undo actions. Returning from a record restores the date, filters, and scroll context.
3. **Task Times** — searchable reusable-task and one-off history with parent/subtask hierarchy, personal valid-attempt statistics, and separate measured/estimated labels. It does not show another member’s raw timing attempts or notes. Keep the current member’s saved attempts visible when their original Task is no longer active, using the saved Task title or completion record to identify them.

On narrow screens, only the selected visualization is shown. Month/year bars may scroll inside the chart frame; the page itself must not scroll sideways. Filters collapse into a compact control, and every interactive target remains at least 44 CSS pixels high.

## Data rules

- Add one read-only query/aggregation path in `js/task-data.js`; charts and their record lists consume the same selected records.
- Completion selection and grouping use `completionDay()` (effective Europe/London date, including Daily Log corrections). Correcting a completion date updates all chart ranges and History without changing its stored event timestamp, points, or linked timer attempt. Member charts use the correctable credited-person label (`win.person`) so a person correction changes attribution; names with no record are not inferred as zero activity.
- Room, task, member, and date filters are applied in one selector before any chart totals. The selector returns the record set used by both the chart and its drill-down.
- Household charts show saved completion counts and points, never private duration or notes. Missing record coverage is described as unavailable/unknown; it is not presented as proof of zero activity.
- Build a stable time-credit projection. A timed attempt is credited once by its existing timing-record ID and original `at` date, whether or not a completion is linked yet. Linked completion minutes are suppressed for that credit, so a later completion does not duplicate or move saved time. Unlinked saved time creates no completion or points. A parent timer remains attributed once to the parent. Standalone completion minutes remain a separate credit.
- Task Times displays only the current member’s valid personal timing details and notes. `sharing-model.js` must stop serializing new raw timing records and private attempt archives; imports and sync acceptance load only the current member’s records into personal detail. Existing shared timing and attempt-archive rows stay unchanged, including during sync and pending Undo. Do not retire any legacy row until durable per-owner recovery and protection from stale-client re-upload are verified. Task History export must not expose another member’s attempts. Preserve shared completion records and authorised time credits. Cleaning-clock sessions remain separate.
- One-off tasks older than six calendar months move into a visibly grouped **Older One-off Tasks** section. Age is measured from the latest valid corrected completion day; if none exists, use task creation date; when both are missing, leave it ungrouped. Grouping is presentational: no win, attempt, task, point, date, or ID is deleted or rewritten. The group shows count, credited time, average valid personal time where available, and points; unknown values remain unknown.
- Completion History exposes an event-specific Undo. It removes only the selected completion and its awarded points, unlinks rather than deletes any standalone saved-time credit, and preserves other completion IDs and task history.
- Existing historical summaries without a usable day remain in their historical summary location and are not assigned an invented day.

## Scope and boundaries

In scope: the Task Data page, its read-only selectors/aggregates, scoped chart styles, and the focused existing Task Data checks needed for the changed behavior.

Out of scope: cleaning-clock state and history, task timer controls/alarms and estimate-learning algorithm changes, Activity Calendar implementation, unrelated inbox/issues, destructive history migration, household schema changes, and unrelated cleanup.

The existing sync model serializes `questTimings` and attempt archives through `sharing-model.js`; stopping new serialization and filtering personal receive/accept is part of this rebuild. Existing shared legacy rows remain byte-for-byte until durable owner recovery and stale-client re-upload safeguards are proven. This rebuild does not complete that migration and is not releasable while Lyra’s household-timing privacy blocker remains open.

## Acceptance criteria

- Overview offers Day, Week, Month, and 12 months, plus tappable completion, room pie/donut, and recorded-member visualizations.
- All four filters (member, room, task, date/range) produce matching chart labels/totals and matching drill-down rows.
- Corrected completion dates appear in the corrected range and disappear from the former range; points, IDs, minutes, and linked timing records stay unchanged.
- Chart selection opens its exact supporting completion records; back navigation restores filter, selection, and scroll context.
- Task Times retains parent/subtask structure, shows one-offs separately, keeps the current member’s timer records for inactive Tasks visible, and groups eligible older one-offs after six months without deleting history.
- Another member’s raw attempt duration/note is neither returned by the receiving Task Data model nor serialized for new syncs. A member’s existing local attempts survive a sync acceptance; legacy shared rows are retired only by their owner’s upgraded client. Task History export contains only the current member’s raw attempts.
- A saved-time record contributes exactly once on its original day before and after completion; an unlinked saved-time record contributes no points or completion.
- Undo removes exactly the selected completion and point, without removing unrelated wins, attempt IDs, or prior history.
- Missing/undated information is labeled unknown/unavailable rather than fabricated as zero or assigned an invented date.
- At 320 CSS pixels, controls remain reachable, the page does not overflow horizontally, and any chart-only scrolling is contained within its chart frame.
- Existing completion correction, Undo, timer-learning, cleaning-clock, and serialization behavior remains unchanged outside the scoped Task Data selectors/UI.
