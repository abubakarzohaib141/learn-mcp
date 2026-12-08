---
name: monthly-sales-review
description: Prepare a monthly sales review with revenue, order evidence, and next actions.
---

# Monthly sales review

1. Confirm the month and the connected company. If the month is unclear, ask before querying.
2. Call `get_sales_summary` for the requested month. Use its revenue chart for a trend or comparison when the host renders widgets. Keep the amount and reporting period in the written summary as well.
3. Call `list_orders` with the dates for that month when order examples or reconciliation are useful. Keep samples clearly labeled. A page of orders cannot establish the full monthly total.
4. If the company-playbook skill is available and approved, use its targets as reference data. Report a variance only when the target and actual revenue cover the same period and currency.
5. Summarize the period, measured revenue, relevant order evidence, and up to three recommendations. Distinguish facts from recommendations. If the tools return no data, say so. Do not make changes while preparing a review.

