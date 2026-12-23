# Roadmap

Direction, not a promise: there are no dates because nobody has used the prototype for real work yet. Each step says what has to be true before starting it.

## Now: find out if the order is right

- Watch a finance operator use it on a real morning. Do they agree with the three picks, and where do they ignore them?
- Compare the 30-day and 2-follow-up limits with past invoices. Both are assumptions today.
- Try it with a real screen reader, on a real phone and in Safari.

**Done when** the limits are backed by data, or changed because of it.

## Next: remove what blocks daily use

Start once operators agree with most of the picks.

- **A limit for broken promises.** The count is visible, but every new promise still sends the invoice back to Waiting. Decide with finance how many are too many, and what happens then.
- **Partial payments and amount changes**, including how much of a disputed invoice is contested.
- **The success metric in the app:** share of collectible cash received within 14 days of a completed follow-up.
- **More than six invoices:** import from a spreadsheet, and check that the queue is still readable with a few hundred.

## Later: more than one person

Start once one operator uses it every week.

- A shared database with login and a record of who did what. This replaces browser storage.
- A view for the account manager. The handover is only recorded today.
- Public holidays and time zones.
- Approval for promises that are far away or repeated.

## Not planned

- **Sending reminders, bank connections or payments.** The tool helps to decide. A person still does the contact and confirms the money.
- **A predicted chance of payment.** It needs payment history that we do not have, and the rules can be explained without it.
- **Legal collections.**

Finished work is listed in [CHANGELOG.md](CHANGELOG.md).
