# Changelog

All notable changes to Mouny, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/):

- **Major** (**x**.0.0): the app looks and is organised differently enough to relearn
- **Minor** (1.**x**.0): new features or changes you'll notice
- **Patch** (1.x.**y**): fixes only

> **About the version numbers.** Until October 2026 the version was bumped by hand and lagged behind the work: everything from April to September 2026 went out as "1.0", and several feature releases went out as patches (1.2.1–1.2.7). The history below is renumbered from the commit log so each release gets the version it should have had. The old label is shown in brackets where there was one, e.g. *(was 1.2.7)*.

---

## [Unreleased]

> **Migration required:** `20261120000100_reopen_period.sql`. Run it before deploying. Without it, "Undo" after closing a period fails with an error (closing itself still works).
>
> **Migration required:** `20261123000100_covered_amount.sql`. Without it, recording works as before, but saving an expense that someone covered fails with an error.

### Added

- **Covered by someone else.** On an expense, "Someone covered part of this?" records what another person paid: half of a purchase, or all of it ("They paid all of it", for a gift). Only what you paid leaves your account and counts against your budget. The ledger shows the covered part under the amount, and **Insights → This period** totals what others covered and what living cost in all.

- **Undo a close.** Closing a period can be taken back until something is recorded in the next one: from the "Period closed" toast, or from Periods. The empty period opened after it goes away.
- **"Not paid yet" asks when.** Pick tomorrow, the coming Monday, or any date, and the payday prompt stays away until then instead of coming back every morning.

- **Insights → Checkup**: a financial planner's checkup that looks beyond one period. Four checks, each with a verdict (Healthy / Watch / Act now), the number behind it against a rule of thumb, and one next step:
  - **Debt load**: loans plus what's owed on cards, in months of income, and repayments as a share of income (healthy under 20%; banks cap installments at 30%).
  - **Safety net**: how many months of needs (bills plus everyday spending) your savings would cover if income stopped, and how long to reach 3 months at what you usually keep.
  - **Fixed costs**: the share of income locked into bills (healthy under 35%), and bills whose price went up.
  - **Lifestyle creep**: everyday and lifestyle spending growth against income growth over your recent closed periods.
- Nothing new to enter: every check is worked out from what you already record, with a usual month taken as the median of your last closed periods.

### Changed

