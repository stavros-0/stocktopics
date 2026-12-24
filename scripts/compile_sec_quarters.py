"""Compile the latest fiscal quarters of a US company from SEC statement tables.

Example: python3 scripts/compile_sec_quarters.py --ticker NVDA --quarters 4
The output keeps the SEC line items and derives standalone Q4 income and
Q2–Q4 cash flows from cumulative statements. One extra filing is read when
needed for the oldest requested quarter's derivation, but is not output.
"""

import argparse
import json
import re
import subprocess
import time
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree
from zoneinfo import ZoneInfo


ROOT = Path(__file__).resolve().parents[1]
USER_AGENT = "StockTopics/1.0 research@stocktopics.local"


def fetch(url, path, refresh=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    if refresh or not path.exists():
        result = subprocess.run(
            ["curl", "-L", "-sS", "--fail", "--retry", "2", "--max-time", "30", "-A", USER_AGENT, "-o", str(path), url],
            capture_output=True, text=True,
        )
        if result.returncode:
            path.unlink(missing_ok=True)
            raise RuntimeError(f"Could not fetch {url}: {result.stderr.strip()}")
        time.sleep(0.15)
    return path.read_text(errors="replace")


class TableParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows = []
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "tr":
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = {"text": [], "class": attrs.get("class", ""), "concept": None}
        elif tag == "a" and self.cell is not None:
            match = re.search(r"defref_([^']+)", attrs.get("onclick", ""))
            if match:
                self.cell["concept"] = match.group(1)

    def handle_data(self, data):
        if self.cell is not None:
            self.cell["text"].append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.cell["text"] = " ".join(" ".join(self.cell["text"]).split())
            self.row.append(self.cell)
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def parse_value(text):
    text = text.strip().replace(",", "").replace("$", "").replace("%", "").strip()
    if text in ("—", "–", "-", "−"):
        return 0
    if not text:
        return None
    negative = text.startswith("(") and text.endswith(")")
    if negative:
        text = text[1:-1]
    if not re.fullmatch(r"\d+(?:\.\d+)?", text):
        return None
    value = float(text) if "." in text else int(text)
    return -value if negative else value


def statement_rows(html, column=0):
    parser = TableParser()
    parser.feed(html)
    header = re.sub(r"<[^>]+>", " ", html[:5000]).lower()
    money_unit = "USD millions" if re.search(r"\$\s+in\s+millions|in\s+millions", header) else "USD thousands"
    share_unit = "shares millions" if "shares in millions" in header else "shares thousands" if "shares in thousands" in header else "shares"
    rows = []
    seen = {}
    dimension = None
    for cells in parser.rows:
        if len(cells) < 2 or cells[0]["class"].strip() not in ("pl", "ple", "plu", "plx"):
            continue
        label = cells[0]["text"]
        concept = cells[0]["concept"]
        if concept and "Axis=" in concept:
            dimension = label
            continue
        numeric = [cell for cell in cells[1:] if cell["class"].startswith("num")]
        if len(numeric) <= column:
            continue
        value = parse_value(numeric[column]["text"])
        if value is None or not label:
            continue
        key = concept or re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_")
        seen[key] = seen.get(key, 0) + 1
        if seen[key] > 1:
            key += f"__{seen[key]}"
        if re.search(r"WeightedAverageNumberOf|SharesOutstanding|SharesIssued", concept or "", re.I) or re.search(r"\bin shares\b|weighted.average.*shares", label, re.I):
            unit = share_unit
        elif re.search(r"EarningsPerShare|IncomeLossPerShare", concept or "", re.I) or re.search(r"per share", label, re.I):
            unit = "USD per share"
        elif numeric[column]["text"].strip().endswith("%"):
            unit = "percent"
        else:
            unit = money_unit
        item = {"key": key, "label": label, "value": value, "unit": unit}
        if dimension:
            item["dimension"] = dimension
        rows.append(item)
    return rows


def subtract_rows(current, previous):
    prior = {row["key"]: row for row in previous}
    by_label = {}
    for row in previous:
        by_label.setdefault(re.sub(r"[^a-z0-9]+", " ", row["label"].lower()).strip(), []).append(row)
    output = []
    for row in current:
        match = prior.get(row["key"])
        if not match:
            matches = by_label.get(re.sub(r"[^a-z0-9]+", " ", row["label"].lower()).strip(), [])
            match = matches[0] if len(matches) == 1 else None
        if not match or match["unit"] != row["unit"] or row["unit"].startswith(("shares", "USD per share", "percent")):
            continue
        label = row["label"].lower()
        if "at beginning of period" in label or "at end of period" in label or label.startswith(("cash and cash equivalents", "restricted cash included", "total cash, cash equivalents")):
            continue
        output.append({**row, "value": row["value"] - match["value"]})
    return output


def report_names(summary_xml):
    summary = ElementTree.fromstring(summary_xml)
    names = {}
    for report in summary.findall(".//Report"):
        title = (report.findtext("ShortName") or "").upper()
        filename = report.findtext("HtmlFileName")
        if not filename or "PARENTHETICAL" in title:
            continue
        if "BALANCE SHEETS" in title and "balanceSheet" not in names:
            names["balanceSheet"] = filename
        elif any(name in title for name in ("STATEMENTS OF OPERATIONS", "STATEMENTS OF INCOME", "STATEMENTS OF EARNINGS")) and "incomeStatement" not in names and "COMPREHENSIVE" not in title:
            names["incomeStatement"] = filename
        elif "STATEMENTS OF CASH FLOWS" in title and "cashFlowReported" not in names:
            names["cashFlowReported"] = filename
    missing = {"balanceSheet", "incomeStatement", "cashFlowReported"} - names.keys()
    if missing:
        raise ValueError(f"Could not identify statement tables: {sorted(missing)}")
    return names


def fiscal_period(date, fiscal_end_month):
    year, month = map(int, date.split("-")[:2])
    offset = (month - fiscal_end_month) % 12
    if offset % 3:
        raise ValueError(f"Report date {date} does not align with fiscal year end month {fiscal_end_month}")
    quarter = 4 if offset == 0 else offset // 3
    return year + (month > fiscal_end_month), quarter


def find_value(rows, *keys):
    for key in keys:
        row = next((item for item in rows if item["key"] == key), None)
        if row:
            return row["value"]
    return None


def summarize(period):
    balance, income, cash = period["balanceSheet"], period["incomeStatement"], period["cashFlow"]
    return {
        "revenue": find_value(income, "us-gaap_Revenues", "us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax", "us-gaap_SalesRevenueNet"),
        "grossProfit": find_value(income, "us-gaap_GrossProfit"),
        "netIncome": find_value(income, "us-gaap_NetIncomeLoss"),
        "operatingCashFlow": find_value(cash, "us-gaap_NetCashProvidedByUsedInOperatingActivities"),
        "assets": find_value(balance, "us-gaap_Assets"),
        "cashAndEquivalents": find_value(balance, "us-gaap_CashAndCashEquivalentsAtCarryingValue"),
    }


def validate_totals(period):
    balance, income = period["balanceSheet"], period["incomeStatement"]
    assets = find_value(balance, "us-gaap_Assets")
    liabilities_equity = find_value(balance, "us-gaap_LiabilitiesAndStockholdersEquity")
    if assets is not None and liabilities_equity is not None and abs(assets - liabilities_equity) > 2:
        raise ValueError(f"Balance sheet does not reconcile for {period['period']}")
    revenue = find_value(income, "us-gaap_Revenues", "us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax", "us-gaap_SalesRevenueNet")
    cost = find_value(income, "us-gaap_CostOfRevenue")
    gross = find_value(income, "us-gaap_GrossProfit")
    if None not in (revenue, cost, gross) and abs(revenue - cost - gross) > 2:
        raise ValueError(f"Gross profit does not reconcile for {period['period']}")


def compile_quarters(ticker, cik, company, filings, fiscal_end_month, count, cache, refresh):
    candidates = [i for i, form in enumerate(filings["form"]) if form in ("10-Q", "10-K") and filings["reportDate"][i]]
    candidates.sort(key=lambda i: (filings["reportDate"][i], filings["filingDate"][i]), reverse=True)
    # Keep one earlier filing to derive the oldest requested quarter.
    selected = candidates[:count + 1]
    if len(selected) < count:
        raise RuntimeError(f"Only {len(selected)} quarterly/annual filings found; requested {count}")
    reports = []
    for i in selected:
        accession = filings["accessionNumber"][i]
        base = f"https://www.sec.gov/Archives/edgar/data/{cik}/{accession.replace('-', '')}/"
        names = report_names(fetch(base + "FilingSummary.xml", cache / (accession + "-summary.xml"), refresh))
        period_end = filings["reportDate"][i]
        fiscal_year, fiscal_quarter = fiscal_period(period_end, fiscal_end_month)
        period = {
            "period": f"FY{fiscal_year} Q{fiscal_quarter}", "fiscalYear": fiscal_year,
            "fiscalQuarter": fiscal_quarter, "periodEnd": period_end,
            "filingDate": filings["filingDate"][i], "form": filings["form"][i],
            "source": base + filings["primaryDocument"][i], "statementSources": {},
        }
        for kind, filename in names.items():
            html = fetch(base + filename, cache / (accession + "-" + filename), refresh)
            period[kind] = statement_rows(html)
            period["statementSources"][kind] = base + filename
            if not period[kind]:
                raise RuntimeError(f"No {kind} rows in {accession}")
            if kind == "incomeStatement" and fiscal_quarter in (2, 3):
                period["incomeStatementYtd"] = statement_rows(html, 2)
        reports.append(period)
        print(period["period"], period_end, accession, flush=True)
    reports.sort(key=lambda item: item["periodEnd"])
    by_fiscal_period = {(item["fiscalYear"], item["fiscalQuarter"]): item for item in reports}
    for period in reports:
        quarter = period["fiscalQuarter"]
        period["derivationSources"] = {}
        if quarter == 1:
            period["cashFlow"] = period["cashFlowReported"]
            period["cashFlowBasis"] = "standalone quarter, as reported"
        else:
            previous = by_fiscal_period.get((period["fiscalYear"], quarter - 1))
            period["cashFlow"] = subtract_rows(period["cashFlowReported"], previous["cashFlowReported"]) if previous else []
            period["cashFlowBasis"] = "standalone quarter, derived from year-to-date statements" if previous else "year-to-date only; previous fiscal filing unavailable"
            if previous:
                period["derivationSources"]["cashFlow"] = [period["statementSources"]["cashFlowReported"], previous["statementSources"]["cashFlowReported"]]
        if quarter == 4:
            previous = by_fiscal_period.get((period["fiscalYear"], 3))
            period["incomeStatementAnnual"] = period["incomeStatement"]
            period["incomeStatement"] = subtract_rows(period["incomeStatementAnnual"], previous["incomeStatementYtd"]) if previous and previous.get("incomeStatementYtd") else []
            period["incomeStatementBasis"] = "standalone Q4, derived from annual less nine-month statement" if period["incomeStatement"] else "annual only; prior nine-month filing unavailable"
            if period["incomeStatement"]:
                period["derivationSources"]["incomeStatement"] = [period["statementSources"]["incomeStatement"], previous["statementSources"]["incomeStatement"]]
        else:
            period["incomeStatementBasis"] = "standalone quarter, as reported"
        period["summary"] = summarize(period)
        validate_totals(period)
    output = {
        "company": company, "ticker": ticker, "cik": cik,
        "fiscalYearEndMonth": fiscal_end_month,
        "asOf": datetime.now(ZoneInfo("America/New_York")).date().isoformat(),
        "units": "Each row has its own unit; monetary statement values follow the filing's displayed scale",
        "notes": [
            f"Only the latest {count} fiscal quarters are included. The script reads one additional older filing when needed to derive standalone values.",
            "Quarterly cash-flow statements are fiscal year-to-date; standalone Q2–Q4 values are differences from the preceding cumulative statement.",
            "Standalone Q4 income statement values are annual less nine-month values. Per-share and share-count rows are omitted from derived quarters because they are not additive.",
            "Summary values are selected SEC XBRL concepts; null means no matching row was found. Detailed statement rows and source links are retained below.",
        ],
        "periods": reports[-count:],
    }
    for period in output["periods"]:
        if not period["incomeStatement"] or not period["balanceSheet"] or not period["cashFlow"]:
            raise RuntimeError(f"Incomplete standalone statements for {period['period']}")
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    company_arg = parser.add_mutually_exclusive_group(required=True)
    company_arg.add_argument("--ticker", help="SEC ticker symbol, e.g. NVDA")
    company_arg.add_argument("--cik", help="SEC CIK number")
    parser.add_argument("--quarters", type=int, default=4, help="Number of recent quarters to output (default: 4)")
    parser.add_argument("--output", type=Path, help="Output JSON path (default: data/<ticker>_statements.json)")
    parser.add_argument("--refresh", action="store_true", help="Download fresh filing tables")
    args = parser.parse_args()
    if args.quarters < 1:
        parser.error("--quarters must be at least 1")
    cache_root = Path("/tmp/sec_quarters")
    ticker = args.ticker.upper() if args.ticker else None
    cik = str(int(args.cik)) if args.cik else None
    if ticker:
        tickers = json.loads(fetch("https://www.sec.gov/files/company_tickers.json", cache_root / "company_tickers.json", args.refresh))
        match = next((item for item in tickers.values() if item["ticker"].upper() == ticker), None)
        if not match:
            parser.error(f"Ticker {ticker} not found in SEC ticker list")
        cik = str(match["cik_str"])
    cache = cache_root / cik
    submissions = json.loads(fetch(f"https://data.sec.gov/submissions/CIK{int(cik):010d}.json", cache / "submissions.json", args.refresh))
    ticker = ticker or submissions.get("tickers", [cik])[0]
    fiscal_end_month = int(submissions["fiscalYearEnd"][:2])
    output = compile_quarters(ticker, cik, submissions["name"], submissions["filings"]["recent"], fiscal_end_month, args.quarters, cache, args.refresh)
    path = args.output or ROOT / "data" / f"{ticker.lower()}_statements.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(output, indent=2, ensure_ascii=False) + "\n")
    print("Wrote", path, len(output["periods"]), "quarters")


if __name__ == "__main__":
    main()
