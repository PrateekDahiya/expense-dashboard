Below is a detailed prompt you can give directly to your coding agent (Claude Code, OpenCode, Cursor, etc.). I've structured it so the agent builds a **complete, working personal finance dashboard**, not just a UI prototype.

The app should work locally in a browser using HTML, CSS and JavaScript, without requiring a backend.

# Project: Personal Finance & Bank Statement Analyzer

## 1. Objective

Build a complete, interactive personal finance web application using **HTML, CSS, and Vanilla JavaScript**.

The application should allow users to upload their monthly bank statements, extract transactions, categorize income and expenses, and generate a comprehensive financial dashboard.

The primary goal is to make monthly expense tracking effortless while maintaining complete accuracy with the original bank statement.

This should be a functional application, not just a static dashboard or UI mockup.

## 2. Technology Requirements

- HTML5
- CSS3
- Vanilla JavaScript (ES6+)
- Use appropriate JavaScript libraries where necessary for PDF, Excel, or CSV parsing.
- Chart.js for visualizations.
- LocalStorage or IndexedDB for persistent data.
- No mandatory backend or external database.
- The application should run locally in a browser.

Keep the code modular, readable, and maintainable.

## 3. Bank Statement Upload & Processing

Allow users to upload monthly bank statements in the following formats:

- PDF
- CSV
- XLS/XLSX

The application should:

1. Read and extract transactions from the uploaded statement.
2. Identify transaction date.
3. Extract transaction description/narration.
4. Identify debit and credit amounts.
5. Extract running balance, if available.
6. Identify transaction reference/UTR number, if available.
7. Maintain the original transaction description without modification.
8. Identify the statement period automatically wherever possible.
9. Detect duplicate transactions.
10. Handle different bank statement layouts.

Normalize extracted transactions into a consistent internal format without changing their original values.

Provide a preview of extracted transactions before proceeding.

If a statement cannot be parsed reliably, clearly communicate the issue instead of generating potentially incorrect results.

## 4. Transaction Categorization

Automatically categorize transactions using transaction descriptions, merchant names, and available contextual information.

Create the following default categories:

### Expenses

- Groceries
- Family
- Food & Dining
- Rent
- Tiffin
- Travel
- Uber / Rapido
- Shopping
- Entertainment
- Bills & Utilities
- Mobile Recharge
- Healthcare
- Personal Care
- Education
- Subscriptions
- ATM Withdrawals
- Personal Transfers
- Other Expenses
- Uncategorized

### Income & Credits

- Salary
- Freelance / Other Income
- Bank Interest
- Refunds
- Reimbursements
- Personal Transfers Received
- Other Credits

### Important categorization rules

- Uber and Rapido transactions should be categorized separately from general travel wherever identifiable.
- Grocery purchases should not be mixed with restaurant or food delivery expenses.
- Rent and Tiffin must always have dedicated categories.
- Personal transfers must be distinguished from actual merchant payments.
- Refunds must not be treated as income.
- Do not assume every UPI transaction is a personal transfer.
- Do not guess the purpose of an unidentified transaction.
- Allow users to manually change any transaction category.
- Allow users to create custom categories.
- Allow users to save categorization rules for future months.

**Important:** Merchant names and transaction descriptions can change. Do not hardcode individual people's names or assume that the same person will always be associated with the same category.

## 5. Personal Transfer Identification

This is an important part of the application.

Identify transactions that appear to be personal transfers rather than merchant payments.

Examples include:

- UPI transfers to individuals.
- NEFT/IMPS transfers to personal accounts.
- Money sent to family members.
- Money received from friends or family.

Create a separate section called **Unidentified Personal Transfers**.

For every unidentified transfer, display:

- Date
- Original transaction description
- Amount
- Debit/Credit
- Suggested category
- User confirmation status

Ask the user to categorize unclear personal transfers.

Do not automatically assign unclear transfers to Family, Personal, or any other category.

Once the user categorizes a transaction, allow the application to remember the rule for future statements.

## 6. Dashboard & Financial Overview

Create a professional monthly dashboard with the following information.

### Monthly financial summary

Display:

- Opening Balance
- Total Credits
- Total Debits
- Total Income
- Total Refunds
- Total Expenses
- Closing Balance
- Net Cash Flow

Clearly distinguish between total credits and actual income, and between total debits and actual expenses.

### Visualizations

Use interactive charts:

