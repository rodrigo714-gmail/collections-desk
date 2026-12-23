# Decisions

The choices that shaped the prototype, what else was possible, and what would make us change our mind. Add new ones at the end. If a decision is replaced, keep it and link to the new one.

## 1. Rules in a fixed order, not a score

**Decision.** An invoice belongs to one group, and inside the group the larger amount goes first.
**Why.** The operator can read the reason for each position and defend it to finance. We have no payment history to justify weights.
**Instead of** a weighted score, which looks precise without evidence, or a predictive model, which needs data we do not have.
**Cost.** A large, recent invoice can sit below a small dispute.
**Revisit when** past invoices show which signals really precede payment.

## 2. History is stored, status is not

**Decision.** Every entry is added to a list, and the status is worked out from it each time. Undo is one more entry.
**Why.** Status cannot disagree with history, and only one kind of entry can add cash.
**Instead of** editing a status field on each invoice, which loses who did what and makes undo guesswork.
**Cost.** Every rule has to work over any sequence of entries. Random histories in `tests/unit/invariants.test.ts` check the money rules.

## 3. Saved in the browser

**Decision.** `localStorage`, read back before saying "Saved".
**Why.** One user, no integrations and no login: a server would add things to run and nothing to learn.
**Instead of** a hosted database.
**Cost.** One device, no backup, no sharing.
**Revisit when** a second person needs the same queue.

## 4. A dispute holds the whole invoice

**Decision.** The full amount leaves collectible cash until the claim is settled.
**Why.** The sample does not say how much is contested, and a guess would look like a fact.
**Instead of** estimating a contested share.
**Cost.** Aster's $12,000 may include money that nobody questions.
**Revisit when** partial amounts are supported.

## 5. The limits: 30 days and 2 unanswered follow-ups

**Decision.** Both are named constants in `src/domain/rules.ts` and are described as assumptions.
**Why.** A limit was needed to separate routine from urgent, and the brief gives none.
**Instead of** making them editable, which would move the question to the operator without answering it.
**Revisit when** they have been compared with past invoices. This is the first item in the [roadmap](../ROADMAP.md).

## 6. Two tabs join their entries

**Decision.** When a tab hears that another one saved, it keeps the entries of both.
**Why.** Reading storage before saving was tried first and still lost an entry when both saved at the same instant, because browsers pass changes between tabs with a delay. Entries are only added, so joining them loses nothing.
**Instead of** letting the last save win, or locking the second tab.
**Cost.** If the two entries contradict each other, both stay in the history and the operator has to undo one.

## 7. Broken promises are counted, not ranked

**Decision.** The queue shows how many promises a customer has broken. The order does not change.
**Why.** The pattern matters to the operator, but how many are too many is a credit policy, and that is for finance to set.
**Instead of** choosing a number ourselves.
**Cost.** A customer can still return to Waiting with a new date after several broken ones, though now it is visible.
**Revisit when** finance sets a limit.
