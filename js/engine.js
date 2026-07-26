/**
 * FinSight Drive – Analytics & Pivot Engine
 * Multi-dimensional aggregation, KPIs, currency conversion
 */

const Engine = (() => {

  // ─── Exchange Rates (snapshot, USD base) ─────────────
  const FX_RATES = {
    USD: 1,
    VND: 25450,
    CAD: 1.364,
    AUD: 1.519,
    EUR: 0.921,
    GBP: 0.786,
    SGD: 1.342,
    JPY: 157.8,
  };

  const CURRENCY_FLAGS = {
    USD: '🇺🇸', VND: '🇻🇳', CAD: '🇨🇦', AUD: '🇦🇺',
    EUR: '🇪🇺', GBP: '🇬🇧', SGD: '🇸🇬', JPY: '🇯🇵'
  };

  const CURRENCY_NAMES = {
    USD: 'Đô la Mỹ', VND: 'Đồng Việt Nam', CAD: 'Đô la Canada',
    AUD: 'Đô la Úc', EUR: 'Euro', GBP: 'Bảng Anh',
    SGD: 'Đô la Singapore', JPY: 'Yên Nhật'
  };

  // ─── Convert to USD ───────────────────────────────────
  function toUSD(amount, currency) {
    const rate = FX_RATES[currency] || 1;
    return amount / rate;
  }

  function fromUSD(amountUSD, currency) {
    const rate = FX_RATES[currency] || 1;
    return amountUSD * rate;
  }

  // ─── Date Helpers ─────────────────────────────────────
  function getWeekKey(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - d.getDay()); // Sunday
    return d.toISOString().split('T')[0];
  }

  function getMonthKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  function getYearKey(date) {
    return `${date.getFullYear()}`;
  }

  function getTimeKey(date, period) {
    if (period === 'week')  return getWeekKey(date);
    if (period === 'month') return getMonthKey(date);
    if (period === 'year')  return getYearKey(date);
    return date.toISOString().split('T')[0]; // daily
  }

  function formatPeriodLabel(key, period) {
    if (period === 'month') {
      const [y, m] = key.split('-');
      const d = new Date(parseInt(y), parseInt(m) - 1, 1);
      return d.toLocaleDateString('vi-VN', { month: 'short', year: 'numeric' });
    }
    if (period === 'week') {
      const d = new Date(key);
      return `T${_getISOWeek(d)}, ${d.getFullYear()}`;
    }
    return key;
  }

  function _getISOWeek(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    const week1 = new Date(d.getFullYear(), 0, 4);
    return 1 + Math.round(((d - week1) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
  }

  // ─── Filter Transactions ──────────────────────────────
  function filterTransactions(transactions, filters = {}) {
    return transactions.filter(tx => {
      // Exclude internals unless explicitly requested
      if (!filters.includeInternal && tx.isInternal) return false;

      // Date range
      if (filters.dateFrom && tx.date < new Date(filters.dateFrom)) return false;
      if (filters.dateTo   && tx.date > new Date(filters.dateTo))   return false;

      // Account filter
      if (filters.accountId && !tx.fileId.includes(filters.accountId)) return false;

      // Currency filter
      if (filters.currency && tx.currency !== filters.currency) return false;

      // Type filter
      if (filters.type && filters.type !== 'all' && tx.type !== filters.type) return false;

      // Category filter
      if (filters.category && filters.category !== 'all' && tx.category !== filters.category) return false;

      // Search
      if (filters.search) {
        const q = filters.search.toLowerCase();
        if (
          !tx.description.toLowerCase().includes(q) &&
          !tx.rawDescription.toLowerCase().includes(q) &&
          !tx.category.toLowerCase().includes(q)
        ) return false;
      }

      return true;
    });
  }

  // ─── Pivot by Category ────────────────────────────────
  function pivotByCategory(transactions) {
    const map = {};

    for (const tx of transactions) {
      const cat = tx.category || 'Khác';
      if (!map[cat]) {
        map[cat] = { category: cat, income: 0, expense: 0, count: 0, transactions: [] };
      }
      const amountUSD = toUSD(tx.amount, tx.currency);
      if (tx.type === 'income') {
        map[cat].income += amountUSD;
      } else if (tx.type === 'expense') {
        map[cat].expense += amountUSD;
      }
      map[cat].count++;
      map[cat].transactions.push(tx);
    }

    return Object.values(map).sort((a, b) => (b.expense + b.income) - (a.expense + a.income));
  }

  // ─── Pivot by Time ────────────────────────────────────
  function pivotByTime(transactions, period = 'month') {
    const map = {};

    for (const tx of transactions) {
      const key = getTimeKey(tx.date, period);
      if (!map[key]) {
        map[key] = {
          period: key,
          label: formatPeriodLabel(key, period),
          income: 0,
          expense: 0,
          net: 0,
          count: 0,
          transactions: []
        };
      }
      const amountUSD = toUSD(tx.amount, tx.currency);
      if (tx.type === 'income') {
        map[key].income += amountUSD;
        map[key].net    += amountUSD;
      } else {
        map[key].expense += amountUSD;
        map[key].net     -= amountUSD;
      }
      map[key].count++;
      map[key].transactions.push(tx);
    }

    return Object.values(map).sort((a, b) => a.period.localeCompare(b.period));
  }

  // ─── Pivot by Account ─────────────────────────────────
  function pivotByAccount(transactions) {
    const map = {};

    for (const tx of transactions) {
      const key = tx.fileId;
      if (!map[key]) {
        map[key] = {
          fileId: tx.fileId,
          name: tx.fileName,
          accountType: tx.accountType,
          currency: tx.currency || 'USD',
          income: 0,
          expense: 0,
          net: 0,
          count: 0,
          transactions: []
        };
      }
      if (tx.type === 'income')  { map[key].income += tx.amount; map[key].net += tx.amount; }
      else                       { map[key].expense += tx.amount; map[key].net -= tx.amount; }
      map[key].count++;
      map[key].transactions.push(tx);
    }

    return Object.values(map).sort((a, b) => Math.abs(toUSD(b.net, b.currency)) - Math.abs(toUSD(a.net, a.currency)));
  }

  // ─── Pivot by Currency / Country ─────────────────────
  function pivotByCurrency(transactions) {
    const map = {};

    for (const tx of transactions) {
      const cur = tx.currency || 'USD';
      if (!map[cur]) {
        map[cur] = {
          currency: cur,
          flag: CURRENCY_FLAGS[cur] || '🏳️',
          name: CURRENCY_NAMES[cur] || cur,
          income: 0, expense: 0, net: 0, count: 0,
          incomeUSD: 0, expenseUSD: 0, netUSD: 0
        };
      }
      const usd = toUSD(tx.amount, cur);
      if (tx.type === 'income') {
        map[cur].income += tx.amount;
        map[cur].incomeUSD += usd;
        map[cur].net += tx.amount;
        map[cur].netUSD += usd;
      } else {
        map[cur].expense += tx.amount;
        map[cur].expenseUSD += usd;
        map[cur].net -= tx.amount;
        map[cur].netUSD -= usd;
      }
      map[cur].count++;
    }

    return Object.values(map);
  }

  // ─── KPI Dashboard ────────────────────────────────────
  function calcKPIs(transactions, prevTransactions = []) {
    const curr = transactions.filter(tx => !tx.isInternal);
    const prev = prevTransactions.filter(tx => !tx.isInternal);

    const totalIncome  = curr.filter(t => t.type === 'income').reduce((s, t) => s + toUSD(t.amount, t.currency), 0);
    const totalExpense = curr.filter(t => t.type === 'expense').reduce((s, t) => s + toUSD(t.amount, t.currency), 0);
    const netFlow      = totalIncome - totalExpense;
    const totalCount   = curr.length;
    const avgTxAmount  = totalCount ? (totalIncome + totalExpense) / totalCount : 0;

    // vs previous period
    const prevIncome  = prev.filter(t => t.type === 'income').reduce((s, t) => s + toUSD(t.amount, t.currency), 0);
    const prevExpense = prev.filter(t => t.type === 'expense').reduce((s, t) => s + toUSD(t.amount, t.currency), 0);

    const incomeDelta  = prevIncome  ? ((totalIncome  - prevIncome)  / prevIncome)  * 100 : null;
    const expenseDelta = prevExpense ? ((totalExpense - prevExpense) / prevExpense) * 100 : null;

    // Burn rate (monthly)
    const months = _getMonthSpan(curr);
    const burnRate = months > 0 ? totalExpense / months : totalExpense;
    const runway = totalIncome > 0 ? (totalIncome / burnRate) : 0;

    return {
      totalIncome,
      totalExpense,
      netFlow,
      totalCount,
      avgTxAmount,
      incomeDelta,
      expenseDelta,
      burnRate,
      runway,
      isProfitable: netFlow > 0,
      margin: totalIncome > 0 ? (netFlow / totalIncome) * 100 : 0
    };
  }

  function _getMonthSpan(transactions) {
    if (!transactions.length) return 1;
    const dates = transactions.map(t => t.date).filter(Boolean);
    if (!dates.length) return 1;
    const min = Math.min(...dates.map(d => d.getTime()));
    const max = Math.max(...dates.map(d => d.getTime()));
    return Math.max(1, Math.round((max - min) / (1000 * 60 * 60 * 24 * 30)));
  }

  // ─── Category Time Pivot (for heatmap/table) ──────────
  function pivotCategoryTime(transactions, period = 'month') {
    const categories = [...new Set(transactions.map(t => t.category))];
    const periods    = [...new Set(transactions.map(t => getTimeKey(t.date, period)))].sort();

    // Build 2D map: category -> period -> {income, expense, count}
    const data = {};
    for (const cat of categories) {
      data[cat] = {};
      for (const p of periods) {
        data[cat][p] = { income: 0, expense: 0, count: 0, transactions: [] };
      }
    }

    for (const tx of transactions) {
      const cat = tx.category;
      const p   = getTimeKey(tx.date, period);
      if (!data[cat]) data[cat] = {};
      if (!data[cat][p]) data[cat][p] = { income: 0, expense: 0, count: 0, transactions: [] };

      const amountUSD = toUSD(tx.amount, tx.currency);
      if (tx.type === 'income')  data[cat][p].income  += amountUSD;
      else                       data[cat][p].expense += amountUSD;
      data[cat][p].count++;
      data[cat][p].transactions.push(tx);
    }

    return { categories, periods, data };
  }

  // ─── Inflow Sources ───────────────────────────────────
  function getInflowSources(transactions) {
    const income = transactions.filter(t => t.type === 'income');
    return pivotByCategory(income)
      .map(c => ({ ...c, total: c.income }))
      .sort((a, b) => b.total - a.total);
  }

  // ─── Outflow Breakdown ────────────────────────────────
  function getOutflowBreakdown(transactions) {
    const expense = transactions.filter(t => t.type === 'expense');
    return pivotByCategory(expense)
      .map(c => ({ ...c, total: c.expense }))
      .sort((a, b) => b.total - a.total);
  }

  // ─── Recurring (SaaS) Detection ───────────────────────
  function detectRecurring(transactions) {
    const byDesc = {};

    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      const key = tx.description.toLowerCase().trim();
      if (!byDesc[key]) byDesc[key] = [];
      byDesc[key].push(tx);
    }

    const recurring = [];

    for (const [key, txList] of Object.entries(byDesc)) {
      if (txList.length < 2) continue;

      const amounts = txList.map(t => t.amount);
      const uniqueAmounts = [...new Set(amounts.map(a => Math.round(a * 100)))];
      const isConsistentAmount = uniqueAmounts.length === 1;

      if (!isConsistentAmount) continue;

      // Check if monthly
      const dates = txList.map(t => t.date).sort((a, b) => a - b);
      const gaps  = [];
      for (let i = 1; i < dates.length; i++) {
        gaps.push((dates[i] - dates[i-1]) / (1000 * 60 * 60 * 24));
      }
      const avgGap = gaps.reduce((s, g) => s + g, 0) / gaps.length;

      let frequency = null;
      if (avgGap >= 25 && avgGap <= 35) frequency = 'monthly';
      else if (avgGap >= 6 && avgGap <= 8) frequency = 'weekly';
      else if (avgGap >= 85 && avgGap <= 95) frequency = 'quarterly';
      else if (avgGap >= 350 && avgGap <= 380) frequency = 'annual';

      if (frequency) {
        recurring.push({
          description: txList[0].description,
          category: txList[0].category,
          amount: txList[0].amount,
          frequency,
          count: txList.length,
          totalSpent: txList.reduce((s, t) => s + t.amount, 0),
          lastDate: dates[dates.length - 1],
          transactions: txList
        });
      }
    }

    return recurring.sort((a, b) => b.amount - a.amount);
  }

  // ─── Growth Rate ──────────────────────────────────────
  function calcGrowthRates(timeSeries) {
    return timeSeries.map((period, i) => {
      if (i === 0) return { ...period, incomeGrowth: null, expenseGrowth: null };
      const prev = timeSeries[i - 1];
      return {
        ...period,
        incomeGrowth:  prev.income  ? ((period.income  - prev.income)  / prev.income)  * 100 : null,
        expenseGrowth: prev.expense ? ((period.expense - prev.expense) / prev.expense) * 100 : null
      };
    });
  }

  return {
    filterTransactions,
    pivotByCategory,
    pivotByTime,
    pivotByAccount,
    pivotByCurrency,
    pivotCategoryTime,
    calcKPIs,
    getInflowSources,
    getOutflowBreakdown,
    detectRecurring,
    calcGrowthRates,
    toUSD,
    fromUSD,
    FX_RATES,
    CURRENCY_FLAGS,
    CURRENCY_NAMES,
    formatPeriodLabel,
    getTimeKey
  };
})();

export default Engine;