1. Income vs Expenses – Bar chart.
2. Expense Distribution – Donut/Pie chart.
3. Monthly Cash Flow – Line chart.
4. Category-wise Expenses – Horizontal bar chart.
5. Debit vs Credit Distribution.

Allow users to click on chart segments to view the corresponding transactions.

## 7. Dedicated Rent Expense Section

Create a separate section for Rent.

Display:

- Total rent paid during the month.
- Number of rent transactions.
- Transaction dates.
- Payment descriptions.
- Individual payment amounts.

Keep Rent excluded from the Other Expenses breakdown to prevent double-counting.

## 8. Dedicated Tiffin Expense Section

Create a separate section for Tiffin.

Display:

- Total Tiffin expenses.
- Number of transactions.
- Transaction dates.
- Individual payment amounts.

Keep Tiffin excluded from the Other Expenses breakdown to prevent double-counting.

## 9. Other Expenses Breakdown

Display all expenses excluding Rent and Tiffin.

Provide a category-wise breakdown:

- Groceries
- Family
- Food & Dining
- Travel
- Uber / Rapido
- Shopping
- Entertainment
- Bills & Utilities
- Healthcare
- Other categories

For each category, display:

- Total expenditure.
- Number of transactions.
- Percentage of total other expenses.

Allow users to expand categories and inspect individual transactions.

## 10. Income & Refund Summary

Create a dedicated section for credits.

Separate:

- Salary
- Other Income
- Bank Interest
- Refunds
- Reimbursements
- Personal Transfers Received
- Other Credits

Refunds should reduce net spending where applicable, but must remain separately identifiable.

Do not count transfers between the user's own accounts as new income.

## 11. Balance Reconciliation

Accuracy is critical.

Verify the statement using:

Opening Balance + Total Credits - Total Debits = Closing Balance

Compare the calculated closing balance with the actual closing balance in the uploaded statement.

If there is a mismatch:

- Display the difference.
- Highlight the reconciliation status.
- Identify missing or potentially duplicated transactions where possible.
- Never silently adjust any transaction to force reconciliation.

If opening or closing balance is unavailable, clearly state that full reconciliation cannot be performed.

## 12. Complete Transaction History

At the bottom of the dashboard, provide a complete transaction history.

Display:

\| Date | Description | Debit | Credit | Category | Balance |

Requirements:

- Include every extracted transaction.
- Preserve original descriptions.
- Sort by transaction date.
- Support searching by merchant or description.
- Support filtering by date, category, debit, and credit.
- Support sorting by amount.
- Allow manual category editing.
- Clearly highlight uncategorized transactions.
- Show original transaction amounts.

## 13. Monthly Comparison & History

Allow users to upload statements for multiple months.

Provide:

- Monthly expense comparison.
- Monthly income comparison.
- Category-wise spending trends.
- Rent comparison.
- Tiffin comparison.
- Month-over-month expense changes.
- Monthly savings / net cash flow.

Allow users to switch between previously imported months without re-uploading statements.

Do not combine transactions from different months when calculating an individual month's financial summary.

## 14. Export & Report Generation

Generate a downloadable PDF report after transaction categorization is completed and confirmed.

The report must contain:

1. Monthly financial overview.
2. Dedicated Rent Expense section.
3. Dedicated Tiffin Expense section.
4. Other Expenses breakdown, excluding Rent and Tiffin.
5. Personal transfer categorization.
6. Income and refund summary.
7. Balance reconciliation.
8. Complete transaction history.

### PDF design requirements

- Professional and clean formatting.
- INR currency formatting (₹).
- Clear headings and tables.
- Landscape pages for wide transaction tables.
- Consistent formatting.
- Include statement period and report month.
- Make Rent and Tiffin sections easy to identify and compare against other expenses.
- Include reconciliation status.
- Include all relevant transactions.
- Avoid table content overflowing page boundaries.

Also support exporting transaction data to CSV and Excel.

## 15. Accuracy & Data Integrity Requirements

These requirements are mandatory.

- Use actual statement values, not estimates.
- Never invent transaction details.
- Never silently modify transaction amounts.
- Preserve the original transaction narration.
- Distinguish refunds from income.
- Distinguish personal transfers from merchant payments.
- Verify all totals against the original statement.
- Ensure categorized expenses reconcile with total debits.
- Clearly identify any remaining uncategorized transactions.
- Do not double-count Rent or Tiffin in the overall expense total.
- Do not count internal account transfers as income or expenses.
- Maintain the original transaction record even after manual categorization.
- Show any extraction or reconciliation errors transparently.

