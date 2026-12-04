# Pacer TMS: Schedule page

## Context
Second half of the Teams & Schedule mockups (Team is built). The mockups are the layout reference; where they differ from this plan, the plan wins.

## Approved
### Access and people
- Operations managers (including anyone with both manager roles) see and edit every warehouse.
- Warehouse managers see and edit the warehouses where they are `warehouse_codes.manager_id`, which can be more than one. With none, they see an empty state. A switcher shows when there is more than one.
- Reporting lines and the Demo User don't change.
- Location is one field on the user: a warehouse or the corporate office. No remote.

### Shifts
- Stored as full start and end timestamps, each with a warehouse.
- Early (05:00–13:00), Mid (09:00–17:00) and Late (13:00–21:00) are UI presets of 8h each (configurable later). These replace the mockups' times. Hours can be overridden, including for doubles and overtime.
- Overlaps are allowed, and weekly hours count an overlapped hour once: Early + Mid is 12h and Early + Late is 16h. Overtime is above 40h. Actual hours worked would come from clocking in and out, which isn't part of this work.
- A shift belongs to the day it starts on, in the warehouse's time zone.
- **Edit panels:** a day's shifts are a list, replacing the radio buttons. Each has preset buttons and Remove, plus Add shift. A manager can override an existing shift with a specific start and end time. The team view also has Add shift on each day.
- **Calendar:** as in the mockup, with names inside blocks and overlapping blocks side by side. Shifts with custom hours get their own block, labelled with the times.
- The frontend adds `temporal-polyfill`.
- **No automatic lunch deduction:** scheduled hours are the full length of the shift. Lunch is handled when the employee clocks out or changes their status to On lunch, which isn't part of this work.
- Each warehouse has a time zone, set with a new field on the Sites form.

### Time off and status
- Current status is separate from the schedule and means status right now, with no history. It lives in a read-only `user_statuses` table, standing in for a third-party integration; a production company wouldn't hold it on the users table. The code says so. No editing in the UI or API.
- A read-only `time_off` table (vacation, sick and leave) stands in for an HR API such as Workday, and the code says so. No editing in the UI or API.
- **Vacation:** a person can't have vacation and a shift on the same day. Vacation can be in the future. In a real system, approving vacation would require unscheduling them first; approval isn't part of this work, so the seed follows that rule. How the rule applies:
  - **Edit panels:** the person isn't offered for that day.
  - **Copying (last week or one shift):** only that person's vacation days are skipped. Their other days and everyone else are still copied.
  - **Saving:** as a backup, the server rejects a save containing such a shift (for example, an overnight shift running into vacation). Nothing in that save is applied, and the edits stay on screen with an error.
- **Sick:** seeded only for today and past days, never ahead. As in the Edit whole team mockup, an existing shift stays visible, marked Sick, and can be removed. It can't be changed, and the person can't be given a new shift that day.
- **Shift length:** each shift is at most 12h by default. A manual override allows up to 18h. Length is elapsed time. Only a schedule manager (Operations Management, or Warehouse Management for their own sites) can use the override, and each use is logged.
- **Assigned warehouse:** a person can only be scheduled at the warehouse they're assigned to. Past shifts stay with the old warehouse if they move.
- **Moving warehouses** happens in a third-party platform, like time off, and the code says so. Pacer has no way to move or unassign someone, in the UI or API. In that platform, a person couldn't be moved without first unassigning their shifts.
- **Long-shift reason:** using the override prompts the manager for a reason, which is saved in the log.
- On a time off day the person doesn't count toward headcount. The employee view shows the time off.
- It excludes workers on the schedule and determines the sick status.
- Sick workers don't count toward headcount.
- Time off is in whole days.
- Vacation, like sick, comes from the `time_off` table, not from `user_statuses`.
- Shifts are seeded for whole weeks: this one and two either side.

### Headcount, copying and publishing
- Headcount is fixed, the same at every site and sized to the seed data: 4 people on weekdays, 2 on weekends, each counted once a day. Configuration comes later.
- **Copy last week:** copies to the same weekday, skipping any person-day that already has a shift or time off. Time off is never copied.
- **Copy one shift, team view:** skips anyone with an overlapping shift.
- **Copy one shift, employee view:** replaces the shifts on the picked days.
- No publishing, "Draft" label or `schedule_weeks`.

### Process
- One new branch, committing as we go.
- Existing convention: soft delete, and writes go to `status_change_log`.

