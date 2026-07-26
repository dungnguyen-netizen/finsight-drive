import Engine from './engine.js';
import Charts from './charts.js';

const Alerts = (() => {

  const ANOMALY_WINDOW_DAYS = 90;
  const Z_SCORE_THRESHOLD   = 3;
  const BUDGET_WARN_PCT     = 0.85;

  // ─── Category Budgets (default, user can override) ────
  let _budgets = {};

  function setBudgets(budgets) { _budgets = budgets; }
  function getBudgets() { return _budgets; }

  // ─── Z-score calculation ──────────────────────────────
  function _mean(arr) {
    if (!arr.length) return 0;
    return arr.reduce((s, v) => s + v, 0) / arr.length;
  }

  function _stdDev(arr) {
    if (arr.length < 2) return 0;
    const m = _mean(arr);
    const variance = arr.reduce((s, v) => s + Math.pow(v - m, 2), 0) / (arr.length - 1);
    return Math.sqrt(variance);
  }

  function _zScore(value, arr) {
    const m  = _mean(arr);
    const sd = _stdDev(arr);
    if (sd === 0) return 0;
    return (value - m) / sd;
  }

  // ─── Anomaly Detection ────────────────────────────────
  function detectAnomalies(transactions) {
    const now = new Date();
    const windowStart = new Date(now.getTime() - ANOMALY_WINDOW_DAYS * 24 * 60 * 60 * 1000);

    // Group recent expenses by category
    const windowTx = transactions.filter(tx =>
      tx.type === 'expense' && !tx.isInternal && tx.date >= windowStart
    );

    const byCategory = {};
    windowTx.forEach(tx => {
      const cat = tx.category;
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push({
        tx,
        amountUSD: Engine.toUSD(tx.amount, tx.currency)
      });
    });

    const anomalies = [];

    for (const [category, catItems] of Object.entries(byCategory)) {
      const amountsUSD = catItems.map(item => item.amountUSD);
      if (amountsUSD.length < 3) continue;

      catItems.forEach(item => {
        const tx = item.tx;
        const z = _zScore(item.amountUSD, amountsUSD);
        if (z >= Z_SCORE_THRESHOLD) {
          const meanLocal = Engine.fromUSD(_mean(amountsUSD), tx.currency);
          anomalies.push({
            id: `anomaly_${tx.id}`,
            type: 'anomaly_spike',
            severity: z >= 4 ? 'critical' : 'warning',
            transaction: tx,
            category,
            zScore: Math.round(z * 100) / 100,
            meanAmount: meanLocal,
            stdDev: Engine.fromUSD(_stdDev(amountsUSD), tx.currency),
            title: `Giao dịch bất thường: ${category}`,
            detail: `${tx.description} – ${Charts.formatCurrency(tx.amount, tx.currency)} vượt ${z.toFixed(1)}σ so với trung bình ${Charts.formatCurrency(meanLocal, tx.currency)} (90 ngày)`,
            date: tx.date,
            timestamp: Date.now()
          });
        }
      });
    }

    return anomalies.sort((a, b) => b.zScore - a.zScore);
  }

  // ─── Budget Threshold Alerts ──────────────────────────
  function checkBudgetThresholds(transactions, period = 'month') {
    if (!Object.keys(_budgets).length) return [];

    const alerts = [];
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Filter this month's expenses
    const monthTx = transactions.filter(tx => {
      if (tx.isInternal || tx.type !== 'expense') return false;
      const key = `${tx.date.getFullYear()}-${String(tx.date.getMonth() + 1).padStart(2, '0')}`;
      return key === currentMonth;
    });

    const byCategory = {};
    monthTx.forEach(tx => {
      const cat = tx.category;
      const amountUSD = Engine.toUSD(tx.amount, tx.currency);
      byCategory[cat] = (byCategory[cat] || 0) + amountUSD;
    });

    for (const [category, budget] of Object.entries(_budgets)) {
      const spent = byCategory[category] || 0;
      const pct   = budget > 0 ? spent / budget : 0;

      if (pct >= 1) {
        alerts.push({
          id: `budget_exceeded_${category}`,
          type: 'budget_exceeded',
          severity: 'critical',
          category,
          spent,
          budget,
          pct: Math.round(pct * 100),
          title: `Vượt ngân sách: ${category}`,
          detail: `Chi tiêu ${Charts.formatCurrency(spent, 'USD')} / ${Charts.formatCurrency(budget, 'USD')} ngân sách tháng này (${Math.round(pct * 100)}%)`,
          timestamp: Date.now()
        });
      } else if (pct >= BUDGET_WARN_PCT) {
        alerts.push({
          id: `budget_warn_${category}`,
          type: 'budget_warning',
          severity: 'warning',
          category,
          spent,
          budget,
          pct: Math.round(pct * 100),
          title: `Cảnh báo ngân sách: ${category}`,
          detail: `Chi tiêu ${Charts.formatCurrency(spent, 'USD')} / ${Charts.formatCurrency(budget, 'USD')} – đã đạt ${Math.round(pct * 100)}% ngân sách tháng`,
          timestamp: Date.now()
        });
      }
    }

    return alerts;
  }

  // ─── Cash Flow Trend Alert ────────────────────────────
  function checkCashFlowTrend(timeSeries) {
    const alerts = [];
    if (timeSeries.length < 2) return alerts;

    const lastN = timeSeries.slice(-3);
    const consecutive_negative = lastN.every(p => p.net < 0);

    if (consecutive_negative) {
      const totalLoss = lastN.reduce((s, p) => s + Math.abs(p.net), 0);
      alerts.push({
        id: 'cashflow_negative_trend',
        type: 'cashflow_trend',
        severity: 'critical',
        title: 'Dòng tiền âm liên tiếp',
        detail: `Chi tiêu vượt thu nhập ${lastN.length} kỳ liên tiếp. Tổng thâm hụt: ${Charts.formatCurrency(totalLoss, 'USD')}`,
        timestamp: Date.now()
      });
    }

    // Rapid expense growth
    if (timeSeries.length >= 2) {
      const last  = timeSeries[timeSeries.length - 1];
      const prev  = timeSeries[timeSeries.length - 2];
      if (prev.expense > 0) {
        const expGrowth = (last.expense - prev.expense) / prev.expense;
        if (expGrowth > 0.5) {
          alerts.push({
            id: 'expense_spike_period',
            type: 'expense_growth',
            severity: 'warning',
            title: 'Chi phí tăng đột biến',
            detail: `Chi phí tăng ${(expGrowth * 100).toFixed(0)}% so với kỳ trước (${Charts.formatCurrency(prev.expense, 'USD')} → ${Charts.formatCurrency(last.expense, 'USD')})`,
            timestamp: Date.now()
          });
        }
      }
    }

    return alerts;
  }

  // ─── Aggregate All Alerts ─────────────────────────────
  function getAllAlerts(transactions, timeSeries) {
    const anomalies = detectAnomalies(transactions);
    const budgets   = checkBudgetThresholds(transactions);
    const trends    = checkCashFlowTrend(timeSeries);

    return [...anomalies, ...budgets, ...trends].sort((a, b) => {
      const sevOrder = { critical: 0, warning: 1, info: 2 };
      return (sevOrder[a.severity] || 2) - (sevOrder[b.severity] || 2);
    });
  }

  // ─── Demo Budgets ─────────────────────────────────────
  function initDemoBudgets() {
    _budgets = {
      'Quảng cáo': 8000,
      'Vận chuyển': 15000,
      'Phần mềm (SaaS)': 3000,
      'Lương': 50000,
      'Dịch vụ chuyên nghiệp': 5000,
      'Văn phòng': 3000,
      'Đi lại': 2000,
    };
  }

  return {
    detectAnomalies,
    checkBudgetThresholds,
    checkCashFlowTrend,
    getAllAlerts,
    setBudgets,
    getBudgets,
    initDemoBudgets
  };
})();

export default Alerts;
