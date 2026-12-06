import { fromMinorUnits } from './expense.math.js';

/**
 * Generates deterministic, explainable budget intelligence insights strictly from
 * persisted TripBudget and ACTIVE Expense records. Never fabricates projections
 * without sufficient data and clearly distinguishes actuals from projections.
 */
export function evaluateBudgetIntelligence({
  trip,
  budgetConfig,
  activeExpenses = [],
  dailySpending = [],
  categoryBreakdown = [],
}) {
  const insights = [];
  const budgetCurrency = budgetConfig?.currency || trip?.budget?.currency || 'USD';
  const totalBudgetMinor = Number(budgetConfig?.totalBudgetMinor || 0);
  const hasConfiguredBudget = Boolean(budgetConfig?.isConfigured && totalBudgetMinor > 0);

  if (!hasConfiguredBudget) {
    insights.push({
      code: 'MISSING_BUDGET',
      severity: 'INFO',
      isProjection: false,
      title: 'Budget configuration incomplete',
      message: 'Set an authoritative trip budget and category allocations to unlock utilization alerts.',
    });
  }

  const matchingExpenses = activeExpenses.filter((e) => e.currency === budgetCurrency);
  const otherCurrencies = Array.from(
    new Set(activeExpenses.filter((e) => e.currency !== budgetCurrency).map((e) => e.currency))
  );

  if (otherCurrencies.length > 0) {
    insights.push({
      code: 'CURRENCY_MISMATCH',
      severity: 'WARNING',
      isProjection: false,
      title: 'Multiple currencies recorded',
      message: `Expenses include ${otherCurrencies.join(', ')} alongside your ${budgetCurrency} budget. Totals are tracked separately by currency without silent conversion.`,
    });
  }

  const totalSpentMinor = matchingExpenses.reduce((sum, e) => sum + Number(e.amountMinor || 0), 0);

  if (hasConfiguredBudget) {
    const utilizationPct = (totalSpentMinor / totalBudgetMinor) * 100;
    if (totalSpentMinor > totalBudgetMinor) {
      const overMinor = totalSpentMinor - totalBudgetMinor;
      insights.push({
        code: 'BUDGET_EXCEEDED',
        severity: 'ERROR',
        isProjection: false,
        title: 'Trip budget exceeded',
        message: `Actual ${budgetCurrency} spending (${fromMinorUnits(totalSpentMinor, budgetCurrency)}) has exceeded the configured budget (${fromMinorUnits(totalBudgetMinor, budgetCurrency)}) by ${fromMinorUnits(overMinor, budgetCurrency)}.`,
      });
    } else if (utilizationPct >= 80) {
      insights.push({
        code: 'BUDGET_UTILIZATION_HIGH',
        severity: 'WARNING',
        isProjection: false,
        title: 'High budget utilization',
        message: `${Math.round(utilizationPct)}% of the ${budgetCurrency} trip budget has been consumed.`,
      });
    }
  }

  // Category allocation exceeded
  for (const cat of categoryBreakdown) {
    if (cat.currency === budgetCurrency && cat.allocatedMinor > 0 && cat.spentMinor > cat.allocatedMinor) {
      insights.push({
        code: 'CATEGORY_ALLOCATION_EXCEEDED',
        severity: 'WARNING',
        isProjection: false,
        category: cat.category,
        title: `${cat.category} budget exceeded`,
        message: `${cat.category} spending (${fromMinorUnits(cat.spentMinor, budgetCurrency)} ${budgetCurrency}) has exceeded its allocated budget (${fromMinorUnits(cat.allocatedMinor, budgetCurrency)} ${budgetCurrency}).`,
      });
    }
  }

  // Daily spending & trend checks (only when >= 2 days of spending in budget currency exist)
  const matchingDaily = dailySpending.filter((d) => d.currency === budgetCurrency);
  if (matchingDaily.length >= 2) {
    const sorted = [...matchingDaily].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    const previous = sorted.slice(0, -1);
    const prevAvgMinor =
      previous.reduce((s, d) => s + Number(d.totalMinor || 0), 0) / previous.length;

    if (prevAvgMinor > 0 && latest.totalMinor > prevAvgMinor * 1.5) {
      insights.push({
        code: 'HIGH_DAILY_SPENDING',
        severity: 'WARNING',
        isProjection: false,
        title: 'High daily spending spike',
        message: `Spending on ${latest.date} (${fromMinorUnits(latest.totalMinor, budgetCurrency)} ${budgetCurrency}) is more than 1.5x the previous daily average (${fromMinorUnits(Math.round(prevAvgMinor), budgetCurrency)} ${budgetCurrency}).`,
      });
    }

    if (sorted.length >= 3) {
      const mid = Math.floor(sorted.length / 2);
      const firstHalfAvg =
        sorted.slice(0, mid).reduce((s, d) => s + d.totalMinor, 0) / mid;
      const secondHalfAvg =
        sorted.slice(mid).reduce((s, d) => s + d.totalMinor, 0) / (sorted.length - mid);
      if (firstHalfAvg > 0 && secondHalfAvg > firstHalfAvg * 1.25) {
        insights.push({
          code: 'SPENDING_TREND_INCREASE',
          severity: 'INFO',
          isProjection: false,
          title: 'Upward spending trend',
          message: `Recent daily spending (${fromMinorUnits(Math.round(secondHalfAvg), budgetCurrency)} ${budgetCurrency}/day) is trending higher than earlier days (${fromMinorUnits(Math.round(firstHalfAvg), budgetCurrency)} ${budgetCurrency}/day).`,
        });
      }
    }

    // Projection based on trip duration (strictly labeled as a projection)
    if (hasConfiguredBudget && trip?.startDate && trip?.endDate) {
      const startMs = new Date(trip.startDate).getTime();
      const endMs = new Date(trip.endDate).getTime();
      const tripDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
      const observedDays = matchingDaily.length;
      if (tripDays > observedDays) {
        const avgPerActiveDayMinor = totalSpentMinor / observedDays;
        const projectedTotalMinor = Math.round(avgPerActiveDayMinor * tripDays);
        if (projectedTotalMinor > totalBudgetMinor) {
          insights.push({
            code: 'PROJECTED_BUDGET_OVERRUN',
            severity: 'WARNING',
            isProjection: true,
            title: 'Projected budget overrun (estimate)',
            message: `Projection only: at the current pace (${fromMinorUnits(Math.round(avgPerActiveDayMinor), budgetCurrency)} ${budgetCurrency}/day across ${observedDays} spending days), a ${tripDays}-day trip could reach ${fromMinorUnits(projectedTotalMinor, budgetCurrency)} ${budgetCurrency}, exceeding your ${fromMinorUnits(totalBudgetMinor, budgetCurrency)} ${budgetCurrency} budget.`,
          });
        }
      }
    }
  }

  // Unusual single expense relative to trip's own history (requires >= 3 expenses)
  if (matchingExpenses.length >= 3 && totalSpentMinor > 0) {
    const avgExpenseMinor = totalSpentMinor / matchingExpenses.length;
    const outliers = matchingExpenses.filter((e) => e.amountMinor > avgExpenseMinor * 2.5);
    if (outliers.length > 0) {
      const top = outliers.sort((a, b) => b.amountMinor - a.amountMinor)[0];
      insights.push({
        code: 'UNUSUAL_EXPENSE_AMOUNT',
        severity: 'INFO',
        isProjection: false,
        title: 'Large expense relative to trip average',
        message: `"${top.title}" (${fromMinorUnits(top.amountMinor, budgetCurrency)} ${budgetCurrency}) is more than 2.5x your trip's average expense (${fromMinorUnits(Math.round(avgExpenseMinor), budgetCurrency)} ${budgetCurrency}).`,
      });
    }
  }

  return insights;
}
