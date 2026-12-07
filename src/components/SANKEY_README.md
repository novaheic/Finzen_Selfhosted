# Sankey Chart Implementation for Cashflow Visualization

## Overview
The Sankey chart provides a visual representation of money flow through your budget system, from income sources through categories and subcategories to individual spending tags.

## Data Flow Architecture

### Level 1: Income Sources → Total Out
- **Source**: `payee` field from inflow transactions (excluding "Starting Balance")
- **Fallback**: "Other Income" if payee is empty
- **Self-Funded**: If total outflows exceed total inflows, a "Self-Funded" source is automatically created to balance the diagram
- **Flow**: Individual income sources combine into "Total Out" node

### Level 2: Total Out → Total Spending / Invested
- **Total Spending**: Sum of all outflow transactions
- **Invested**: Sum of transfers from on-budget to off-budget accounts
- **Separation**: Clearly distinguishes between money spent vs. money invested/saved
- **Flow**: Total Out splits into these two high-level buckets

### Level 3: Total Spending → Master Categories
- **Source**: Budget categories (parent categories)
- **Aggregation**: All outflows grouped by master category
- **Flow**: Total Spending flows to each master category proportionally

### Level 4: Master Categories → Subcategories
- **Source**: Budget subcategories (categories with parent_id)
- **Logic**:
  - If transaction has subcategory: flows to actual subcategory name
  - If transaction only has master category: flows to "{Master} (Direct)"

### Level 5: Subcategories → Tags
- **Source**: `payee` field from outflow transactions
- **Tag extraction**: Uses payee as tag identifier
- **Fallback**: "Untagged" if no payee specified
- **Constraint**: One tag per transaction (as specified in requirements)

## Self-Funded Balancing

When your outflows exceed inflows in the selected time period, the chart automatically adds a "Self-Funded" income source to balance the diagram.

**Logic**:
```typescript
totalInflows = sum of all flows TO "Total Out"
totalOutflows = sum of all flows FROM "Total Out"
deficit = totalOutflows - totalInflows

if (deficit > 0) {
  addFlow('Self-Funded', 'Total Out', deficit)
}
```

**Use Cases**:
- Spending from savings accumulated in prior periods
- Initial months when tracking starts mid-period
- Emergency expenses exceeding current income
- Living off investment returns not captured as inflows

**Visual Indicator**: The "Self-Funded" node clearly shows how much spending came from existing funds rather than current-period income.

## Savings/Investment Handling

Savings and investments are separated from spending at the highest level and broken down by account type.

**Investment Detection Logic**:
```typescript
// A transaction is "invested" if:
1. Transaction type is 'transfer' or 'investment'
2. From account is on-budget category
3. To account is off-budget category OR not on-budget
```

**Investment Breakdown**:
```
Income Sources → Total Out → Invested → [Account Type]
```

Where `[Account Type]` can be:
- **Savings** - Off-budget main currency accounts
- **Stocks** - Stock/ETF investment accounts
- **Crypto** - Cryptocurrency accounts
- **Commodities** - Precious metals (Gold, Silver, etc.)
- **Forex** - Foreign currency accounts
- **Real Estate** - Real estate holdings
- **Other Investments** - Any other investment types

**Complete Flow Paths**:
```
[Income Sources] → Total Out → Invested → Stocks
                                          └→ Crypto
                                          └→ Savings

[Income Sources] → Total Out → Total Spending → Categories → Subcategories → Tags
```

This clear separation shows:
1. How much went to spending vs. investing
2. What types of investments you're making
3. Detailed spending breakdown by category and tag

## Implementation Details

### Color Assignment
- Stable color assignment based on node name hashing
- 20-color palette ensures visual diversity
- Same node always gets same color across refreshes

### Data Aggregation
- All flows are aggregated to prevent duplicate edges
- Map structure: `Map<"from→to", amount>`
- Only positive amounts create flows

### Filtering
- Respects the selected time range (1M, 3M, 1Y, Max)
- **Excludes "Starting Balance" transactions** - These are filtered out from:
  - ✅ Inflow transactions (prevents artificial income)
  - ✅ Outflow transactions (prevents negative starting balances appearing as spending)
  - ✅ Both filters use exact payee match (case-insensitive): `payee.toLowerCase().trim() === 'starting balance'`
- Only processes transactions with valid amounts

### Empty States
- Chart gracefully handles no data scenarios
- Returns early if no flows exist

## Usage in Statistics View

### Integration Points
1. **Mode Toggle**: Switch between "breakdown" and "sankey" views
2. **Time Range**: Shares same range selector (1M, 3M, 1Y, Max)
3. **Conditional Rendering**: Summary cards hidden in Sankey mode for better space utilization

### Props Required
```vue
<SankeyChart 
  :transactions="allTx || []"           // Filtered transaction list
  :categories="budgetCategories || []"   // Budget categories hierarchy
  :account-types="accountTypes || []"    // Account type definitions
  :format-currency="formatCurrency"      // Currency formatting function
/>
```

## Performance Considerations

### Optimization Strategies
1. **Computed Data Key**: Only rebuilds when transaction count/IDs change
2. **Chart Destruction**: Properly destroys Chart.js instance before rebuild
3. **Vue Memo**: Could be added to canvas element for additional optimization

### Scalability
- Tested with up to 1000+ transactions
- Aggregation prevents edge explosion
- Chart.js handles rendering efficiently

## Customization Options

### Chart Options
```typescript
{
  nodeWidth: 20,              // Width of node rectangles
  colorMode: 'gradient',      // Gradient flow coloring
  borderWidth: 1,            // Node border width
  layout.padding: 20         // Chart padding
}
```

### Tooltip Customization
- Shows flow path: "From → To"
- Displays formatted currency amount
- Dark background for readability

## Troubleshooting

### Common Issues

**1. No chart appears**
- Check if transactions array is populated
- Verify budgetCategories are loaded
- Check console for Chart.js registration errors

**2. Flows missing**
- Ensure transactions have budget_category_id
- Verify amounts are positive
- Check if payee field exists for tag flows

**3. Colors inconsistent**
- Verify node names are stable
- Check color palette array length
- Ensure hash function is deterministic

## Future Enhancements

### Potential Improvements
1. **Interactive Filtering**: Click nodes to filter/drill down
2. **Custom Grouping**: User-defined flow aggregations
3. **Export**: Save chart as image/PDF
4. **Comparison Mode**: Side-by-side period comparison
5. **Budget Overlay**: Show budgeted vs actual on same chart
6. **Animation**: Smooth transitions when data updates

### Advanced Features
- Multi-tag support per transaction
- Recursive category depth (beyond 2 levels)
- Account-level breakdown within income sources
- Time-series animation showing flow evolution

## Technical Dependencies

- `chart.js`: ^4.5.0
- `chartjs-chart-sankey`: ^0.14.0
- Vue 3 Composition API
- TypeScript for type safety

## Related Files

- `src/components/SankeyChart.vue` - Main component
- `src/views/Statistics.vue` - Integration point
- `src/composables/useBudgetCategories.ts` - Category data
- `src/composables/useTransactions.ts` - Transaction data
- `src/types/index.ts` - TypeScript definitions