### Leave, hours and Team notes
- **Leave** works like vacation: it can be in the future, never shares a day with a shift, and can't be scheduled over.
- **Sick-day hours count** toward weekly hours and overtime while the shift is on the schedule. Removing the shift removes its hours; the manager can then schedule someone else.
- **Overtime** is any time past 40h in the week.
- **Time off hours** follow the mockups ("16h leave · 40h vacation"): 8h for each weekday off, none for weekends, shown separately from scheduled hours.
- **Team status notes (phase 4):** show "Back <date>" from `time_off`. Leave out notes with no data, such as when a break ends.

### Overnight shifts
- Allowed, so managers can extend hours past midnight. The same 12h default and 18h maximum apply.
- The shift and all its hours belong to the day and week it starts in. It's drawn on that day up to midnight, marked "+1".
- It can't run into the person's vacation or leave. A shift ending exactly at midnight doesn't count as running into the next day.

## Adjusted and unscheduled mockups
Where these differ from earlier sections, these win.

### Reading views (built)
- Each shift saves its `preset`. The column is plain text with no fixed list in the database, since a company may later name its own; until then the app code types it as early, mid or late. It's "adjusted" when its times differ from the preset's. There are no shifts without a preset, so custom hours no longer get their own block.
- Employee view: adjusted blocks are white with a dark border and read "Mid, adjusted"; the day says "· adjusted"; the summary counts adjusted shifts; the employee list tags them; the legend explains them.
- Team view: adjusted people stay in their preset's block with a small clock icon that opens their week.
- People needed per preset (Early/Mid/Late): weekdays 2/1/1, weekends 1/0/1. The sample data follows this.
- Open slots show wherever a preset still needs people. A day is short when it has any open slot, even if the people total is met.
- A week with no shifts says nothing is scheduled and lists the shifts needed.

### Audit log (built)
- Remove the log's edit and delete routes. Entries can't be changed.
- Keep the create route, but take the user from the session, never from the request.

### Editing (phase 2, built)
- Each preset can be added once per person per day, then adjusted or reset to the preset.
- Every adjustment needs a reason and logs the old and new hours. A copy reuses the original reason. Over 12h still needs the override.
- Overlapping shifts show a warning. Start and end are dropdowns in 30-minute steps; an earlier end means the next day.
- No time off controls. Presets stay 8h with no lunch deduction, and overlaps count once.

## Types and tests
- Values with a fixed set (shift preset, time off type, current status, roles, audit action and entity type) get one named type, used by the database, API, frontend and tests, added as each becomes relevant. Other tables' statuses are separate work.
- Sample data and the tables standing in for third-party services aren't tested; they just need to be correct. How Pacer *uses* time off and status is tested, as is seed safety (not overwriting data, resetting demo sessions).
- "Adjusted" compares only a shift's start and end clock times with its preset's.

