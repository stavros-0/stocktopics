# Stock Topics

## C3.ai Financial Statements

`data/c3ai_statements.json` has been compiled by downloading and then parsing C3.ai's primary income statement, balance sheet, and cash-flow rows for every public fiscal quarter from FY2021 Q3 (ended January 31, 2021) through FY2027 Q2 (ended October 31, 2026). The first 23 periods come from [C3.ai's SEC 10-Q and 10-K filings](https://www.sec.gov/edgar/browse/?CIK=1577526); the latest period comes from its [December 2, 2026 earnings-release exhibit](https://www.sec.gov/Archives/edgar/data/1577526/000157752626000186/ex991-fy27xq2earnings.htm). Each period links to its filing and the statement tables used. Monetary rows are in USD thousands; share and per-share rows have their own `unit` values. FY2021 Q3 share counts are reported as absolute shares, while later filings may report shares in thousands.



The CoreWeave bar in Earnings opens its dashboard, which uses `data/coreweave.json`. Q1–Q3 2025 and Q1–Q3 2026 come from `Coreweave (CRWV).ods` Sheet1. Q4 2025 and the Q4 2024 YoY benchmark come from [CoreWeave's Q4 2025 results](https://investors.coreweave.com/news/news-details/2026/CoreWeave-Reports-Strong-Fourth-Quarter-and-Fiscal-Year-2025-Results/). Revenue per share and earnings per share are calculated from revenue, net loss, and diluted shares. Revenue / Net Income plots net loss below zero. Cost Mix % shows cost of revenue, technology and infrastructure, and SG&A as percentages of operating expenses. Growth charts compare revenue and operating expenses with the preceding quarter (QoQ) and the same quarter a year earlier (YoY). The workbook's Q4 columns contain full year figures and are omitted from the quarterly charts.

Net income is attributable to Fiserv. Q3 2026 includes a $6.45 billion goodwill impairment.

Meta's Financials view also shows quarterly revenue breakdown and mix percentages by advertising, other Family of Apps revenue, and Reality Labs, and by customer-address geography. The source rows come from `META.ods` Financials. Q4 2021–2024 workbook columns are full-year figures; Q4 values are derived by subtracting Q1–Q3, except Q4 2023–2024 revenue source splits, which use [Meta's Q4 2024 results](https://www.sec.gov/Archives/edgar/data/1326801/000132680125000014/meta-12312024xexhibit991.htm). Q1–Q2 2026 geography comes from [Meta's Q1](https://www.sec.gov/Archives/edgar/data/1326801/000162828026028526/meta-20260331.htm) and [Q2](https://www.sec.gov/Archives/edgar/data/1326801/000162828026050705/meta-20260630.htm) filings because the workbook cells are blank. Q4 2023–2024 geography uses [nine-month](https://www.sec.gov/Archives/edgar/data/1326801/000132680124000081/meta-20240930.htm) and [full-year](https://www.sec.gov/Archives/edgar/data/1326801/000132680125000017/meta-20241231.htm) filing figures, resolving $1 million differences in the workbook quarter sums. Customer-address geography differs from ad-impression geography.

CoreWeave cash flow rows in `data/coreweave.json` carry a `cashFlowBasis` field. Q2 2025 and Q2 2026 are six-month year-to-date amounts, while Q1 and Q3 entries are standalone quarters and FY entries are annual. The Q1 2025 fair-value adjustment and operating cash flow and the Q3 2025 prepaid-expense adjustment and operating cash flow were corrected against the quarter-specific source links in the JSON. Q2 2025's fair-value adjustment was also reclassified from a spurious non-cash interest line to match the filing; its total did not change. These cash flow rows are not yet charted.

The CoreWeave cash flow and debt charts use `data/coreweave_cash_debt.json`, with a direct source link for each quarter. Cash flow values are standalone three-month figures, including Q2 values taken from the quarterly columns in earnings releases. The funding gap is operating cash flow less cash purchases of property and equipment; net debt proceeds are debt issuance proceeds less repayments. These do not reconcile one-for-one because other investing and financing cash flows, noncash equipment additions, and debt accounting also affect balances. Debt balances are quarter-end carrying amounts; cash excludes restricted cash, and lease liabilities are separate. The recourse/non-recourse split is shown only for Q4 2025, Q2 2026, and Q3 2026, where it is separately reported in the cited balance sheets. Interest expense is plotted as an expense and as a percentage of revenue, not as cash interest paid.

The CoreWeave wordmark SVG comes from CoreWeave's official website; its dark wordmark paths are shown in the site's light text color for contrast.
The Fiserv wordmark SVG comes from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Fiserv_Logo.svg) and keeps its orange brand color.

## Starbucks Cost Changes

Starbucks' product and distribution costs rose from 30.9% of revenue in fiscal 2024 to 31.4% in 2025 and 32.3% in 2026. The `SGA` field in `data/financials.json` combines store operating expenses, other operating expenses, depreciation and amortization, and general and administrative expenses; it rose from 55.0% of revenue in 2024 to 59.0% in 2025, then fell to 57.0% in 2026. Restructuring and impairments added 2.4% of revenue in 2025 and 1.8% in 2026, versus essentially zero in 2024. Starbucks attributed the 2025 cost pressure to store closures, labor investments, inflation, and sales that did not keep pace with costs. [FY2025 results](https://investor.starbucks.com/news/financial-releases/news-details/2025/Starbucks-Reports-Q4-and-Full-Fiscal-Year-2025-Results/default.aspx) · [FY2026 results](https://investor.starbucks.com/news/financial-releases/news-details/2026/Starbucks-Reports-Q4-and-Full-Fiscal-Year-2026-Results/default.aspx)

## Rothera Daily Data

`data/rothera_history.json` starts with the October 20, 2026 clearing file. `data/rothera_snapshot.json` is the latest day shown on the site. Volume is a contract count, not a dollar value; topics are inferred from product-code prefixes.

The GitHub Pages workflow in `.github/workflows/static.yml` checks for new [Rothera clearing files](https://publicfiles.rotheramarkets.com/) at 10:17 AM New York time each day, updates both JSON files, commits any changes, and deploys the site. It also runs from the Actions tab or on pushes to `main`. A missing daily file is retried on the next run.

To add a downloaded file manually:

```bash
python3 scripts/update_rothera_history.py --csv /path/to/mkt_eod_YYYYMMDD.csv
```

To backfill earlier dates, run `python3 scripts/update_rothera_history.py --start-date YYYY-MM-DD`. The dashboard currently shows the latest day; the history is available for future monthly, six-month, and YTD views.

## Robinhood Chain

The Robinhood Chain topic shows daily mainnet transactions, active addresses, total value secured, chain revenue, L1 costs, and estimated chain profit. It fetches the public [growthepie chain series](https://www.growthepie.com/chains/robinhood) in the browser, so no API key or scheduled data commit is needed. The economics section also shows 7-day, 30-day, and since-launch totals calculated over dates with all three USD series available. Charts offer 30-day, 90-day, and full-history views. Each daily summary card displays its own latest available UTC date because source metrics can update at different times. Active addresses are distinct addresses, not people; total value secured is not DeFi protocol TVL. Estimated chain profit subtracts L1 costs from chain revenue and does not represent Robinhood's retained share or company net income.

## Robinhood Stock Price in Transaction Charts

The stock price line in both transaction revenue charts uses the average of each month's high and low, then averages those monthly values within each quarter or year. The monthly metrics file supplies prices from December 2022 through May 2026. [Yahoo Finance historical prices](https://finance.yahoo.com/quote/HOOD/history/) supply the missing traded months in `data/robinhood_stock_prices.json`. HOOD began trading on July 29, 2021, so earlier financial quarters have no stock price.

## Revenue Per Funded Customer vs Robinhood ARPU

The dashboard's revenue per funded customer chart currently calculates quarterly revenue per ending funded customer:

```js
Revenue / TotalCustomers * 1000
```

Robinhood's reported ARPU is different. Robinhood defines ARPU as total revenue divided by the average number of funded customers at the end of the current period and the end of the immediately preceding period. For quarterly periods, Robinhood reports ARPU annualized.

That means Robinhood's reported quarterly ARPU is closer to:

```js
Revenue / averageFundedCustomers * 1000 * 4
```

So the dashboard's revenue per funded customer will usually be much lower than Robinhood's reported ARPU because it is not annualized and uses ending customers instead of average customers.

## Gold Subscriber Milestones

Use these milestones for the vertical line annotations on the Gold subscriber chart.

| Milestone | Date | Source |
| --- | --- | --- |
| 1k free margin | April 2019 | [CNBC](https://www.cnbc.com/2019/04/11/ahead-of-ipo-buzz-robinhood-introduces-new-premium-trading-features.html) |
| Morningstar research | April 10, 2019 | [Robinhood Newsroom](https://robinhood.com/us/en/newsroom/a-new-gold-experience/) |
| IRA Match | February 1, 2024 | [InvestmentNews](https://www.investmentnews.com/retirement-planning/robinhood-is-paying-3-percent-bonuses-for-ira-rollovers-is-it-enough/248810) |
| Credit Card Gold | March 27, 2024 | [Robinhood Newsroom](https://www.robinhood.com/us/en/newsroom/the-new-gold-standard-introducing-the-robinhood-gold-card) |
| AI Insights | March 27, 2025 | [neobanque.ch](https://neobanque.ch/blog/robinhood-strategies-banking-cortex-gold-event-2025/) |
| Robinhood Strategies | March 27, 2025 | [neobanque.ch](https://neobanque.ch/blog/robinhood-strategies-banking-cortex-gold-event-2025/) |
| Mortgage loans | November 3, 2025 | [Robinhood Newsroom](https://robinhood.com/us/en/newsroom/robinhood-sage-home-loans/) |
| Platinum credit card | March 4, 2026 | [Robinhood Newsroom](https://robinhood.com/us/en/newsroom/robinhood-unveils-the-future-of-family-finance-at-robinhood-presents-take-flight/) |
| High yield on cash switch | TBD | TBD |
| Options | TBD | TBD |