## 16. UI/UX Design Requirements

Create a modern personal finance dashboard.

Design inspiration: Professional fintech applications with a clean, minimal interface.

### Layout

**Sidebar:**

- Dashboard
- Upload Statement
- Transactions
- Categories
- Monthly Reports
- Settings

**Main Dashboard:**

- Monthly overview cards.
- Income vs Expense visualization.
- Category-wise spending chart.
- Dedicated Rent and Tiffin cards.
- Other Expenses breakdown.
- Personal Transfers requiring attention.
- Recent Transactions.

### Design principles

- Responsive layout for desktop and mobile.
- Clean typography.
- Proper spacing and alignment.
- Consistent color palette.
- Use green for credits/income and red for debits/expenses.
- Use intuitive icons.
- Smooth transitions and interactions.
- Avoid unnecessary animations.
- Support light and dark themes if practical.

## 17. Application Workflow

The application must follow this workflow:

### Step 1: Upload

User uploads a bank statement for a particular month.

### Step 2: Extraction

Extract and normalize all transactions.

### Step 3: Preview

Display extracted transactions and allow the user to verify that the data has been read correctly.

### Step 4: Automatic Categorization

Automatically categorize transactions based on descriptions and saved rules.

### Step 5: Clarification

Identify unclear personal transfers and other ambiguous transactions.

Display a separate list and ask the user to categorize them.

Do not force the user to categorize transactions that are already confidently identified.

### Step 6: Dashboard

Generate the financial dashboard using the extracted and categorized transactions.

Clearly display any pending categorizations.

### Step 7: Reconciliation

Verify the totals against the original statement.

### Step 8: Final Report

Only after the user has completed the required clarifications, allow generation of the final downloadable PDF.

## 18. Development Approach

Build this application incrementally.

Before implementation:

1. Design the application architecture.
2. Define the transaction data model.
3. Decide how different bank statement formats will be parsed.
4. Define categorization logic.
5. Define financial calculation and reconciliation logic.
6. Plan the UI components.

Then implement the application in manageable phases.

Do not stop after creating the UI.

Every button, filter, chart interaction, upload control, category editor, and export option must actually work.

Write clean, modular code and separate:

- Statement parsing logic.
- Transaction normalization.
- Categorization engine.
- Financial calculations.
- Reconciliation logic.
- Dashboard rendering.
- PDF generation.
- Data persistence.

Add sample/demo data only as an optional feature, and clearly label it as sample data.

## 19. Testing Requirements

Test the application with different statement formats and transaction scenarios.

Include tests for:

- Debit and credit extraction.
- Duplicate detection.
- Refund identification.
- Personal transfers.
- Internal account transfers.
- Rent and Tiffin categorization.
- Missing transaction balances.
- Incorrect opening/closing balances.
- Transactions with identical amounts.
- Multiple transactions on the same date.
- Negative and zero values.
- Monthly totals.
- PDF and CSV exports.

Ensure all financial calculations are accurate.

## 20. Final Non-Negotiable Instruction

**The application must prioritize financial accuracy over automation.**

The system should never make assumptions just to complete categorization.

If a transaction is unclear, ask the user.

The application should maintain a clear distinction between:

- Automatically categorized transactions.
- User-confirmed transactions.
- Unidentified transactions.

The final PDF should only be generated after the user has reviewed and resolved the required ambiguous transactions.

The result should be a fully functional, reusable monthly bank statement analyzer that can handle different months and bank statement formats without requiring code changes every month.

### **Additional recommendation for your coding agent**

I would strongly recommend one architectural decision: **keep transaction extraction, categorization, and financial calculations as three independent modules.**

For example:

```plaintext
bank-statement-analyzer/
│
├── index.html
├── css/
│   ├── style.css
│   └── dashboard.css
│
├── js/
│   ├── app.js
│   ├── parser/
│   │   ├── pdfParser.js
│   │   ├── csvParser.js
│   │   └── excelParser.js
│   ├── categorization/
│   │   ├── categoryEngine.js
│   │   └── rules.js
│   ├── finance/
│   │   ├── calculations.js
│   │   └── reconciliation.js
│   ├── dashboard.js
│   ├── storage.js
│   └── export.js
│
└── assets/
```

**One important technical consideration:** PDF bank statements can have different layouts, and scanned PDFs may require OCR. Make the parser modular so support for a new bank can be added without changing the dashboard or financial calculation logic.

This will make the application much easier to maintain and extend.
