# Collections desk

A small prototype that helps a finance operator choose three useful follow-ups each morning from a queue of overdue invoices.

**Live prototype:** https://rodrigo714-gmail.github.io/collections-desk/

All customers and amounts are fictional. Nothing is sent, charged or synced. No login is needed.

![The queue in three groups, with today's picks marked, next to the open Aster invoice and the reasons for its suggested action](docs/queue.png)

## Three-minute walkthrough

Use **Reset sample data** first if you have already clicked around.

1. **Read the queue.** East, Dune and Aster are marked as today's picks. Every group states its rule.
2. **Compare Brook and Aster.** Brook ($1,800, never contacted) gets a friendly first reminder. Aster ($12,000, disputed quantities) gets routed to the account manager, because a reminder would ignore the complaint.
3. **Save Aster's next action.** Open Aster, choose **Set next action or owner**, and save the prefilled form. Aster moves to Waiting. Disputed money stays at $14,400 and cash stays at $0.
4. **Reload the page.** The action, owner and date are still there.
5. **Watch a promise break.** Open Crest and use **Go to next day**. On day 2 it reads "Promised for today". On day 3 it reads "Promise broken 1 day ago" and moves to Act first.
6. **Try an invalid payment.** Open East, choose **Mark payment received** and save it empty. Then add a reference, tick the confirmation and save. Cash becomes $9,000 and follow-ups completed does not change. **Undo last entry** reverses it.
7. **See the empty states.** Search for "zzz". Then use **Show all resolved** and accept the warning that it replaces your entries. The search is cleared and the queue says every invoice is resolved.

## Who it is for

| | |
| --- | --- |
| Buyer | The finance manager of a B2B distributor that sells on credit |
| Primary user | A finance operator with 30 minutes each morning |
| Outcome sought | Collect undisputed cash sooner, without damaging customers who have a valid complaint or a live promise |
| Workflow replaced | Sorting a spreadsheet by age and looking for notes in other places |

## How the queue is ordered

There is no score. An invoice whose next step has a future date goes to Waiting, even if it is old or was unanswered before. Any other invoice goes into the first group that fits. Within a group, larger amounts come first, then older ones.

| Group | Rule | At the start |
| --- | --- | --- |
| Act first | Undisputed, and something already slipped: a broken promise, 2 or more unanswered follow-ups, or 30 or more days overdue with no commitment. Also any planned action past its date | East, Dune |
| Unblock a dispute | The customer contests the invoice | Aster, Grove |
| Routine follow-up | Undisputed and recent | Brook |
| Waiting | A promise is not due yet, or a next action has a future date | Crest |

Each suggestion answers three questions: can we collect it, why now, and what it does to the customer relationship.

**Main trade-off.** Aster is the largest invoice but comes third. It is not collectible today, so East and Dune go first. It still beats Brook, because a dispute with no owner keeps ageing, while a 10-day-old first reminder can wait a day. The cost is that a large, recent invoice can sit below a small dispute. **Order by: Largest amount** shows that view.

## Rules a reviewer may want to check

- **Promises.** A promise covers the whole promised day and is broken from the next day. It then moves up even if a later next action was set while the promise was still live. A next step set after the promise broke is respected, and the invoice waits for it. A new promise replaces the old one. A promise cannot be recorded while a dispute is open.
- **Repeated broken promises.** The queue shows how many a customer has broken, even while a new date is pending. It does not change the order: how many are too many is for finance to decide. A date changed before it passed does not count.
- **Disputes.** The whole amount is held out of collectible cash, because the sample does not say how much is contested. An unchecked claim (Grove) goes to the operator to verify. A known disagreement (Aster) goes to the account manager. Logging a follow-up on a disputed invoice shows a warning not to send a payment reminder, but does not block it. Treating Aster as known and Grove as unchecked is my reading of the brief.
- **Follow-ups.** A follow-up cannot be saved without a check-back date, or without a note if the customer replied. A *planned* action is not a completed follow-up. When its date arrives, the invoice returns to the queue. A follow-up does not finish or remove a planned action: the earlier of the two dates brings the invoice back. Finishing an action asks if anyone reached the customer, so the app never assumes it. Once the account manager reports back, the app asks for the next step. It suggests escalating again only if the customer answers and then goes quiet twice more.
- **Money.** Only **Mark payment received** adds to cash. Closing without payment (credit note, reissue, write-off) leaves the queue but is counted separately. Collectible + disputed + promised always equals open overdue.
- **Handled today** counts invoices that needed something today, that you acted on, and that need nothing else today. Acting on an invoice that was only waiting does not use a slot. After three, the app stops suggesting more.
- **Partial payments are out of scope.** The payment form accepts only the full amount and says so. Changing an amount after a dispute is also out: close the invoice as reissued.
- **Missing facts stay missing.** Sample events have no dates because the brief gives none. Each invoice lists what we do not know. Account manager availability is stated only for East.

The 2-follow-up, 30-day and 90-day (date typo guard) limits are my assumptions, not customer policy. They are constants in `src/domain/rules.ts` and `validation.ts`.

## Success metric

**Share of collectible cash received within 14 days of a completed follow-up.** For each completed follow-up on an undisputed invoice, check whether full payment was confirmed in the bank within 14 days. Divide the dollars received by the dollars followed up, counting each invoice once.

To measure it, record 4 weeks with the current spreadsheet as a baseline, then compare 4 weeks with the tool. Results can still move with customer mix and season, so a before/after comparison is evidence and not proof. Watch two guardrails: follow-ups completed per day (activity, not success) and reminders sent to customers with an open dispute (should be zero).

The prototype has produced no real recovery and I did no customer research. The screen keeps cash received and follow-ups completed as separate figures for this reason.

## Run it locally

Needs Node 22.12 or later in the 22 line, 24, or 26 and later.

```bash
npm install
npm run dev                                   # development server
npm test                                      # rules, validation and storage
npx playwright install chromium && npm run e2e  # browser checks on the built app
E2E_BASE_URL=https://rodrigo714-gmail.github.io/collections-desk/ npm run e2e  # same checks, deployed site (bash)
npm run e2e:all                               # also Firefox, WebKit and phone sizes (npx playwright install)
npm run check                                 # unit tests, build and Chromium
```

The deployed site check in PowerShell:

```powershell
$env:E2E_BASE_URL="https://rodrigo714-gmail.github.io/collections-desk/"; npm run e2e
```

## Engineering choices

- **React, TypeScript and Vite as a static site.** One user and no integrations, so there is no server to run or fail.
- **An append-only event list.** Case status is always replayed from history (`src/domain/caseState.ts`), never stored. A reminder cannot become a settlement by accident, because only one event type adds cash. Undo adds an entry and keeps the original visible.
- **Rules are pure functions** in `src/domain`, separate from the screens, so the boundaries can be tested directly.
- **Browser storage.** Changes are saved in `localStorage` and read back before the app says "Saved". They stay in one browser on one device. If saving fails or the saved data is unreadable, the app says so. Two open tabs join their entries instead of overwriting each other.
- **A fixed sample day** (14 December 2026) that you can move forward, so every reviewer sees the same queue.

The reasons behind these choices, what was rejected and what would change them are in [docs/decisions.md](docs/decisions.md).

## What was tested

Automated, and run on every pull request and before each deploy:

- **The advice itself:** 28 situations in `tests/unit/priority-cases.ts`, each with the group, action and owner a finance operator should see, and why, plus 5 comparisons of which invoice goes first. The expected answers were written before running the code.
- **Unit tests:** starting queue and totals, promise on day 0, 2 and 3, first and second unanswered follow-up, 29 and 30 days overdue, late planned actions, payment, closing, undo, invalid input, damaged storage, plans kept alongside follow-ups, contact made through a planned action, and the money and undo rules over random histories.
- **Browser tests** in Chromium, Firefox, WebKit and two emulated phones: Aster and Brook with save and reload, promise breaking, invalid then valid payment, reminder without cash, both empty states, keyboard-only use, damaged storage, a 360-pixel-wide screen, long links, unsaved drafts, impossible dates, focus, browser Back, two open tabs, and automatic accessibility checks on every form and notice.

Not tested: Safari itself (including what it says about an impossible date), a real phone, a real screen reader, use by a real finance operator, and more than six invoices.

## Known limitations and next steps

- One browser, no shared data. The account manager is simulated: the handover is recorded, not sent.
- No partial payments, amount changes, public holidays or time zones.
- A promise can be recorded for a date up to 90 days away with no approval step.

Next I would watch an operator use it on a real morning, test the 2-follow-up and 30-day limits against past invoices, and then add partial payments and a shared database. [ROADMAP.md](ROADMAP.md) has the order and what must be true before each step. [CHANGELOG.md](CHANGELOG.md) lists what changed.

Left out on purpose: bank connections, sending reminders, ledger sync, legal collections, an account manager screen, login, and any AI or predictive feature. Simple, explainable rules cover this decision, and a prediction would need payment history that we do not have.

## AI contribution

Claude Code (Claude Opus 5.6) proposed the rules, wrote the code, tests and this README from the exercise brief, and ran the checks, including a pass over every action on the published site.

My part was direction. After the first version I had a separate Claude Code session review it as a strict outsider. It reported 16 problems, which version 1.1.0 fixes. I kept the priority order the agent proposed: East and Dune before Aster. I also tried the published app myself and it worked. For the full set of cases I relied on the automated tests and the agent's checks. [AGENTS.md](AGENTS.md) holds the working rules for any coding agent.