- **No edits to past days** (by the warehouse's date), in the UI or API, including by copying. Today and later can be changed.
- The adjustment reason belongs to the audit log entry, not the shift.

### Saving (phase 2)
- `PUT /schedule/warehouses/:id?week=` takes `{ create, update, delete }`. A new or changed shift may carry `reason`, `allowLongShift` and, for a copy, `copiedFrom` (the original's id, whose logged reason is reused).
- One `reason` field per adjusted shift replaces `longShiftReason`. Resetting to the preset needs none.
- `status_change_log` gets an optional, general-purpose `reason` column. The server writes `shift` entries and `override-long-shift` actions; the public create route can't.

- A saved shift's date, employee and preset can't change: an update carries only its hours (and reason or override). Otherwise it is removed.
- A shift can't be copied from one warehouse to another, in the UI or API.
- **Copying a shift to other days (team):** someone isn't given the copy if, that day, they already work any of those hours or already have that preset.
- Don't test that an element is missing if the UI never has it; only where it exists in one state and not another.

### Implementation notes (phase 2)
- The server takes "today" from `new Date()`: tests fake `Date`, which `Temporal.Now` ignores.
- Draft keys for saved shifts come from their ids, so the same shift has the same key in any draft.
- A copy of a shift over 12h carries `allowLongShift`, so the server's rule is the same for every save.
- List items in the edit panel are named with `aria-labelledby`. The team view's clock link is left out in edit mode, where blocks are buttons.
- The audit description reads the same in the preview and the log: "Mona G. adjusted Early on Wed 18 from 05:00–13:00 to 06:00–14:00 for Jun Park".

### Notes for phase 2
- Done: schedule log entries are written only by the server; the clock link is left out in edit mode; presets are validated when a shift is created.
- Open, for configurable presets: updating or showing a shift whose preset isn't early, mid or late would fail. No current data can reach this.

## Editing revisions (calendar redesign and copying forward) — built
Where these differ from earlier sections, these win.

### Testing plan
- **Copy days (helper):** the 7 days from the later of "day after the source" and today. Today as source gives tomorrow to the same weekday next week; a past source gives today to six days ahead.
- **Draft:** copies a past day forward; copies into the next week; hours, overtime and headcount count only the week shown; unsaved changes count every week.
- **API:** saves shifts on any date from today on, whatever week is viewed, all or nothing; still refuses past days; one-preset-per-day and time off apply. A refused save lists every failed change with who, when, which shift and why. The 7-day reach is the UI's only.
- **UI:** past shifts can be chosen and copied but not changed, including in a wholly past week; picker shows 7 days with day and date; week stepper and Edit week (Cancel and Save when editing) sit in the calendar; day labels read "Covered", "N short" or "N over"; hovering or focusing a name in Hours this week highlights their shifts; no "Add shift" button on days in team editing; leaving with unsaved changes asks first.
- **By hand:** the X position, alignment, the hour column reaching into the legend, and how past days and today are marked.

### Approved tests that change
- A wholly past week offers **Review week** (not Edit week): past weeks are not editable. Its shifts can be selected and copied forward only; past days of the current week likewise.
- Team editing can no longer start a preset from a day's "Add shift".
- "N of M" counts and "open" captions give way to the new labels.
- "Edit schedule" (team) and "Edit <name>'s schedule" (employee) become "Edit week".
- The server no longer refuses dates outside the viewed week.

### Build
- Leaving prompt: `react-router`'s blocker needs a data router, so `main.tsx` and the test renderer switch to one. Covers nav and Back; refresh and closing use the browser's own prompt. Cancel doesn't ask.
- The draft loads the weeks the picker can reach. `PUT` accepts any date from today on; the 7-day reach is only the UI's. A refused save lists every failed change.
- Saving lives in `backend/src/schedule/save-changes.ts`, with `copied-reason.ts` and `staff.ts`.
- X pinned to each shift box's top right. Split `ScheduleService.apply` into remove, update and create steps.
- Open slots, clock icons and crossed-out names stay. Copy last week waits for phase 3. Presets stay 8h.

## Phase 3: Copy last week — done
- A button beside Edit week on current and future weeks. It opens edit mode with the copies unsaved; saved through the normal `PUT`. Team view copies everyone; the employee view that person.
- Same weekday and clock times. Past days and time off days aren't touched. Copies record the original's id, so logged reasons and long-shift overrides carry over.
- Per person and day: nothing scheduled → copy; already matching → nothing; different, or not worked last week → listed for review (accepting replaces the day, or removes it). Nothing at all last week → "Nothing to copy from last week.", with no removals.
- Review panel: Keep current, Accept overwrite, Accept all, Undo. Pending names are amber. Save waits for every decision. Adjusted shifts show their logged reason (`adjustReason` on the week's shifts) and a removal warning.
- Message names the days covered, from and to (from today partway through a week; across months and years).
- Copying lists time off days that weren’t copied, as information (not an alert). Copy last week only.
- Presets stay 8h.
- Built and passing all checks: `?edit=copy` starts the editor with the copy; `copyWeek.ts` and `ReviewPanel.tsx`; the backend's `logged-reasons.ts` supplies `adjustReason`.

### UI check feedback (approved, built)
These override "Mockup details to build" and the messages above.
- No "Editing the whole team" or "Editing <name> only" messages.
- No "… have open shifts to fill" warning, or its "called in" sentence.
- When copying changes nothing: "No shifts were copied. This week already matches last week." (just "No shifts were copied." when there are time off days to list).
- "Time off days were not copied:" with each person and day shows as soon as the copy is made, not after saving.

### Second UI check (approved, built)
These override anything above.
- No "overwrite to review" pill in the calendar. An alert says how many overwrites are left before saving.
- The review list scrolls, showing 3 cards at a time.
- When time off is why nothing was copied, one message: "No shifts were copied. Time off days:" with the list.
- Copy messages are success messages when something was copied, including a new one for copying to other days.
- Unsaved shifts are white with a dark outline, in the legend as "Unsaved change". Removed shifts stay until saved, in that style and struck through. Saved adjusted shifts look as before.
- No "unsaved" under day headers and no change count under the page title.
- "Nothing is scheduled" is an alert message.

### Third UI check (approved, built)
These override anything above.
- One sidebar: the review list, or the chosen shift or day with a "Review overwrites · N left" bar and a close button, both returning to the list.
- A chosen shift shows its overwrites (on both the current and the copied shift); an undecided person is marked "Overwrite above" instead of offering Remove.
- Cards show "Current" and "Copied"; decided ones "Kept …", "Overwritten with …" or "Removed …" with Undo. No kept/overwritten counts.
- Accept overwrite is a filled primary button. "Undo overwrites" replaces "Accept all" once none are left.
- The sidebar is never taller than the calendar and scrolls inside (replaces the 3-card limit).

### Fourth UI check (built)
- The edit sidebar copies the styling of the artifact's `Schedule_Copy` mockup; Accept overwrite is black (ink), replacing the earlier green.
- Legend: "Crossed out = called in or removed".
- "New" and "Removed" are outlined tags. Someone removed stays listed, last, with Undo, but isn't counted; the employee day panel does the same for a shift.

### Fifth UI check (built)
- Keep current and Accept overwrite wrap when the sidebar is narrow beside the calendar.
- No "overwrite to review" pill in either view (the employee view still had it).
- When every overwrite is decided and nothing differs from what's saved, an info message replaces the copy message: "No changes to save. The schedule matches what was already there."

## Phase 4: Team status and overtime — cache committed; Team columns built, awaiting UI check
Branch `team-status-overtime`, off `schedule-page`.

### Agreed
- The team API doesn't change or return status. The UI works it out from the schedule week route, for each warehouse the viewer can schedule, matching people by id. A manager's reportees are all at warehouses they can schedule.
- Columns on the warehouse layout only. Only warehouse staff have a status; anyone else shows a dash.
- Filter: All, Working, Break or lunch, Off, Unavailable (vacation, leave, called in), with counts.
- Sick shows as "Called in", with no date. Vacation and leave show the dates the person is out (the record's range). No "Back <date>".
- "+Nh" overtime above 40h links to that person's week.
- No row selection and no row hover effect.
- Sample data: add a current vacation; each week has at most 2–3 open slots, preferably on no more than 2 days.

### Server-side cache (agreed)
Principle: clear on every write Pacer makes; the TTL only covers changes Pacer never sees.

| Data | TTL | Cleared by |
|---|---|---|
| Items, warehouses, buildings, item locations (list and get) | 24h | create, update, delete of that resource |
| Team reportees (per manager and page), warehouse staff | 1h | warehouse writes (names); a save, for that warehouse's staff |
| Shifts and logged reasons (per warehouse and week) | 24h | a save, for all that warehouse's weeks; a warehouse update (time zone) |
| Time off (per warehouse and week) | 5 min | TTL, or a save at that warehouse |
| Current status | not cached | — |

- Never cached: status, access and role checks, the checks a save makes, sessions, the audit log.
- The week route caches its parts and joins status on every read. The response doesn't change.
- Clear after the transaction commits; a read that started before a clear doesn't store its result.
- A save clears that warehouse's shifts, staff and time off, so a newly assigned person who gets scheduled is in the saved week.
- A demo reset clears everything.
- In memory, one small module of our own: TTL, clearing by group, a maximum entry count. No Redis or new dependency while there's one instance. Not shared between instances; emptied by a restart (README). Running the seed script needs a restart.
- No browser cache.

### Testing plan
- **Cache module:** returns the stored value until the TTL passes; clearing a group leaves others; drops the oldest past the maximum; a load that overlaps a clear isn't stored; a failed load isn't stored.
- **API:** each resource write is visible on the next read; a save shows on the next read of any week, including one copied into; a time zone change moves week boundaries; a direct database change appears only after the TTL; a status change appears immediately; a save is refused for time off added after the week was cached; a refused save leaves the cache correct; a demo reset serves the new data; access is lost immediately when a role or warehouse manager changes.
- **Test setup:** the database reset clears the cache, so tests don't leak into each other.
- **UI:** time off today replaces the stored status; "Called in"; vacation and leave dates; filter counts, filtering, and filter with search; "+Nh" only above 40h, a dash otherwise, with its link; "today" follows the warehouse's time zone; both warehouses' people get a status; a failed schedule load still lists the team.
- **Approved tests that change:** `TeamPage.test`'s warehouse columns.

### Order
1. Cache (own commit). 2. Team columns and filter. 3. Sample data.

### Team columns and sample data (built)
- No schedule entry (including while loading) shows a dash and counts only under All.
- A failed load keeps the team listed, with "Could not load statuses and overtime."
- Stored "off" reads "Off", as does its filter.
- Operations filter: All, Corporate, Warehouse (anyone at a warehouse, whatever their role), replacing one button per location.
- The schedule data is matched by person and their current warehouse id (`GET /team` returns `warehouseId`).
- Sample data seeds whole weeks (two either side of this one), replacing ±14 days; one person per site is on vacation today; others cover so a week has at most 3 open slots on 2 days.

## Later work
- Adding a warehouse, location or item must be refused if the name already exists, and the UI must say so: the user may not realise it's already there.
- Work out a warehouse's time zone from its address instead of choosing it (needs its own plan; a state alone isn't enough).

## Mockup details to build
### All views
- Week range with previous and next; today's column highlighted.
- Day header: headcount pill ("7 of 8") with "n short", "Covered" or "n over".
- Hour axis and a legend for the presets, without the mockups' lunch note. Custom-hours blocks are white with a solid border.

### Team view (`Schedule`)
- Subtitle with the warehouse and employee count; Copy last week and Edit schedule.
- Warning banner naming the short days and who called in.
- Blocks list first names alphabetically. Someone who called in has their name crossed out; the schedule doesn't say why (it shows "Called in", never "Sick").
- **Hours this week** list: name, title, hours, overtime pill, time off, and a bar out of 48h with a mark at 40h (full when above 48h).
- Picking an employee filters the view (Decision #46). The prototype only highlights them.

### Employee view (`Schedule_Employee`)
- An X at the far right of the summary card returns to everyone; Edit <name>'s schedule.
- Summary card: initials, name, title, status now, scheduled hours, shift count, over/on/under 40h, and time off.
- Day header: hours or time off, with a caption (shift name, Not working or Not scheduled). Days that take the week past 40h are marked overtime.
- Blocks show the name, times and scheduled hours; time off days show a dashed card.
- Employee list for switching.

### Edit whole team (`Schedule_Edit`)
- Subtitle with the unsaved change count; Cancel, Save changes and an explanatory note.
- Blocks are buttons with a pencil icon; the selected one is outlined, as are unsaved names.
- Panel: day, shift and hours, with a close button. Each person has a name, title, New or Called in sick badge, and Remove.
- Overtime warning when an edit puts someone over 40h.
- Add person, with a line explaining who is unavailable.
- Copy this shift to other days; the source day is locked.

### Edit one employee (`Schedule_Employee_Edit`)
- Subtitle with the unsaved change count; Cancel, Save changes and a note that others aren't affected.
- Shift blocks are buttons; empty days have a dashed Add shift button. Edited days are marked "unsaved".
- Panel: day, weekly total against 40h, overtime warning, shift list and Copy to other days.

### Intentional differences
- No Publish button or "Draft" label.
- No controls for marking time off.
- Sick people don't count toward headcount (the mockup counts them).
- Add person includes people already working that day, so they can get a double.
- Team copying skips overlapping shifts; the mockup skips anyone scheduled that day.
- No lunch is deducted, and hours vary by shift, so the mockups' "paid hours" and "unpaid lunch" text changes.

## Data changes (approved)
- **`shifts`** (new)
  - id: auto-incrementing integer
  - user id ref
  - warehouse id ref
  - starts at (timestamptz)
  - ends at (timestamptz), after starts at and at most 18h later
  - deleted at
- **`time_off`** (new, read-only). The schema, service and seed each carry a comment: this table stands in for an HR integration such as Workday. It isn't a working feature: only the seed writes to it.
  - id: auto-incrementing integer
  - user id ref
  - type: vacation, sick, leave
  - start date
  - end date, on or after start date
- **`warehouse_codes`**
  - timezone: required IANA name
- **`users`**
  - warehouse id ref, nullable (empty means Corporate office); replaces `location`
- **`user_statuses`** (new, read-only). The schema, service and seed each carry a comment: this stands in for a third-party integration and wouldn't be Pacer's data in production. Only the seed writes to it.
  - id: auto-incrementing integer
  - user id ref, unique (one current status each)
  - status: on shift, training, lunch, break, off. A user with no row is off.

**Migration:** set time zones for existing sites to each state's main zone (NV → `America/Los_Angeles`, UT → `America/Denver`, OH → `America/New_York`). A site whose state isn't one of the 50 or DC stops the migration with an error. The API refuses to save such a state. Match each user's `location` to a warehouse name before dropping the column; anything unmatched becomes Corporate office.

## API
| Route | Purpose |
|---|---|
| `GET /schedule/warehouses` | The warehouses the user may schedule, with time zones |
| `GET /schedule/warehouses/:id?week=YYYY-MM-DD` | That week's staff (with status), shifts and time off |
| `PUT /schedule/warehouses/:id?week=` | `{ create, update, delete }` for any date from today on, saved in one transaction; `week` is the one returned. A refusal lists every failed change |

- A written shift over 12h is refused unless it carries `allowLongShift`. Over 18h is always refused. In the UI, the override is a checkbox on the shift that appears when it passes 12h, with a required reason field. The request carries it as `longShiftReason`: required with `allowLongShift`, trimmed, at most 100 characters. Copying keeps an approved long shift and reuses its original reason, with no prompt; the log names who copied it.
- The server accepts `allowLongShift` only from a schedule manager with access to that warehouse. Each shift saved or copied with it writes its own `status_change_log` entry (action `override-long-shift`) naming the manager, the shift, its length and the reason, in the same transaction.
- A shift is refused unless its warehouse is the user's assigned warehouse. This is checked by the server, not the database, so that past shifts can stay after someone moves. Copying skips anyone who has moved.
- Staff are users at that warehouse with the Warehouse role and no management role. Every written shift must belong to that warehouse.
- The API sends and receives timestamps. Both sides use Temporal.
- The `users` table is Pacer's own, in demo and production. The user routes kept are list, change password and update settings. Create, edit, and add or remove roles are removed, along with their schemas and service code. Nothing in the API sets a warehouse. `GET /team` still returns `location` as a name.
- The hours calculation lives only in the frontend, which needs it for unsaved edits. For Team's overtime, `GET /team` returns each reportee's shifts and time off for the week.

## Testing plan
Backend and frontend tests run with the process time zone set to `Asia/Tokyo`, so code that relies on the machine's zone fails.

### Helpers (TDD)
- **Hours:**

  | Shifts | Hours |
  |---|---|
  | Early | 8 |
  | Early + Mid | 12 |
  | Early + Late | 16 |
  | Two identical Early shifts | 8 |
  | 5h custom | 5 |
  | 7h custom | 7 |
  | Two separate 7h periods | 14 |
  | Overnight 22:00–06:00 across the end of DST | 9 |
  | A shift on a sick day | Counted like any other |

- **Overtime:** none at 40h, some above it.
- **Time off hours:** 8h per weekday, none for weekends, only the days inside the shown week.
- **Headcount:** counts people, not shifts; excludes anyone with time off that day; reports short, covered or over.
- **Time off:** the first and last days are included, as are ranges crossing a week boundary.
- **Status:** each time off type overrides the stored status only while it covers today in the warehouse's zone.
- **Dates:** Monday week start; day boundaries in the warehouse's zone; the DST week of 26 Oct – 1 Nov 2026; the same preset gives different timestamps in Reno and Salt Lake.
- **Calendar layout:** grouping identical times, preset labels, lanes for overlaps, visible hour range, overnight cut-off.

### Database
- A shift needs a real user and warehouse, must end after it starts and can't exceed 18h.
- A warehouse needs a time zone.
- A user's warehouse is optional but must exist.
- Migrations have no dedicated tests: nothing deployed needs upgrading. They still run on an empty database before the database and API tests.

### API (end-to-end, given/when/then)
- Only the two manager roles have access.
- Operations sees every site. A warehouse manager sees only assigned sites, including more than one, and gets 403 for others on every route.
- A week includes shifts by local start date, including Sunday late night and excluding the next Monday.
- Staff from another site, or without the Warehouse role, can't be scheduled. Copying skips anyone who has moved.
- `allowLongShift` from someone who isn't a schedule manager for the site is refused. Each override is logged with the manager, length and reason; a missing or blank reason is refused, and a refused save logs nothing.
- A week returns only the time off that overlaps it.
- A shift can't be added or moved onto a time off day, but an existing one can be removed. An overnight shift running into vacation or leave is refused; one ending exactly at midnight is accepted.
- A batch with one bad shift changes nothing. This covers an end before the start, over 12h without the override, over 18h, the wrong week and another site's shift ID.
- Exactly 12h needs no override; longer shifts up to exactly 18h save with it; over 18h fails even with it.
- Overlaps are accepted.
- Copy keeps local times across DST, skips person-days that have a shift or time off and is safe to run twice.
- Shift writes are logged, and deleted shifts disappear from reads.
- Site time zones must be valid. Team shows each warehouse's name. List, password and settings still work. Absent routes aren't tested.

### UI (given/when/then)
- **Access:** nav entry and route by role, switcher only with more than one site, empty state with none.
- **Week:** previous and next, blocks, headcount per day, hours list with overtime.
- **Time off:** shifts on sick days are marked and can only be removed, anyone with time off isn't offered for that day, the employee view shows the time off and there are no controls to edit it.
- **Employee:** picking one filters the calendar and sets the URL; "Show everyone" clears it.
- **Editing:** add, remove, preset and custom times, double, overriding an existing shift's start and end in both views; hours and overtime update before saving; Cancel discards; a failed save keeps the edits.
- **Long shifts:** the override appears past 12h, saving is blocked until it's ticked and a reason is entered, and past 18h it stays blocked.
- **Mockup details:** warning banner, summary card, unsaved markers, New and sick badges, overtime warning and unavailable-people line.
- **Copying:** single shift in both views, and last week.
- **Team:** status column and filter; overtime links to that employee's week when the viewer has access to the site.
- **Sites form:** time zone is required.

### Existing approved tests that change
| Why | Files |
|---|---|
| `location` → `warehouseId` | `db/test/helpers.ts`, `users-sessions.spec`, `users.e2e`, `sessions.e2e`, `team.e2e` |
| Sites need a time zone | `db/test/helpers.ts`, `warehouse-codes.spec`, `test/support/resources.ts`, `codes.e2e`, `ConfigurationPage.test` |
| User create, edit and role routes removed | `users.e2e`, `sessions.e2e` |
| No more Remote location; new fields | `fixtures.ts`, `TeamPage.test` |
| New nav entry | `Shell.test` |

## Build order
One branch, `schedule-page`, from the current `HEAD` (`fc61345`). The local `main` stops at PR #4 and doesn't include Team.

For each phase: write tests → **stop for your approval** → implement → run everything → **stop for your UI check** → commit.

1. **Read-only schedule:** helpers, schema and migration, seed, users and sites changes (including the form field), read routes, team and employee views (`?warehouse=&week=&employee=`).
2. **Editing:** batch save, both edit views, copy one shift.
3. **Copy last week.**
4. **Team:** Status and Overtime columns, status filter, link to the schedule.

## Critical files
- **New:** `backend/src/schedule/`, `backend/src/db/schema/schedule.ts` (shifts, time off and statuses), `backend/src/db/seed/schedule.ts`, a migration, `frontend/src/pages/SchedulePage.tsx`, `frontend/src/pages/schedule/`, `frontend/src/api/schedule.ts`
- **Edited:**
  - Backend: schema for users and warehouses, `seed/people.ts`, users schemas, service and team files, `roles.ts` (`SCHEDULE_ROLES`)
  - Frontend: `App.tsx`, `nav.ts`, `auth/roles.ts`, `SitesSection.tsx`, `pages/team/`, `styles.css`, READMEs

The calendar needs a fixed height per hour so that a block's size matches its length. At tablet width it scrolls sideways inside its card.

## Implementation notes
- **Frontend Temporal:** import it explicitly from `temporal-polyfill`. Get "now" only from `new Date()`, passed into the date helpers: tests fake `Date`, not `Temporal.Now`.
- **Migration SQL:** hand-edit the generated file. Add `timezone` as nullable, backfill it, then require it; add the `location` → `warehouse_id` data step before dropping `location`. Keep the snapshot in sync.
- **Backend types:** TypeScript needs the Temporal library added to `lib` in `backend/tsconfig.json`.
- Tests for turning preset times into timestamps come with phase 2, where they're first used.

## Verification
`pnpm test`, `pnpm lint` and type checks pass in both apps. You check the UI manually.