- **Opening a period needs only the pay date.** Expected income is optional (for income that varies, or pay that's late), and the destination account is gone: it was saved but never used.
- **Home says one thing when payday has come.** While "Got paid?" shows, the status reads "Payday due" and the warnings about running short "before payday" wait; "Not paid yet" brings them back.
- Bills still due show once on Home, in the sentence under the number, not again in the bar's legend.
- Reminder topics and the evening time show only once reminders are on for this device, so switches no longer look on while nothing arrives.

---

## [2.1.0] — 2026-11-10

Recording is lighter and the numbers agree with each other. Accounts say what their money is for, keep your own order, and can be counted instead of reconciled entry by entry.

> **Migrations required, in order:** `20261109000100_account_roles.sql`, `20261109000200_cash_count.sql`. Run them before deploying. Without the first, adding or editing an account and transfers fail.

### Added
- **Account roles.** Each account is *Everyday*, *Credit* or *Savings*, separately from where it sits (bank, cash or the new *e-wallet*). Savings accounts are what *Saved* used to mark.
- **Your own order.** Reorder accounts once; the first everyday account is the default in every form, and pickers group by role in that order.
- **Credit cards and pay-later.** A credit account may go below zero down to its limit; what's below zero shows as owed, with a *Pay off* button.
- **Count balances.** Enter what's actually in each account and choose how the difference is recorded: as spending or income in *Unrecorded*, or as a correction. Home suggests it after a stretch without entries.
- **Payday prompt.** On payday Home offers to start the next period and says what closing does first.

### Changed
- **No dead end when a balance is short.** Instead of *Insufficient balance*, the form offers to top up from another account and save, or to count the account.
- Categories you use most come first, and the top one is picked. The amount field is focused when the form opens. Quick amounts only show for their own type.
- **One set of words:** *Left* (to spend this period), *Saved* (put aside this period), *In savings* (savings balances), *Kept* (income minus spending) and *Bills due*.
- Home says *Runs short* with the reason, instead of *On track*, when the money won't last to payday.
- Insights' *Kept* forecast matches what closing the period shows. *Where it went* lists spending only. Insights is shorter on a phone.
- Each period has one name, its start month, and dates are in English throughout.
- On a phone, Accounts is a tab; Categories, Periods and Settings are under *More*.
- A drawer opened from another drawer (Ledger → payment) stacks on top of it instead of overlapping.

### Fixed
- *Pay 500rb* on a debt or in Plan opened the form with the full amount.

---

## [2.0.0] — 2026-10-27

A new look and a new layout. Mouny is calmer: white pages, ink and cobalt instead of green, notes first in the ledger, and at most one suggestion per screen, always with a button that does it. It never fills anything in on a guess.

> **No migrations.** Nothing in the database changes; deploy as usual. The saved offline cache is cleared once on update, so the first load after updating fetches everything fresh.

### Added
- **Four places to go:** *Home*, *Ledger*, *Insights* and *Plan*, plus Add in the middle. Settings opens from your avatar.
- **Insights.** *This period*, *Habits*, *Cash flow*, *Trends* and *What if* tabs. Each block says what it found first, then shows the chart and how it was worked out. Comparisons are against your own usual (median), not a fixed target.
- **Plan** gathers *Bills*, *Debts* and *Wishlist*, with what's coming up laid out by pay period and a pay button on each row.
- **Bills** show their price history; subscriptions get an audit that spots a price rise (*Netflix 54rb → 65rb*) and ones left paused.
- **Debts** split into what you owe and what you're owed, with a payoff plan that knows this period's payments.
- **Wishlist** shows when each wish is in reach at your current pace (*3+ years* when it's far off) and answers *Can I afford it?*
- **Your name.** Set it in Settings and Home greets you by it, by time of day. It's saved to your account, so every device picks it up.
- **Ledger calendar** tints each day by how much was spent, marks days over the daily allowance in soft red, and explains itself with a small legend.
- **Note search** in the ledger, with how many entries match and their total.
- **Desktop:** a command palette (Ctrl/Cmd+K), with N for a new entry, / to search, G L and G I to jump to the Ledger and Insights; a bulk bar and a side panel for entries.
- Accounts split into spendable and savings, with how long the spendable money lasts. Categories group by kind and suggest a budget from your median.
- Closing a period shows a short recap.
- **Getting set up.** A new account's Home walks through three steps: add where your money is, choose categories (the usual set, or your own), open the first period. Each step ticks itself off when it's done; nothing to dismiss.

### Changed
- **Ink & Cobalt.** Brand green is gone. Main buttons are ink on light and cobalt on dark, so dark mode never shows white buttons. Category kinds: Everyday orange, Bills violet, Lifestyle amber, Savings teal.
- **Home** leads with what's safe to spend today, one status word and a bar showing how much of the period is used, then one suggestion, your balances, bills due and today's entries.
- **Ledger rows** use the note as the title. Day totals are quieter.
- **Debts, Wishlist and Categories read like Bills:** open rows under plain headings, each with one pill for its next step (*Pay 334rb*, *Collect*, *Buy 1,5jt*) or its amount on the right, instead of a stack of boxed cards. Debts shows *You owe* and *Owed to you* one after the other instead of a switch; Wishlist splits into *Ready to buy* and *Saving up*; a category's budget reads as what's left (*397rb left · ahead of pace*).
- **Nothing is guessed.** Pay-from account, category kind and the expected payday are always chosen by you. Past an expected payday, Home says so and offers to close the period.
- Short amounts use a decimal comma (*1,5jt*). Periods are named by the month they start in. All app text is in English.
- One main button per screen. Inputs are 16px on phones so iOS doesn't zoom.
- Settings only holds settings. Sign-in pages, empty states, offline and error screens are calmer.
- **Faster first load.** The sign-in page downloads about a third less, and Home on a phone about 30% less: the charts, the date picker, the command palette and forms load when they're first opened.

### Fixed
- **Turning reminders on** waited no time for the app to finish setting up on a first visit, then said you were offline. It now waits up to 10 seconds and says what's actually wrong.
- The bottom bar clears the iPhone home indicator, and the top bar stays put when you scroll.
- Logging out while offline says why it can't.
- No flash of a missing name or avatar while the page loads.
- Wishlist cards no longer make the page wider than a phone.
- Leftover money isn't promised to both a debt and a wish.
- Plan, Bills and *Can I afford it?* wait for the period's entries before answering.
- The ledger calendar's daily share leaves room for bills still due, so paying the rent no longer turns earlier days red after the fact.
- *Unusual for you* counts a big one-off (a new phone) once, instead of stretching it over the period into a 2900% rise.
- If an older period fails to load, Insights, the close-period recap and bill history go ahead with the rest instead of loading forever.
- **Screen readers:** form fields are tied to their labels, segmented choices say which one is picked, the bottom bar says which tab you're under (Bills counts as Plan), and the category donut reads out its split. Date buttons say what the date is for (*Due date, 12 Oct 2026*), pickers like *Pay from* and rows of choices like *Category* are named by their label, and a button keeps its name while it's saving.
- The installed app's title bar and launch screen are white, matching the pages (they were off-white).

---

## [1.17.0] — 2026-10-12

Wishes can be split into parts, bills can be marked paid from the add form, and the overview and ledger compare like with like.

> **Migrations required, in order:** `20261009000100_wish_parts.sql`, `20261012000100_transfer_note.sql`. Run them before deploying. Without the first, the wishlist loads as before but parts can't be saved; without the second, a transfer's note is left off and the transfer still goes through.

### Added
- **Wish parts.** Split a wish like *Rakit PC* into its parts (motherboard, CPU, …), each with its own price, and buy them one at a time. Buying a part records an expense on the wish, or marks something bought before it was tracked. Money saved for the wish goes toward its parts; undoing a part puts it back. The wish is done when every part is bought.
- **Mark an expense as a bill's payment.** Adding an expense in a category with a bill still due offers that bill (*Rent · 2jt · due 5 Oct*). Picking it marks the bill paid, so it stops being held back from *Safe to spend*. Works when editing too, to fix entries made before.
- **Transfers take a date and a note.** A transfer made yesterday can be dated yesterday, and a note (*rent pot*) replaces the plain "Transfer to …".
- **Discard check.** Tapping outside a half-filled transaction form, or pressing Escape, asks before throwing it away.

### Changed
- **Balances lead on a phone.** The overview's headline card shows what your accounts hold (the closing balance for a closed period) and taps through to Accounts. The income, spent and to-savings tiles move to a *This period* card at the top of analytics.
- **Financial health is a full-width row** closing the headline card; its reasons open in place.
- **Comparisons with last period are like for like.** Mid-period, the overview set spending so far against last period's whole total, so it read as "down" every time and the health score started each period at Excellent. The health score, *unspent vs last period* and the Spent tile now use where this period's pace ends it (marked *on pace*), and wait until day 3.
- **One "spent" across the ledger.** Calendar bars, day and list totals now leave savings out, as the hero's *Spent* does; savings show beside them.
- **The calendar's daily mark matches the hero.** Days are marked against the same safe daily amount the hero shows, on everyday spending only, so paying rent doesn't mark the day as over.
- The ledger hero shows bills still due, so its parts add up to what came in.
- Loading shows the shape of the page instead of grey lines. A trend that can't load says so, with Retry, instead of charting periods as Rp0.
- CSV exports name the period, list oldest first, and say *Saved* / *Transfer in* instead of raw types.

### Fixed
- **Swiping the day rail or filter chips scrolls them again.** On phones those swipes were taken for switching tabs.
- A bill paid from the add form counted twice in *Safe to spend* (the payment, and the bill still held back). Mark it as the bill's payment to fix it.
- Escape in a nested picker closed the whole form behind it. It now closes only the top drawer; a date popover's Escape closes only the popover.
- Editing an uncategorised expense no longer gives it the first category on save.
- A period's transactions or debts that fail to load show an error with Retry, instead of an empty ledger, Rp0 or a missing health score.
- Drawers are dialogs to screen readers, keep focus inside while open and return it after; tabs, filters, calendar days and icon buttons are labelled.

---

## [1.16.0] — 2026-10-07

### Changed
- **One headline card on the overview.** *Safe to spend*, financial health and the period summary are one card. Its bar splits income into spent, saved, bills due and safe.
- The mobile header is the logo and the period chip on one row. Quick add is desktop-only, since the bottom nav has the **+** button.
- On desktop the right column holds balances (with accounts), today/week and spending by account.
- The stats card is gone: pace moved into the projection, and the period ranking into the spending trend, where an open period is ranked by its projected end. The by-day-of-week chart and the savings-rate insight were removed.
- The health score waits for debts to load instead of assuming there are none.

---

## [1.15.0] — 2026-10-07

The app now works offline, the sign-in pages match the rest of the app, categories have kinds, bills and quick amounts arrive, and balances, debts and wishes can no longer drift out of step.

> **Migrations required, in order:** `20261005000100_ledger_integrity.sql`, `20261005000200_archive_and_unperiodized_transfers.sql`, `20261005000300_savings_accounts.sql`, `20261005000400_move_to_savings.sql`, `20261006000100_calculation_fixes.sql`, `20261007000100_recurring_bills.sql`, `20261007000200_quick_transactions.sql`, `20261008000100_reminders.sql`. Run them before deploying this version: transfers, collections, balance adjustments, archiving and savings accounts depend on them. They keep every current balance as it is.

### Added
- **Every balance change is in the ledger.** Transfers between accounts, collected receivables and balance adjustments now show up as transactions. An account's balance always equals its opening balance plus its transactions. Transfers and adjustments still work between pay periods; they're then recorded outside any period.
- **Savings accounts.** Mark an account (like a separate savings pocket) as a savings account:
  - Moving money into it counts as saved for the period, and the money stays in your total balance. Before, a savings expense made the money disappear, and a transfer didn't count as saving.
  - Moving money back out to an everyday account takes it off what the period saved. Moves between two savings accounts don't count.
  - Runway and what's left to spend leave savings accounts out.
  - When you pick a savings category while a savings account exists, the form offers to record a transfer instead.
  - **Move to savings account.** A savings expense recorded earlier (the money went nowhere) can be moved into a savings account from its detail sheet. It becomes a transfer with the same date and note: the source balance doesn't change, the savings account gains the money, and the period's numbers stay the same.
- **Archive accounts.** An account with transactions can't be deleted, so the app now offers to archive it once its balance is zero. An archived account is hidden from your accounts and pickers, its history stays (locked), and you can restore it from the Accounts page.
- **Works offline.** Your last balances and transactions are saved on the device, so the app opens with them even without a connection. A banner shows when you're offline. Changes are blocked while offline, with a clear message, so nothing gets lost.
- **Update prompt.** When a new version is ready, a toast offers **Reload** instead of switching versions while you're filling in a form. An open app checks for updates every hour and whenever you return to it.
- **Category kinds.** Each expense category is now *bills*, *everyday*, *lifestyle* or *savings*. The category list is grouped by kind.
- **Needs / Wants / Savings card** in analytics, measured against the 50/30/20 guide.
- **Category detail sheet.** Tap a category to see this period's total, budget progress and recent transactions, with Edit and Delete.
- Proper install icons for Android (maskable) and iOS (apple-touch-icon).
- **Bills & subscriptions.** Add what you pay every month or year (rent, electricity, Netflix, a yearly domain), with an optional last payment for installments. *Safe to spend* now holds back the bills still due this period, so it's honest from day one; the daily allowance, runway and projections follow. Pay a bill in two taps from the dashboard's *Bills this period* card, with the amount editable for bills that vary. The Bills page shows what they cost per month and per year, and you can pause or end any of them.
- **Smarter insights.** The overview’s insight card now ranks what matters most and shows up to four lines: when your money runs out at this pace (with a date), bills that are overdue or due this week, a category well above or below your usual for this point in the period, spending against last period at the same day, and what your subscriptions cost a year.
- **Quick amounts.** Set up one-tap amounts on a category (open it from Categories), like *Parkir 2rb* and *Parkir 5rb*, optionally named (*Kopi* under Food & Drinks). They show as pills on the overview and at the top of the add form. A tap asks only which account paid and an optional note; the date is today, and the account you used last time is picked for you.
- **Appearance setting.** Choose Auto, Light or Dark from the Menu. Auto follows your device, and now switches as soon as the device does.
- **Reminders.** Push notifications for bills coming due, debts, budgets running out and a daily check-in, turned on per device from the Menu. An hourly job sends each one once.

### Changed
- **Debt money no longer skews your stats.** Lending money used to count as spending, and borrowing as income. Both now count as transfers, and so do collections and transfers between your own accounts. They move your balance but stay out of income, spending, savings rate and the health score. Debt payments still count as bills. Existing lending and borrowing transactions are converted automatically.
- **Linked transactions stay in step:**
  - Deleting a debt payment puts the amount back on the debt.
  - Deleting a wish purchase or instalment takes it off the wish.
  - Deleting one side of a transfer deletes both sides.
  - You can't edit the amount, account or type of these transactions, and there's no undo when you delete one.
- **Corrections can take an account below zero.** For example, deleting income you've already spent. The account is then flagged as overdrawn. New spending and transfers still can't overdraw.
- **Closed periods are locked.** Their money can't change, though you can still fix a note or category. A transaction's date has to fall inside its period, and periods can't overlap.
- The daily pace and projections now use the category's kind to decide what counts as a bill. Before, the app guessed from the category name.
- The sign-in, forgot-password and reset-password pages now use the app's own layout and styling.
- Toasts are now a compact pill at the top centre, matching the offline banner.
- Error messages are in plain language instead of raw database text. A failed load shows one toast instead of one per page. That toast stays silent while you're offline and goes away once data loads again.
- The status bar colour follows the app's theme instead of staying black.

### Fixed
- **Dark mode covers the whole app.** Forms, drawers, analytics, charts and the calendar kept light colours in dark mode. They now follow the theme.
- **Light mode stays light on Samsung phones.** With the phone in dark mode, Samsung Internet (and Chrome's "darken websites") darkened the app on its own. Choosing Light now keeps it light.
- **Quantities with a comma.** Typing `0,5` gram in a quantity wish recorded 5 grams (and ten times the cost). A comma is now read as the decimal separator.
- **Recording a debt is all or nothing.** When lending more than an account held, the receivable was saved without the money leaving; trying again made a second one. The debt and its transfer are now saved together.
- **Editing a debt's total can't lose a payment.** A payment made at the same moment (on another device) could be wiped from the remaining amount. The database now works the remaining amount out itself.
- **Savings accounts count once.** Salary paid straight into a savings account and then moved out counted twice in net and *Safe to spend*. Income into a savings account now counts as saved, and spending from one comes off what's saved.
- **Closed periods stay as they closed.** Marking an account or category as savings rewrote the numbers of periods already closed. Each transaction now keeps the savings flags it had, and closed periods keep theirs.
- **Repaying a cash loan isn't spending twice.** Borrowed cash comes in as a transfer and spending it is counted, so the repayment is now a transfer too. Pay-later and installment payments are still expenses.
- **Closing a period.** It can't close before its last transaction, the closing balance is taken from the accounts in the database, and a closed period can't be reopened.
- *Safe to spend* in the add-transaction form now matches the dashboard (money moved into savings isn't spendable).
- Editing an amount with decimals (older data) no longer reads it ten times too high.
- Categories with a zero budget no longer scramble the budget order in analytics.
- Short amounts show negatives properly (`-1.5jt`, not `-1500000`).
- **Balance adjustment.** A minus typed before the number, or the minus sign some phone keyboards type, was dropped. Any minus in the field now makes it negative, and a **+/−** button flips the sign for keypads with no minus key.
- The app no longer signs you out when you open it offline with an expired session. It refreshes the session once you're back online.
- The bottom nav and drawers now clear the iPhone home indicator.
- The app font (Barlow) now loads offline too.
- Signing out also clears your data from the device's offline copy.

### Internal
- **Complete database schema in `supabase/migrations/`.** It replaces the earlier patch migrations, which assumed tables that had been created by hand. A fresh Supabase project can now be set up from the repo alone. It covers tables, constraints, indexes, the balance and category-kind triggers, row level security, and every RPC. The schema also adds:
  - one active pay period per user
  - `transfer_balance` checks for amount and accounts
  - edits to a transaction's amount, account or type move the balance through the trigger
- Removed the unused `active_period_summary` view from the generated types.
- The ledger migration also:
  - adds the `transfer_in` and `transfer_out` transaction types, with `transfer_id` / `debt_id` links
  - adds composite foreign keys, so a row can only point at the same user's rows
  - lets balances change only through transactions (the app can no longer write `accounts.balance`)
  - adds an `adjust_balance` RPC
  - finds and drops the old hand-made balance trigger, whatever it was named, so nothing is counted twice
- Removed the client-side fallbacks for paying and collecting debts and for editing transactions. The RPCs they stood in for are always part of the schema now.

---

## [1.14.2] — 2026-10-02 *(was 1.2.7)*

Fixes for deep links, long histories and money writes, plus CI.

### Fixed
- **Opening a page by URL on Vercel.** Refreshing on a page like `/transactions`, or opening the password-reset link from email, used to return a 404 for anyone without the installed app.
- **Totals for long histories.** Supabase returns at most 1000 rows per request, so periods with more rows came out short, with no error. Period totals are now added up in the database.
- **Wish purchases are atomic.** Buying a wish or paying an instalment records the expense and the wish's progress together, and blocks the same instalment from being recorded twice.
- A page that crashes or fails to load now shows an error screen with a reload option instead of a blank page.
- Transfers can no longer be made without signing in.

### Internal
- CI runs lint, unit tests, a production build and a headless-browser smoke test on every push and pull request.
- Cleared the remaining lint and build warnings.

---

## [1.14.1] — 2026-10-01 *(was 1.2.6)*

### Fixed
- **Blank page in production.** Two library bundles depended on each other, so React sometimes never started. All libraries except the charts now ship in one bundle.

---

## [1.14.0] — 2026-10-01 *(was 1.2.5)*

Pages load faster and share data, and money writes are safer.

### Changed
- **Instant page switches.** All pages read from one shared cache, so moving between pages shows data straight away. Shared data is fetched only once.
- **The selected period carries over** between Overview and Ledger, and survives a reload.
- **Smaller first load:** about 426 KB to about 250 KB gzipped. Pages load on demand.
- Switching periods or saving no longer flashes a loading screen.

### Fixed
- **Atomic money writes.** Editing a transaction, paying a debt, collecting a receivable and contributing to a wish each happen as one database transaction. A dropped connection can no longer leave balances out of step.

### Internal
- Added Vitest, with tests for period stats, spending pace, the health score, dates, debt and wish plans, and the period store.

---

## [1.13.0] — 2026-10-01 *(was 1.2.4)*

### Added
- **Desktop sidebar overview:** the period's day number, what's left, and how much income is used. Badges show overdue debts and wishes you can afford.
- **Redesigned Menu:** a profile card, the current period with Close / Open period, and a live summary line on each row.
- The day sheet on the dashboard shows category icons instead of coloured dots.

---

## [1.12.0] — 2026-10-01 *(was 1.2.3)*

Big updates to Debts and the Ledger.

### Added
- **Debt payoff plan.** An estimated debt-free date, and how much to set aside this period to meet due dates.
- **"Coming up"** timeline of debts and receivables due in the next 30 days.
- **Debt payment history**, editable debt details, and a WhatsApp / share reminder for receivables.
- Quick amount chips in the pay and collect forms.
- **Ledger summary card:** what's left, a spent / saved / left bar, and the daily allowance.
- **Transaction detail and edit.** Tap a transaction to edit or delete it. Deletes can be undone.
- **Search and filters** in the All tab, grouped by day with subtotals.
- The calendar marks days that went over the even daily share of income.

### Fixed
- Rent, instalments and other large one-off expenses no longer distort the daily pace. Before, paying rent early in a period could project as about −Rp 23 jt.

---

## [1.11.0] — 2026-09-30 *(was 1.2.2)*

### Added
- **Accounts overview:** how your balance splits across accounts, how many days it covers at your current pace, and a balance-over-periods chart.
- **Account detail sheet** with money in and out, recent transactions and Transfer.
- Overdrawn and low accounts are flagged.

---

## [1.10.0] — 2026-09-30 *(was 1.2.1)*

A wish-list redesign and a round of correctness fixes.

### Added
- **Wish list roadmap.** Estimates when each wish becomes affordable, based on what was left over in the last three periods.
- **"Want it by" date** for wishes: shows whether you're on track and how much to set aside per period.
- Optional icons for wishes, and a "Came true" list of purchased ones.
- A shared summary card design across Wish list, Debts, Accounts, Categories and Period History.

### Fixed
- The health score no longer counts receivables as debt.
- Savings are no longer counted as "Spent". Uncategorized expenses get their own group, so breakdowns add up to 100%.
- Day counts include both the first and last day, and dates no longer shift by a day in WIB.
- Stale data after quick period switches, and missing refreshes after adding a transaction.
- CSV export: opens correctly in Excel and is protected against formula injection.
- Hash routing / base path, and reloading the reset-password page.

---

## [1.9.0] — 2026-09-30 *(was 1.2)*

A desktop layout, analytics in Overview, and savings treated as unspent money.

### Added
- **Desktop layout:** a breadcrumb top bar with Add Transaction, and a list-plus-side-card layout on every page.
- Desktop analytics: spending by account, by weekday, and a period comparison.
- **Savings categories.** Mark a category as savings; money moved there counts as *unspent*, not spent.
- Period History shows **Unspent / Overspent**, with income, spending, money moved to savings, and what was left.
- Analytics moved into Overview, with a category donut chart, a week picker, and a short list of insights.
- Duotone category icons with separate icon and background colours, and illustrated account type icons.

### Fixed
- Debts can be paid or collected from any account, not only the one they were created with. The app checks the account has enough balance.
- Period day counts, dates and projections. Closed periods stop counting days at their end date.
- Projections show only after 3 days of data and explain what they assume.

---

## [1.8.0] — 2026-09-23 *(was 1.1)*

Budgets and trends.

### Added
- **Category spending targets** (budgets), edited from the Categories page.
- **Multi-period spending trend** chart.
- An All tab in the mobile ledger.
- A simpler Add Transaction drawer, and gestures on calendar day cards.

### Changed
- The Today screen is simpler, and ledger analytics are easier to find.

---

## [1.7.0] — 2026-08-31

### Added
- **Wish list contributions:** save towards a wish over time, with a progress bar.
- **Bulk select on desktop:** delete, recategorize or export several transactions at once.

### Fixed
- Desktop: page titles, sidebar branding, and scrolling inside modals.

---

## [1.6.0] — 2026-07-30

A redesign of the dashboard, transactions and navigation.

### Added
- Spending projections in period analytics.
- Empty states on every list page.

### Changed
- **New design** for the dashboard, transactions and navigation.
- Accounts moved into the bottom navigation.
- Amount inputs, date formats and the account picker work the same way in every form.

### Removed
- The Settings page.

### Fixed
- Load errors are shown instead of failing silently.

---

## [1.5.0] — 2026-06-09

### Added
- Icons and extra details in the account and category pickers.
- Debt types, with balance and type shown on each debt.
- Period summary detail, with an adjustment category for balance corrections.

### Changed
- Clearer amounts and account / category selection in the transaction, debt and wish forms.
- The Not Found page is now in English, and buttons were resized.

---

## [1.4.0] — 2026-05-31

Accounts, categories and period history get their own pages.

### Added
- **Accounts**, with transfers between them.
- **Categories** management.
- **Period history.**
- Overview shows what's left, the total balance, and a comparison with the previous period.

### Changed
- New dashboard layout, main layout and sheet menus, and a new primary colour.

---

## [1.3.0] — 2026-05-15

A new look, and debts connected to transactions.

### Added
- Receivables and debt payments create transactions, using a dedicated "Debt Payment" category.
- Swipe between tabs on the dashboard and transactions.
- An icon picker for categories.
- A font style option.

### Changed
- New design language and the Barlow font.
- Periods, accounts and categories moved into the dashboard.
- Recording a balance transaction when creating a debt is now optional.

---

## [1.2.0] — 2026-04-17

### Added
- A new dashboard layout.
- Skeleton loading screens.
- A logout confirmation.

### Changed
- Date picking uses a proper date picker.

### Fixed
- Sign-in errors are shown as toasts.
- The menu background in dark mode.

---

## [1.1.0] — 2026-04-14

### Added
- **Debts** and **transactions**.
- Installable PWA with a service worker.

---

## [1.0.0] — 2026-04-12

The first version of Mouny.

- Pay periods, with an active-period card
- Wish list
- A dashboard
- Settings
- Email sign-in

[Unreleased]: ../../compare/f0a11ff...HEAD
[1.14.2]: ../../commit/f0a11ff
[1.14.1]: ../../commit/e6c1859
[1.14.0]: ../../commit/cc9da46
[1.13.0]: ../../commit/98b00f3
[1.12.0]: ../../commit/414911b
[1.11.0]: ../../commit/3d8ea4f
[1.10.0]: ../../commit/a6c171c
[1.9.0]: ../../commit/9ce940c
[1.8.0]: ../../commit/4b38e12
[1.7.0]: ../../commit/4161f14
[1.6.0]: ../../commit/d9cc482
[1.5.0]: ../../commit/d391e14
[1.4.0]: ../../commit/9e45af5
[1.3.0]: ../../commit/1ce2f6f
[1.2.0]: ../../commit/d473871
[1.1.0]: ../../commit/d2376f4
[1.0.0]: ../../commit/3044ecc
