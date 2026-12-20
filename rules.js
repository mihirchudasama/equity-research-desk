/* Equity Research Desk: rules (the "brain").
 *
 * METRICS   how printed line items map to standard metrics (statement- and section-aware).
 * REQUIRED  figures that must exist for every year before results are trusted.
 * POLICY    how review items are decided automatically, with the reason recorded.
 * QUALITY   thresholds for the earnings-quality and red-flag scorecard.
 * VALUATION default (placeholder) assumptions for the valuation lab.
 *
 * Change a threshold or a "why" text here (or in the app's Decisions tab) and every
 * analysis uses it. Nothing here is market data.
 */
(function (root) {
  "use strict";

  const METRICS = {
  "revenue_from_operations": {
    "synonyms": [
      "Revenue from operations",
      "Revenue from operations net",
      "Net sales"
    ],
    "statement": "income_statement"
  },
  "other_income": {
    "synonyms": [
      "Other income"
    ],
    "statement": "income_statement"
  },
  "total_income": {
    "synonyms": [
      "Total income",
      "Total revenue"
    ],
    "statement": "income_statement"
  },
  "freight_handling_servicing": {
    "synonyms": [
      "Freight, Handling and Servicing Costs",
      "Freight handling and servicing costs"
    ],
    "statement": "income_statement"
  },
  "employee_benefits_expense": {
    "synonyms": [
      "Employee benefits expense",
      "Employee Benefits Expenses",
      "Employee benefit expenses"
    ],
    "statement": "income_statement"
  },
  "finance_costs": {
    "synonyms": [
      "Finance costs",
      "Finance cost"
    ],
    "statement": "income_statement"
  },
  "depreciation_amortisation": {
    "synonyms": [
      "Depreciation and amortisation expense",
      "Depreciation and amortization expense",
      "Depreciation and amortisation expenses"
    ],
    "statement": "income_statement"
  },
  "other_expenses": {
    "synonyms": [
      "Other expenses"
    ],
    "statement": "income_statement"
  },
  "total_expenses": {
    "synonyms": [
      "Total expenses"
    ],
    "statement": "income_statement"
  },
  "profit_before_exceptional_and_tax": {
    "synonyms": [
      "Profit before exceptional items and tax",
      "Profit before exceptional item and tax"
    ],
    "statement": "income_statement"
  },
  "exceptional_items": {
    "synonyms": [
      "Exceptional items",
      "Exceptional item"
    ],
    "statement": "income_statement"
  },
  "profit_before_tax": {
    "synonyms": [
      "Profit before tax",
      "Profit before income tax"
    ],
    "statement": "income_statement"
  },
  "current_tax": {
    "synonyms": [
      "Current tax"
    ],
    "statement": "income_statement"
  },
  "tax_expense": {
    "synonyms": [
      "Total tax expense",
      "Total income tax expense"
    ],
    "statement": "income_statement"
  },
  "profit_after_tax": {
    "synonyms": [
      "Profit for the year",
      "Profit after tax",
      "Net profit for the year"
    ],
    "statement": "income_statement"
  },
  "total_comprehensive_income": {
    "patterns": [
      "^total comprehensive income for the year"
    ],
    "statement": "income_statement"
  },
  "eps_basic_diluted": {
    "patterns": [
      "^basic and diluted",
      "^basic$"
    ],
    "statement": "income_statement"
  },
  "ppe": {
    "synonyms": [
      "Property, plant and equipment"
    ],
    "statement": "balance_sheet"
  },
  "cwip": {
    "synonyms": [
      "Capital work-in-progress",
      "Capital work in progress"
    ],
    "statement": "balance_sheet"
  },
  "right_of_use_assets": {
    "synonyms": [
      "Right of use assets",
      "Right-of-use assets"
    ],
    "statement": "balance_sheet"
  },
  "inventories": {
    "synonyms": [
      "Inventories"
    ],
    "statement": "balance_sheet"
  },
  "current_investments": {
    "sections": [
      "current_assets"
    ],
    "synonyms": [
      "Investments"
    ],
    "statement": "balance_sheet"
  },
  "trade_receivables": {
    "synonyms": [
      "Trade receivables"
    ],
    "statement": "balance_sheet"
  },
  "cash_and_equivalents": {
    "synonyms": [
      "Cash and cash equivalents"
    ],
    "statement": "balance_sheet"
  },
  "other_bank_balances": {
    "patterns": [
      "^bank balances other than"
    ],
    "statement": "balance_sheet"
  },
  "total_assets": {
    "sections": [
      "current_assets",
      "assets"
    ],
    "synonyms": [
      "Total",
      "Total assets"
    ],
    "statement": "balance_sheet"
  },
  "equity_share_capital": {
    "synonyms": [
      "Equity share capital"
    ],
    "statement": "balance_sheet"
  },
  "other_equity": {
    "synonyms": [
      "Other equity"
    ],
    "statement": "balance_sheet"
  },
  "non_controlling_interest": {
    "patterns": [
      "non controlling interest"
    ],
    "statement": "balance_sheet"
  },
  "borrowings_non_current": {
    "sections": [
      "non_current_liabilities"
    ],
    "synonyms": [
      "Borrowings"
    ],
    "statement": "balance_sheet"
  },
  "borrowings_current": {
    "sections": [
      "current_liabilities"
    ],
    "synonyms": [
      "Borrowings"
    ],
    "statement": "balance_sheet"
  },
  "lease_liabilities_non_current": {
    "sections": [
      "non_current_liabilities"
    ],
    "synonyms": [
      "Lease liabilities",
      "Lease liability"
    ],
    "statement": "balance_sheet"
  },
  "lease_liabilities_current": {
    "sections": [
      "current_liabilities"
    ],
    "synonyms": [
      "Lease liabilities",
      "Lease liability"
    ],
    "statement": "balance_sheet"
  },
  "total_equity_and_liabilities": {
    "sections": [
      "current_liabilities",
      "equity_and_liabilities"
    ],
    "synonyms": [
      "Total",
      "Total equity and liabilities"
    ],
    "statement": "balance_sheet"
  },
  "cash_from_operations": {
    "patterns": [
      "^net cash .*operating activities$"
    ],
    "statement": "cash_flow"
  },
  "cash_from_investing": {
    "patterns": [
      "^net cash .*investing activities$"
    ],
    "statement": "cash_flow"
  },
  "cash_from_financing": {
    "patterns": [
      "^net cash .*financing activities$"
    ],
    "statement": "cash_flow"
  },
  "capex": {
    "patterns": [
      "^payments? for (?:purchase of )?property plant and equipment",
      "^purchase of property plant and equipment",
      "^capital expenditure"
    ],
    "statement": "cash_flow"
  },
  "lease_principal_paid": {
    "patterns": [
      "^payment of principal portion of lease liabilities"
    ],
    "statement": "cash_flow"
  },
  "lease_interest_paid": {
    "patterns": [
      "^payment of interest on lease liabilities"
    ],
    "statement": "cash_flow"
  },
  "dividends_paid": {
    "patterns": [
      "^dividend paid$",
      "^dividends paid$",
      "^dividend$"
    ],
    "statement": "cash_flow"
  },
  "cash_net_change": {
    "patterns": [
      "^net .*(?:increase|decrease).* in cash and cash equivalents"
    ],
    "statement": "cash_flow"
  },
  "cash_opening": {
    "patterns": [
      "^cash and cash equivalents at the beginning of the year"
    ],
    "statement": "cash_flow"
  },
  "cash_closing": {
    "patterns": [
      "^cash and cash equivalents at the end of the year"
    ],
    "statement": "cash_flow"
  },
  "trade_payables_msme": {
    "statement": "balance_sheet",
    "sections": [
      "current_liabilities"
    ],
    "patterns": [
      "^total outstanding dues (?:of|to) micro and small"
    ]
  },
  "trade_payables_others": {
    "statement": "balance_sheet",
    "sections": [
      "current_liabilities"
    ],
    "patterns": [
      "^total outstanding dues (?:of|to) creditors other than"
    ]
  },
  "deferred_tax_assets": {
    "statement": "balance_sheet",
    "patterns": [
      "^deferred tax assets"
    ]
  },
  "other_intangible_assets": {
    "statement": "balance_sheet",
    "synonyms": [
      "Other intangible assets"
    ]
  },
  "cf_profit_before_tax": {
    "statement": "cash_flow",
    "synonyms": [
      "Profit before tax"
    ]
  },
  "cf_depreciation_amortisation": {
    "statement": "cash_flow",
    "patterns": [
      "^depreciation and amortisation"
    ]
  },
  "cf_finance_costs": {
    "statement": "cash_flow",
    "synonyms": [
      "Finance costs"
    ]
  },
  "cash_generated_from_operations": {
    "statement": "cash_flow",
    "synonyms": [
      "Cash generated from operations"
    ]
  },
  "taxes_paid": {
    "statement": "cash_flow",
    "patterns": [
      "^taxes paid",
      "^income taxes? paid"
    ]
  },
  "interest_paid": {
    "statement": "cash_flow",
    "patterns": [
      "^interest paid$",
      "^interest$"
    ]
  },
  "proceeds_from_ppe_sale": {
    "statement": "cash_flow",
    "patterns": [
      "^proceeds from sale of property plant and equipment"
    ]
  }
};

  const REQUIRED = {
  "income_statement": [
    "revenue_from_operations",
    "total_income",
    "total_expenses",
    "profit_before_tax",
    "tax_expense",
    "profit_after_tax",
    "finance_costs",
    "depreciation_amortisation",
    "other_income"
  ],
  "balance_sheet": [
    "total_assets",
    "total_equity_and_liabilities",
    "equity_share_capital",
    "other_equity",
    "cash_and_equivalents",
    "trade_receivables"
  ],
  "cash_flow": [
    "cash_from_operations",
    "cash_from_investing",
    "cash_from_financing",
    "capex",
    "cash_opening",
    "cash_closing",
    "cash_net_change"
  ]
};

  const POLICY = {
  version: "v2-default-2026-12",
  source: "Default rules based on common sell-side practice. Replace with house research.",
  auto_mode: true,

  primary_basis: {
    prefer: "consolidated",
    why: "Consolidated statements include subsidiaries, which is how the group earns and is valued. Standalone is used only when consolidated statements are not available."
  },
  ebitda_definition: {
    accept_default: true,
    why: "EBITDA = operating profit before exceptional items, after Ind AS 116 (lease costs in depreciation and finance costs). Peers and multiples must use the same definition."
  },
  exceptional_items: {
    recurring_if_years_in_window: 3,
    window_years: 5,
    immaterial_pct_of_revenue: 0.5,
    why: "Separately disclosed exceptional items are normally excluded from core earnings. Companies that report them most years are treated as having recurring costs."
  },
  comparative_only_year: {
    accept: true,
    why: "Figures from the next year's audited comparative column are acceptable when the year's own report is not supplied. They may include reclassifications."
  },
  restatement: {
    tolerance_pct: 2.0,
    why: "Small differences are usually reclassifications or rounding. Larger restatements change history and need a person to decide which figure to use."
  },
  validation_failure: {
    materiality_pct: 0.5,
    why: "Gaps below this size come from rounding in published statements. Larger gaps mean a figure was misread or misclassified and need a person to check the PDF page."
  },
  missing_required_metric: {
    escalate: true,
    why: "Required figures are never invented. A person must locate the figure or accept the gap."
  }
};

  const QUALITY = {
  // Each check: pass / watch / flag thresholds and the reason shown to users.
  cash_conversion:   { pass: 0.70, flag: 0.50, why: "Operating cash flow should cover most of EBITDA. Persistent low conversion can mean aggressive revenue recognition or working-capital build-up." },
  profit_backed:     { pass: 1.00, flag: 0.80, why: "Over several years, operating cash flow after lease payments should at least match reported profit (Ind AS 116 moves lease payments out of operating cash flow, so they are deducted back)." },
  accruals:          { pass: 0.05, flag: 0.10, why: "High accruals (profit not yet received in cash, relative to assets) are linked to lower earnings quality (Sloan accrual anomaly)." },
  receivable_days:   { pass: 5, flag: 15, why: "A rise in receivable days means customers are paying more slowly, or sales are being booked earlier." },
  receivables_vs_sales: { pass: 5, flag: 10, why: "Receivables growing much faster than revenue is a classic early warning sign." },
  leverage:          { pass: 2.0, flag: 3.5, why: "Net debt including leases above about 3.5x EBITDA leaves little room if profits fall." },
  interest_cover:    { pass: 5.0, flag: 2.5, why: "EBIT should cover finance costs several times over." },
  other_income:      { pass: 0.15, flag: 0.30, why: "A large share of profit from other income (treasury, interest, one-offs) is lower quality than operating profit." },
  tax_rate:          { low: 0.20, high: 0.30, flag_low: 0.15, flag_high: 0.35, why: "India's main corporate rate is about 25%. Rates far from it need an explanation (incentives, losses, one-offs)." },
  margin_trend:      { pass: 2.0, flag: 5.0, why: "A large fall in EBITDA margin over three years signals pricing or cost pressure." },
  dividend_payout:   { flag: 1.00, why: "Paying out more than profit is not sustainable without drawing down cash or borrowing." },
  exceptional_frequency: { watch: 2, why: "Exceptional items that keep appearing are often part of normal business costs." }
};

  // Market reference inputs. Status says what each value is: never live data.
  // Reference values are approximate levels for 2025-26 that the user should replace with
  // today's figure before relying on the valuation.
  const MARKET = {
    as_of: "mid-2026",
    note: "Reference values as of mid-2026. Check today's figures before relying on the result.",
    rf:            { value: 0.065, label: "Risk-free rate (India 10-year G-sec)", status: "Reference", source: "RBI / FBIL daily yields", url: "https://www.rbi.org.in/" },
    erp:           { value: 0.055, label: "Equity risk premium over the G-sec (India)", status: "Reference", source: "Damodaran total India ERP minus India's sovereign default spread", url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/ctryprem.html" },
    beta:          { value: 1.00,  label: "Equity beta (levered)", status: "Neutral default", source: "Replace with a peer bottom-up beta", url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/Betas.html" },
    credit_spread: { value: 0.015, label: "Credit spread over risk-free", status: "Reference", source: "AA-rated corporate spread, CRISIL/ICRA", url: "https://www.crisil.com/" },
    tax:           { value: 0.2517, label: "Marginal tax rate", status: "Statutory", source: "Income Tax Act s.115BAA: 22% + 10% surcharge + 4% cess", url: "https://incometaxindia.gov.in/" },
    debt_weight:   { value: 0.10, label: "Debt weight D/(D+E)", status: "Default", source: "Uses market weights once a share price is entered", url: "" },
    nominal_gdp:   { value: 0.10, label: "Long-run nominal GDP growth (ceiling for terminal growth)", status: "Reference", source: "IMF World Economic Outlook / MOSPI", url: "https://www.imf.org/en/Publications/WEO" },
    why: "Cost of equity = G-sec yield + beta x equity risk premium (CAPM). The G-sec yield already carries India's sovereign default risk, so the premium used here excludes that spread: country risk is counted once. WACC uses market-value weights once a share price is entered."
  };

  // DCF design (Koller/McKinsey value-driver approach; CFA FCFF):
  // years 1-5 at near-term growth, years 6-10 fade to terminal growth; margin moves to target by year 5;
  // terminal value = NOPAT(n+1) x (1 - g/RONIC) / (WACC - g); mid-year discounting.
  // Scenario rules derive defaults from the company's own history.
  const VALUATION = {
    horizon_years: 10,
    fade_from_year: 5,
    margin_years: 5,
    mid_year: true,
    // growth_shift: added to the base near-term growth (average of 3-year and full-period revenue CAGR)
    // margin: which historical cash EBITDA margin the case moves to by year 5 (low = 5-year min, mid = 5-year average, high = 5-year max)
    // ronic_spread: return on new capital above the case's WACC in the terminal period (0 = growth adds no value)
    scenarios: {
      worst: { label: "Worst", prob: 0.25, growth_shift: -0.04, margin: "low",  margin_shift: -0.01, capex_shift: 0.005, nwc_shift: 0.01, ronic_spread: 0.00, wacc_shift: 0.01, terminal_growth: 0.04 },
      base:  { label: "Base",  prob: 0.50, growth_shift: 0,     margin: "mid",  margin_shift: 0,     capex_shift: 0,     nwc_shift: 0,    ronic_spread: 0.03, wacc_shift: 0,    terminal_growth: 0.05 },
      best:  { label: "Best",  prob: 0.25, growth_shift: 0.04,  margin: "high", margin_shift: 0,     capex_shift: 0,     nwc_shift: 0,    ronic_spread: 0.06, wacc_shift: -0.005, terminal_growth: 0.055 }
    },
    why: "Worst: slower growth, compressed margins, more reinvestment and a higher discount rate; new investment earns only its cost of capital. Best: faster growth, margins back to their recent peak and returns well above the cost of capital."
  };

  const RULES = { METRICS, REQUIRED, POLICY, QUALITY, MARKET, VALUATION };
  root.ER_RULES = RULES;
  if (typeof module !== "undefined" && module.exports) module.exports = RULES;
})(typeof window !== "undefined" ? window : globalThis);
