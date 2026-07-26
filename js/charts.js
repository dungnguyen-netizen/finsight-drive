/**
 * FinSight Drive – Chart.js Wrappers
 * All chart rendering functions with premium styling
 */

const Charts = (() => {

  const PALETTE = {
    cyan:   '#00D4FF',
    blue:   '#4F8EFF',
    purple: '#8B5CF6',
    green:  '#00FF88',
    red:    '#FF4466',
    amber:  '#FFB84D',
    teal:   '#00BFA5',
    pink:   '#FF6B9D',
    indigo: '#6366F1',
    lime:   '#A3E635',
  };

  const CATEGORY_COLORS = [
    '#00D4FF', '#4F8EFF', '#8B5CF6', '#00FF88', '#FF4466',
    '#FFB84D', '#00BFA5', '#FF6B9D', '#6366F1', '#A3E635',
    '#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#8B5CF6'
  ];

  const GRID_COLOR = 'rgba(255,255,255,0.06)';
  const LABEL_COLOR = '#6B7BA4';
  const FONT = "'Inter', sans-serif";

  const _charts = {};

  // ─── Destroy existing chart ───────────────────────────
  function destroy(id) {
    if (_charts[id]) {
      _charts[id].destroy();
      delete _charts[id];
    }
  }

  // ─── Common base options ──────────────────────────────
  function _baseOptions(extras = {}) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600, easing: 'easeInOutQuart' },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(13, 18, 40, 0.95)',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          titleColor: '#E8EEFF',
          bodyColor: '#8892B0',
          padding: 12,
          cornerRadius: 8,
          callbacks: {}
        },
        ...extras
      }
    };
  }

  // ─── Cash Flow Timeline ───────────────────────────────
  function renderCashFlow(canvasId, timeSeries, onClickPeriod) {
    destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;

    const labels  = timeSeries.map(p => p.label);
    const incomes  = timeSeries.map(p => p.income);
    const expenses = timeSeries.map(p => p.expense);
    const nets     = timeSeries.map(p => p.net);

    _charts[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Doanh thu',
            data: incomes,
            backgroundColor: 'rgba(0,255,136,0.25)',
            borderColor: PALETTE.green,
            borderWidth: 2,
            borderRadius: 4,
            order: 1
          },
          {
            label: 'Chi phí',
            data: expenses,
            backgroundColor: 'rgba(255,68,102,0.25)',
            borderColor: PALETTE.red,
            borderWidth: 2,
            borderRadius: 4,
            order: 2
          },
          {
            label: 'Dòng tiền ròng',
            data: nets,
            type: 'line',
            borderColor: PALETTE.cyan,
            backgroundColor: 'rgba(0,212,255,0.08)',
            borderWidth: 2.5,
            pointRadius: 4,
            pointBackgroundColor: PALETTE.cyan,
            pointBorderColor: '#0D1228',
            pointBorderWidth: 2,
            fill: true,
            tension: 0.4,
            order: 0
          }
        ]
      },
      options: {
        ..._baseOptions(),
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            grid: { color: GRID_COLOR },
            ticks: { color: LABEL_COLOR, font: { family: FONT, size: 12 } }
          },
          y: {
            grid: { color: GRID_COLOR },
            ticks: {
              color: LABEL_COLOR,
              font: { family: FONT, size: 12 },
              callback: v => '$' + _abbreviateNum(v)
            }
          }
        },
        plugins: {
          ..._baseOptions().plugins,
          tooltip: {
            ..._baseOptions().plugins.tooltip,
            callbacks: {
              label: ctx => {
                const label = ctx.dataset.label;
                const val = ctx.parsed.y;
                return ` ${label}: $${val.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
              }
            }
          }
        },
        onClick: (e, elements) => {
          if (elements.length && onClickPeriod) {
            onClickPeriod(timeSeries[elements[0].index]);
          }
        }
      }
    });
  }

  // ─── Category Doughnut ────────────────────────────────
  function renderCategoryDoughnut(canvasId, data, onClickCategory) {
    destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;

    const labels = data.map(d => d.category);
    const values = data.map(d => d.total || d.expense || d.income);
    const colors = CATEGORY_COLORS.slice(0, data.length);

    _charts[canvasId] = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: colors.map(c => c + '99'),
          borderColor: colors,
          borderWidth: 2,
          hoverBorderWidth: 3,
          hoverOffset: 8
        }]
      },
      options: {
        ..._baseOptions(),
        cutout: '68%',
        plugins: {
          ..._baseOptions().plugins,
          tooltip: {
            ..._baseOptions().plugins.tooltip,
            callbacks: {
              label: ctx => {
                const total = values.reduce((s, v) => s + v, 0);
                const pct = total > 0 ? ((ctx.parsed / total) * 100).toFixed(1) : 0;
                return ` $${ctx.parsed.toLocaleString()} (${pct}%)`;
              }
            }
          }
        },
        onClick: (e, elements) => {
          if (elements.length && onClickCategory) {
            onClickCategory(data[elements[0].index]);
          }
        }
      }
    });

    // Center label
    Chart.register({
      id: `center_${canvasId}`,
      afterDraw(chart) {
        const total = values.reduce((s, v) => s + v, 0);
        const { ctx: c, chartArea } = chart;
        const cx = (chartArea.left + chartArea.right) / 2;
        const cy = (chartArea.top + chartArea.bottom) / 2;
        c.save();
        c.font = `700 18px ${FONT}`;
        c.fillStyle = '#E8EEFF';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('$' + _abbreviateNum(total), cx, cy - 8);
        c.font = `500 11px ${FONT}`;
        c.fillStyle = '#6B7BA4';
        c.fillText('Tổng', cx, cy + 12);
        c.restore();
      }
    });

    return colors;
  }

  // ─── Inflow/Outflow Bar ───────────────────────────────
  function renderFlowComparison(canvasId, timeSeries) {
    destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;

    const labels  = timeSeries.map(p => p.label);
    const incomes  = timeSeries.map(p => p.income);
    const expenses = timeSeries.map(p => p.expense);

    _charts[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Doanh thu',
            data: incomes,
            backgroundColor: 'rgba(0,255,136,0.35)',
            borderColor: PALETTE.green,
            borderWidth: 2,
            borderRadius: { topLeft: 4, topRight: 4 }
          },
          {
            label: 'Chi phí',
            data: expenses,
            backgroundColor: 'rgba(255,68,102,0.35)',
            borderColor: PALETTE.red,
            borderWidth: 2,
            borderRadius: { topLeft: 4, topRight: 4 }
          }
        ]
      },
      options: {
        ..._baseOptions(),
        scales: {
          x: { grid: { display: false }, ticks: { color: LABEL_COLOR, font: { family: FONT, size: 11 } } },
          y: {
            grid: { color: GRID_COLOR },
            ticks: { color: LABEL_COLOR, font: { family: FONT, size: 11 }, callback: v => '$' + _abbreviateNum(v) }
          }
        }
      }
    });
  }

  // ─── Growth Rate Line ─────────────────────────────────
  function renderGrowthLine(canvasId, timeSeries) {
    destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;

    const labels = timeSeries.map(p => p.label);
    const growth = timeSeries.map(p => p.incomeGrowth != null ? Math.round(p.incomeGrowth * 10) / 10 : null);

    _charts[canvasId] = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Tăng trưởng doanh thu (%)',
          data: growth,
          borderColor: PALETTE.cyan,
          backgroundColor: 'rgba(0,212,255,0.08)',
          borderWidth: 2.5,
          pointRadius: 5,
          pointBackgroundColor: growth.map(g =>
            g === null ? 'transparent' : g >= 0 ? PALETTE.green : PALETTE.red
          ),
          pointBorderColor: '#0D1228',
          pointBorderWidth: 2,
          fill: true,
          tension: 0.4,
          spanGaps: true
        }]
      },
      options: {
        ..._baseOptions(),
        scales: {
          x: { grid: { display: false }, ticks: { color: LABEL_COLOR, font: { family: FONT, size: 11 } } },
          y: {
            grid: { color: GRID_COLOR },
            ticks: {
              color: LABEL_COLOR,
              font: { family: FONT, size: 11 },
              callback: v => v + '%'
            },
            afterDataLimits(scale) {
              scale.max = Math.max(scale.max, 10);
              scale.min = Math.min(scale.min, -10);
            }
          }
        },
        plugins: {
          ..._baseOptions().plugins,
          tooltip: {
            ..._baseOptions().plugins.tooltip,
            callbacks: {
              label: ctx => ` Tăng trưởng: ${ctx.parsed.y?.toFixed(1) ?? 'N/A'}%`
            }
          }
        }
      }
    });
  }

  // ─── Category Horizontal Bar ──────────────────────────
  function renderCategoryBar(canvasId, data, onClickCategory) {
    destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;

    const top = data.slice(0, 10);
    const labels = top.map(d => d.category);
    const values = top.map(d => d.total || d.expense || d.income);
    const colors = CATEGORY_COLORS.slice(0, top.length);

    _charts[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: colors.map(c => c + '88'),
          borderColor: colors,
          borderWidth: 2,
          borderRadius: { topRight: 4, bottomRight: 4 },
          borderSkipped: 'left'
        }]
      },
      options: {
        ..._baseOptions(),
        indexAxis: 'y',
        scales: {
          x: {
            grid: { color: GRID_COLOR },
            ticks: { color: LABEL_COLOR, font: { family: FONT, size: 11 }, callback: v => '$' + _abbreviateNum(v) }
          },
          y: {
            grid: { display: false },
            ticks: { color: '#E8EEFF', font: { family: FONT, size: 12, weight: '600' } }
          }
        },
        onClick: (e, elements) => {
          if (elements.length && onClickCategory) {
            onClickCategory(top[elements[0].index]);
          }
        }
      }
    });
  }

  // ─── Mini Sparkline ───────────────────────────────────
  function renderSparkline(canvasId, values, color = PALETTE.cyan) {
    destroy(canvasId);
    const ctx = document.getElementById(canvasId)?.getContext('2d');
    if (!ctx) return;

    _charts[canvasId] = new Chart(ctx, {
      type: 'line',
      data: {
        labels: values.map((_, i) => i),
        datasets: [{
          data: values,
          borderColor: color,
          backgroundColor: color + '15',
          borderWidth: 2,
          pointRadius: 0,
          fill: true,
          tension: 0.4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: { x: { display: false }, y: { display: false } }
      }
    });
  }

  // ─── Number Abbreviation ──────────────────────────────
  function _abbreviateNum(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return n.toFixed(0);
  }

  // ─── Format Currency ──────────────────────────────────
  function formatCurrency(amount, currency = 'USD', compact = false) {
    const opts = {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    };
    if (compact && Math.abs(amount) >= 1000) {
      const symbols = {
        USD: '$',
        VND: '₫',
        CAD: 'C$',
        AUD: 'A$',
        EUR: '€',
        GBP: '£',
        SGD: 'S$',
        JPY: '¥'
      };
      const symbol = symbols[currency] || '$';
      if (currency === 'VND') {
        return (amount < 0 ? '-' : '') + _abbreviateNum(Math.abs(amount)) + ' ' + symbol;
      }
      return (amount < 0 ? '-' : '') + symbol + _abbreviateNum(Math.abs(amount));
    }
    try {
      return amount.toLocaleString('en-US', opts);
    } catch {
      const symbols = {
        USD: '$', VND: '₫', CAD: 'C$', AUD: 'A$', EUR: '€', GBP: '£', SGD: 'S$', JPY: '¥'
      };
      const symbol = symbols[currency] || '$';
      if (currency === 'VND') {
        return (amount < 0 ? '-' : '') + amount.toFixed(0) + ' ' + symbol;
      }
      return (amount < 0 ? '-' : '') + symbol + amount.toFixed(2);
    }
  }

  return {
    renderCashFlow,
    renderCategoryDoughnut,
    renderFlowComparison,
    renderGrowthLine,
    renderCategoryBar,
    renderSparkline,
    formatCurrency,
    PALETTE,
    CATEGORY_COLORS,
    destroy
  };
})();

export default Charts;
