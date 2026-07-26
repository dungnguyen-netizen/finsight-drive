/**
 * FinSight Drive – Main Application Orchestrator
 * Wires all modules together and manages UI state
 */

import Auth      from './auth.js';
import Scanner   from './scanner.js';
import Parser    from './parser.js';
import Reconciler from './reconciler.js';
import Engine    from './engine.js';
import Alerts    from './alerts.js';
import Optimizer from './optimizer.js';
import Charts    from './charts.js';
import Drilldown from './drilldown.js';
import Demo      from './demo.js';

// ─── App State ────────────────────────────────────────────
const State = {
  transactions: [],
  files: [],
  filters: {
    period: 'month',
    type: 'all',
    category: 'all',
    dateFrom: '',
    dateTo: '',
    includeInternal: false,
    search: ''
  },
  currentView: 'auth',
  processingLog: [],
  alerts: [],
  kpis: {},
  timeSeries: [],
  categoryData: [],
  recurring: [],
  optimizationData: null
};

// ─── View Management ──────────────────────────────────────
function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const target = document.getElementById(`view-${name}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.toggle('active', item.dataset.view === name);
  });

  State.currentView = name;

  // Show/hide sidebar
  const shell = document.getElementById('app-shell');
  const authViews = ['auth', 'setup'];
  shell?.classList.toggle('auth-mode', authViews.includes(name));
}

// ─── Toast System ─────────────────────────────────────────
function showToast(message, type = 'info', duration = 4000) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const icons = { info: 'ℹ️', success: '✅', warning: '⚠️', error: '❌' };
  const colors = { info: 'var(--accent-cyan)', success: 'var(--profit-green)', warning: 'var(--warning-amber)', error: 'var(--loss-red)' };

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.style.borderLeft = `3px solid ${colors[type] || colors.info}`;
  toast.innerHTML = `
    <span style="font-size:18px">${icons[type] || icons.info}</span>
    <div style="flex:1;font-size:13px;line-height:1.5">${message}</div>
    <button onclick="this.parentElement.remove()" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-size:16px;padding:0">×</button>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 250);
  }, duration);
}
window.App = { showToast };

// ─── Update Processing Step ───────────────────────────────
function updateStep(stepId, status, detail = '') {
  const step = document.getElementById(`step-${stepId}`);
  if (!step) return;

  step.className = `processing-step ${status}`;

  const iconMap = {
    pending: '○', running: '◌', done: '✓', error: '✗'
  };
  const spinnerMap = {
    running: '<div class="spinner" style="width:18px;height:18px"></div>',
    done:    '✓',
    error:   '✗',
    pending: '○'
  };

  const iconEl  = step.querySelector('.step-icon');
  const detailEl = step.querySelector('.step-detail');
  const statusEl = step.querySelector('.step-status');

  if (iconEl)  iconEl.innerHTML = status === 'running' ? '<div class="spinner" style="width:18px;height:18px;border-width:2px"></div>' : (status === 'done' ? '✅' : status === 'error' ? '❌' : '⏳');
  if (detailEl && detail) detailEl.textContent = detail;
  if (statusEl) statusEl.textContent = status === 'done' ? 'Hoàn tất' : status === 'error' ? 'Lỗi' : status === 'running' ? '...' : '';
}

// ─── Progress Bar ─────────────────────────────────────────
function setProgress(pct, label = '') {
  const fill = document.getElementById('processing-progress-fill');
  const labelEl = document.getElementById('processing-progress-label-right');
  if (fill) fill.style.width = `${Math.min(100, pct)}%`;
  if (labelEl) labelEl.textContent = label || `${Math.round(pct)}%`;
}

// ─── Process Files ────────────────────────────────────────
async function processFiles(files, contentsMap) {
  showView('processing');

  State.transactions = [];
  State.files = files;
  State.processingLog = [];

  // Save file contents
  for (const f of files) {
    f.content = contentsMap.get(f.id) || f._normalizedContent;
  }

  updateStep('scan', 'done', `${files.length} file CSV`);
  updateStep('dedup', 'running', 'Đang đối chiếu hash...');
  setProgress(60, '60%');

  await _sleep(400);
  updateStep('dedup', 'done');
  updateStep('parse', 'running', 'Đang phân tích cú pháp CSV...');
  setProgress(68, '68%');

  // Parse all files
  const allTx = [];
  for (const file of files) {
    const content = file.content;
    if (!content) continue;

    const { transactions, accountType } = Parser.parseCSV(content, file) || {};
    if (transactions) {
      file._accountType = accountType;
      allTx.push(...transactions);
    }
  }

  updateStep('parse', 'done', `${allTx.length} giao dịch`);
  updateStep('reconcile', 'running', 'Đang đối soát...');
  setProgress(78, '78%');

  await _sleep(300);

  // Reconcile
  const reconciled = Reconciler.reconcile(allTx);
  const integrity  = Reconciler.validateIntegrity(reconciled);
  State.transactions = reconciled;

  updateStep('reconcile', 'done', `Độ chính xác: ${integrity.integrity}%`);
  updateStep('analyze', 'running', 'Đang phân tích...');
  setProgress(88, '88%');

  await _sleep(400);

  // Analytics
  const operating = Engine.filterTransactions(reconciled);
  State.timeSeries  = Engine.calcGrowthRates(Engine.pivotByTime(operating, State.filters.period));
  State.categoryData = Engine.getOutflowBreakdown(operating);
  State.kpis        = Engine.calcKPIs(operating);
  State.recurring   = Engine.detectRecurring(operating);

  // Alerts
  Alerts.initDemoBudgets();
  State.alerts = Alerts.getAllAlerts(operating, State.timeSeries);

  // Optimization
  State.optimizationData = Optimizer.getOptimizationSummary(operating, State.recurring);

  updateStep('analyze', 'done');
  setProgress(100, '100%');

  await _sleep(600);

  showView('dashboard');
  renderDashboard();

  showToast(`✅ Xử lý hoàn tất: ${reconciled.length} giao dịch từ ${files.length} file`, 'success');
}

// ─── Demo Mode Start ──────────────────────────────────────
async function startDemoMode() {
  Demo.clearCache();
  Auth.enableDemoMode();

  showView('processing');
  await _sleep(200);
  updateStep('scan', 'running', 'Đang tải dữ liệu mẫu...');
  setProgress(10, '10%');

  await _sleep(600);
  updateStep('scan', 'done', '4 file CSV mẫu');
  updateStep('dedup', 'running', 'Kiểm tra trùng lặp...');
  setProgress(30, '30%');

  await _sleep(500);
  updateStep('dedup', 'done', '0 file trùng lặp');
  updateStep('parse', 'running', 'Phân tích Chase Bank CSV...');
  setProgress(50, '50%');

  const demoTx = Demo.generateTransactions();
  await _sleep(700);

  updateStep('parse', 'done', `${demoTx.length} giao dịch mẫu`);
  updateStep('reconcile', 'running', 'Đối soát nội bộ...');
  setProgress(70, '70%');

  const reconciled = Reconciler.reconcile(demoTx);
  State.transactions = reconciled;

  // Initialize State.files and mock CSV content
  State.files = Demo.getDemoFiles();
  State.files[0].content = Demo.generateDemoCSV_Checking('demo_checking_usd');
  State.files[1].content = Demo.generateDemoCSV_CreditCard();
  State.files[2].content = Demo.generateDemoCSV_Checking('demo_checking_vnd');
  State.files[3].content = Demo.generateDemoCSV_Checking('demo_checking_cad');

  await _sleep(500);
  updateStep('reconcile', 'done', 'Đã phát hiện luân chuyển nội bộ');
  updateStep('analyze', 'running', 'Chạy AI phân tích...');
  setProgress(88, '88%');

  const operating = Engine.filterTransactions(reconciled);
  State.timeSeries  = Engine.calcGrowthRates(Engine.pivotByTime(operating, State.filters.period));
  State.categoryData = Engine.getOutflowBreakdown(operating);
  State.kpis        = Engine.calcKPIs(operating);
  State.recurring   = Engine.detectRecurring(operating);

  Alerts.initDemoBudgets();
  State.alerts = Alerts.getAllAlerts(operating, State.timeSeries);
  State.optimizationData = Optimizer.getOptimizationSummary(operating, State.recurring);

  await _sleep(500);
  updateStep('analyze', 'done', 'Phân tích hoàn tất');
  setProgress(100, '100%');

  await _sleep(700);
  showView('dashboard');
  renderDashboard();

  // Update user info in sidebar
  updateUserCard();
  showToast('🎉 Demo mode: Dữ liệu mẫu 6 tháng đã sẵn sàng!', 'success');
}

// ─── Render Dashboard ─────────────────────────────────────
function renderDashboard() {
  renderKPIs();
  renderCashFlowChart();
  renderCategoryCharts();
  renderAlerts();
  renderRecentTransactions();
  renderCurrencyCards();
  populateFilters();
  updateAlertBadge();
}

// ─── Render KPIs ──────────────────────────────────────────
function renderKPIs() {
  const { totalIncome, totalExpense, netFlow, totalCount, burnRate, margin, incomeDelta, expenseDelta } = State.kpis;

  const fmt = v => Charts.formatCurrency(v || 0);
  const delta = (v, inverse = false) => {
    if (v === null || v === undefined) return '<span class="kpi-delta neutral">–</span>';
    const pos = inverse ? v < 0 : v >= 0;
    const icon = pos ? '▲' : '▼';
    return `<span class="kpi-delta ${pos ? 'positive' : 'negative'}">${icon} ${Math.abs(v).toFixed(1)}%</span>`;
  };

  const kpiEl = document.getElementById('kpi-row');
  if (!kpiEl) return;

  kpiEl.innerHTML = `
    <div class="kpi-card" style="--kpi-accent:var(--profit-green);--kpi-bg:var(--profit-dim);--kpi-border:var(--border-profit)">
      <div class="kpi-top">
        <div class="kpi-label">Tổng doanh thu</div>
        <div class="kpi-icon">💰</div>
      </div>
      <div class="kpi-value text-profit">${fmt(totalIncome)}</div>
      <div>${delta(incomeDelta)}</div>
    </div>
    <div class="kpi-card" style="--kpi-accent:var(--loss-red);--kpi-bg:var(--loss-dim);--kpi-border:var(--border-loss)">
      <div class="kpi-top">
        <div class="kpi-label">Tổng chi phí</div>
        <div class="kpi-icon" style="background:var(--loss-dim);border-color:var(--border-loss)">📤</div>
      </div>
      <div class="kpi-value text-loss">${fmt(totalExpense)}</div>
      <div>${delta(expenseDelta, true)}</div>
    </div>
    <div class="kpi-card" style="--kpi-accent:${(netFlow || 0) >= 0 ? 'var(--profit-green)' : 'var(--loss-red)'}">
      <div class="kpi-top">
        <div class="kpi-label">Dòng tiền ròng</div>
        <div class="kpi-icon" style="background:${(netFlow || 0) >= 0 ? 'var(--profit-dim)' : 'var(--loss-dim)'};border-color:${(netFlow || 0) >= 0 ? 'var(--border-profit)' : 'var(--border-loss)'}">📊</div>
      </div>
      <div class="kpi-value ${(netFlow || 0) >= 0 ? 'text-profit' : 'text-loss'}">${(netFlow || 0) >= 0 ? '' : '-'}${fmt(Math.abs(netFlow || 0))}</div>
      <span class="badge ${(netFlow || 0) >= 0 ? 'badge-green' : 'badge-red'}">${(netFlow || 0) >= 0 ? '✓ Lợi nhuận' : '✗ Thâm hụt'}</span>
    </div>
    <div class="kpi-card">
      <div class="kpi-top">
        <div class="kpi-label">Số giao dịch</div>
        <div class="kpi-icon">🔢</div>
      </div>
      <div class="kpi-value">${(totalCount || 0).toLocaleString()}</div>
      <div class="text-xs text-muted">giao dịch hoạt động</div>
    </div>
    <div class="kpi-card" style="--kpi-accent:var(--accent-purple);--kpi-bg:rgba(139,92,246,0.12);--kpi-border:rgba(139,92,246,0.25)">
      <div class="kpi-top">
        <div class="kpi-label">Biên lợi nhuận</div>
        <div class="kpi-icon" style="background:rgba(139,92,246,0.12);border-color:rgba(139,92,246,0.25)">📈</div>
      </div>
      <div class="kpi-value ${(margin || 0) >= 0 ? 'text-profit' : 'text-loss'}">${(margin || 0).toFixed(1)}%</div>
      <div class="text-xs text-muted">Net margin</div>
    </div>
  `;
}

// ─── Render Cash Flow Chart ───────────────────────────────
function renderCashFlowChart() {
  Charts.renderCashFlow('chart-cashflow', State.timeSeries, (period) => {
    openDrilldown({
      title: `Dòng tiền – ${period.label}`,
      period: period.label,
      transactions: period.transactions || []
    });
  });

  Charts.renderFlowComparison('chart-comparison', State.timeSeries);
  Charts.renderGrowthLine('chart-growth', State.timeSeries);
}

// ─── Render Category Charts ───────────────────────────────
function renderCategoryCharts() {
  const operating = Engine.filterTransactions(State.transactions);
  const outflow = Engine.getOutflowBreakdown(operating);
  const inflow  = Engine.getInflowSources(operating);

  const colors = Charts.renderCategoryDoughnut('chart-categories', outflow.slice(0, 8), (cat) => {
    openDrilldown({
      title: `Chi phí: ${cat.category}`,
      transactions: cat.transactions || []
    });
  });

  // Render category list
  const total = outflow.reduce((s, c) => s + c.total, 0);
  const catList = document.getElementById('category-list');
  if (catList) {
    catList.innerHTML = outflow.slice(0, 8).map((cat, i) => `
      <div class="category-item" onclick="window._openCatDrilldown(${i})">
        <div class="category-row">
          <div class="category-name">
            <span class="category-dot" style="background:${Charts.CATEGORY_COLORS[i]}"></span>
            ${cat.category}
          </div>
          <div class="category-values">
            <span class="category-amount text-loss">${Charts.formatCurrency(cat.total)}</span>
            <span class="category-pct">${total > 0 ? ((cat.total / total) * 100).toFixed(1) : 0}%</span>
          </div>
        </div>
        <div class="progress-bar" style="height:4px">
          <div class="progress-fill" style="width:${total > 0 ? (cat.total / total) * 100 : 0}%;background:${Charts.CATEGORY_COLORS[i]}"></div>
        </div>
      </div>
    `).join('');

    window._openCatDrilldown = (i) => {
      const cat = outflow[i];
      if (cat) openDrilldown({ title: `Chi phí: ${cat.category}`, transactions: cat.transactions || [] });
    };
  }

  Charts.renderCategoryBar('chart-cat-bar', outflow.slice(0, 8), (cat) => {
    openDrilldown({ title: cat.category, transactions: cat.transactions || [] });
  });

  // Inflow chart
  Charts.renderCategoryDoughnut('chart-inflow', inflow.slice(0, 6), (cat) => {
    openDrilldown({ title: `Doanh thu: ${cat.category}`, transactions: cat.transactions || [] });
  });
}

// ─── Render Alerts ────────────────────────────────────────
function renderAlerts() {
  const alertList = document.getElementById('alert-list');
  if (!alertList) return;

  if (!State.alerts.length) {
    alertList.innerHTML = `<div class="empty-state" style="padding:40px"><div class="empty-state-icon">✅</div><div class="empty-state-title">Không có cảnh báo</div><div class="empty-state-sub">Dòng tiền của bạn đang ổn định</div></div>`;
    return;
  }

  alertList.innerHTML = State.alerts.slice(0, 8).map(alert => `
    <div class="alert-item" onclick="window._openAlertDrilldown('${alert.id}')">
      <div class="alert-severity sev-${alert.severity}"></div>
      <div class="alert-item-content">
        <div class="alert-item-title">${_escapeHtml(alert.title)}</div>
        <div class="alert-item-detail">${_escapeHtml(alert.detail)}</div>
      </div>
      <div class="alert-item-time">
        <span class="badge badge-${alert.severity === 'critical' ? 'red' : 'amber'}">${alert.severity === 'critical' ? '🔴 Nghiêm trọng' : '⚠️ Cảnh báo'}</span>
      </div>
    </div>
  `).join('');

  window._openAlertDrilldown = (alertId) => {
    const alert = State.alerts.find(a => a.id === alertId);
    if (alert?.transaction) {
      openDrilldown({ title: alert.title, transactions: [alert.transaction] });
    }
  };
}

function updateAlertBadge() {
  const badge = document.getElementById('alert-badge');
  if (badge) {
    badge.textContent = State.alerts.length;
    badge.style.display = State.alerts.length ? '' : 'none';
  }
}

// ─── Render Recent Transactions ───────────────────────────
function renderRecentTransactions() {
  const tbody = document.getElementById('recent-tbody');
  if (!tbody) return;

  const recent = State.transactions
    .filter(t => !t.isInternal)
    .slice(0, 15);

  tbody.innerHTML = recent.map(tx => {
    const isIncome = tx.type === 'income';
    const sign = isIncome ? '+' : '-';
    const amtClass = isIncome ? 'credit' : 'debit';

    return `
      <tr class="clickable" onclick="window._openTxDrilldown('${tx.id}')">
        <td style="font-family:var(--font-mono);font-size:12px;white-space:nowrap">${tx.dateStr}</td>
        <td>
          <div style="font-weight:600;font-size:13px">${_escapeHtml(tx.description)}</div>
          <div style="font-size:11px;color:var(--text-muted)">${_escapeHtml(tx.rawDescription || '').slice(0, 50)}${(tx.rawDescription || '').length > 50 ? '…' : ''}</div>
        </td>
        <td><span class="badge badge-cyan" style="font-size:10px">${_escapeHtml(tx.category)}</span></td>
        <td class="amount ${amtClass}" style="white-space:nowrap">${sign}${Charts.formatCurrency(tx.amount)}</td>
        <td><span class="badge ${isIncome ? 'badge-green' : 'badge-red'}">${isIncome ? '↑ Thu' : '↓ Chi'}</span></td>
      </tr>
    `;
  }).join('');

  window._openTxDrilldown = (txId) => {
    const tx = State.transactions.find(t => t.id === txId);
    if (tx) openDrilldown({ title: tx.description, transactions: [tx] });
  };
}

// ─── Render Currency Cards ────────────────────────────────
function renderCurrencyCards() {
  const operating = Engine.filterTransactions(State.transactions);
  const byCurrency = Engine.pivotByCurrency(operating);
  const container = document.getElementById('currency-cards');
  if (!container) return;

  container.innerHTML = byCurrency.map(cur => `
    <div class="currency-card" onclick="window._openCurrencyDrilldown('${cur.currency}')">
      <div class="currency-flag">${cur.flag}</div>
      <div class="currency-info">
        <div class="currency-code">${cur.currency}</div>
        <div class="currency-name">${cur.name}</div>
      </div>
      <div class="currency-amount">
        <div class="currency-value ${cur.netUSD >= 0 ? 'text-profit' : 'text-loss'}">${Charts.formatCurrency(cur.netUSD, 'USD', true)}</div>
        <div class="currency-usd">${cur.count} giao dịch</div>
      </div>
    </div>
  `).join('');

  window._openCurrencyDrilldown = (currency) => {
    const txs = Engine.filterTransactions(State.transactions).filter(t => t.currency === currency);
    openDrilldown({ title: `Giao dịch ${currency}`, transactions: txs });
  };
}

// ─── Render Optimizer ─────────────────────────────────────
function renderOptimizer() {
  if (!State.optimizationData) return;

  const { cashback, subscriptions, totalAnnualOpportunity } = State.optimizationData;
  const container = document.getElementById('optimizer-container');
  if (!container) return;

  container.innerHTML = `
    <div class="alert alert-success mb-4">
      <span class="alert-icon">💡</span>
      <div>
        <div class="alert-title">Cơ hội tối ưu hóa tổng cộng</div>
        <div class="alert-body">Ước tính tiết kiệm <strong>${Charts.formatCurrency(totalAnnualOpportunity)}/năm</strong> thông qua tối ưu hóa thẻ tín dụng và cắt giảm SaaS không cần thiết</div>
      </div>
    </div>

    <div class="section-title mb-4">💳 Tối ưu hóa cashback thẻ tín dụng</div>
    <div class="optimizer-section mb-6">
      ${cashback.recommendations.slice(0, 5).map(rec => `
        <div class="optimizer-card">
          <div class="optimizer-icon" style="background:rgba(0,212,255,0.1);border:1px solid rgba(0,212,255,0.2)">${rec.card.icon}</div>
          <div class="optimizer-content">
            <div class="optimizer-title">Chuyển chi tiêu ${_escapeHtml(rec.category)} → ${_escapeHtml(rec.card.name)}</div>
            <div class="optimizer-detail">Tỷ lệ cashback ${rec.card.categories[rec.category] ? (rec.card.categories[rec.category] * 100).toFixed(0) : (rec.card.categories['default'] * 100).toFixed(0)}% cho danh mục này – hiện tại ${(rec.currentRate * 100).toFixed(0)}%</div>
          </div>
          <div class="optimizer-saving">
            <div class="optimizer-saving-value">${Charts.formatCurrency(rec.savings)}</div>
            <div class="optimizer-saving-label">tiết kiệm/tháng</div>
          </div>
        </div>
      `).join('')}
    </div>

    <div class="section-title mb-4">🔍 SaaS cần xem xét (${subscriptions.length} dịch vụ định kỳ)</div>
    <div class="optimizer-section">
      ${subscriptions.slice(0, 6).map(sub => `
        <div class="optimizer-card">
          <div class="optimizer-icon" style="background:var(--warning-dim);border:1px solid rgba(255,184,77,0.3)">📦</div>
          <div class="optimizer-content">
            <div class="optimizer-title">${_escapeHtml(sub.description)}</div>
            <div class="optimizer-detail">${_escapeHtml(sub.suggestion)}</div>
          </div>
          <div class="optimizer-saving">
            <div class="optimizer-saving-value text-amber">${Charts.formatCurrency(sub.potentialAnnualSaving)}</div>
            <div class="optimizer-saving-label">tiết kiệm/năm nếu hủy</div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

// ─── Render Recurring Report ──────────────────────────────
function renderRecurring() {
  const container = document.getElementById('recurring-container');
  if (!container || !State.recurring.length) return;

  container.innerHTML = `
    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Dịch vụ</th>
            <th>Danh mục</th>
            <th>Tần suất</th>
            <th class="text-right">Số tiền</th>
            <th class="text-right">Tổng đã chi</th>
            <th>Lần gần nhất</th>
          </tr>
        </thead>
        <tbody>
          ${State.recurring.map(r => `
            <tr class="clickable" onclick="window._openRecDrilldown('${_escapeHtml(r.description)}')">
              <td style="font-weight:600">${_escapeHtml(r.description)}</td>
              <td><span class="badge badge-cyan" style="font-size:10px">${_escapeHtml(r.category)}</span></td>
              <td><span class="badge badge-gray">${r.frequency === 'monthly' ? 'Hàng tháng' : r.frequency === 'weekly' ? 'Hàng tuần' : r.frequency === 'quarterly' ? 'Hàng quý' : 'Hàng năm'}</span></td>
              <td class="amount debit text-right">${Charts.formatCurrency(r.amount)}</td>
              <td class="amount debit text-right">${Charts.formatCurrency(r.totalSpent)}</td>
              <td style="font-family:var(--font-mono);font-size:12px">${r.lastDate?.toISOString().split('T')[0] || '–'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  window._openRecDrilldown = (desc) => {
    const txs = State.transactions.filter(t =>
      t.description.toLowerCase() === desc.toLowerCase() && t.type === 'expense'
    );
    openDrilldown({ title: `Chi tiết: ${desc}`, transactions: txs });
  };
}

// ─── Open Drill-down ──────────────────────────────────────
function openDrilldown(ctx) {
  showView('drilldown');
  Drilldown.open(ctx);
}

// ─── Populate Filters ─────────────────────────────────────
function populateFilters() {
  const operating = Engine.filterTransactions(State.transactions);
  const categories = [...new Set(operating.map(t => t.category))].sort();

  const catSelect = document.getElementById('filter-category');
  if (catSelect) {
    catSelect.innerHTML = `<option value="all">Tất cả danh mục</option>` +
      categories.map(c => `<option value="${_escapeHtml(c)}">${_escapeHtml(c)}</option>`).join('');
  }
}

// ─── Apply Filters ────────────────────────────────────────
function applyFilters() {
  const filtered = Engine.filterTransactions(State.transactions, State.filters);
  const period   = State.filters.period;

  State.timeSeries  = Engine.calcGrowthRates(Engine.pivotByTime(filtered, period));
  State.categoryData = Engine.getOutflowBreakdown(filtered);
  State.kpis        = Engine.calcKPIs(filtered);
  State.alerts      = Alerts.getAllAlerts(filtered, State.timeSeries);

  renderDashboard();
}

// ─── Pivot Report View ────────────────────────────────────
function renderPivotReport() {
  const period = State.filters.period;
  const operating = Engine.filterTransactions(State.transactions, State.filters);
  const { categories, periods, data } = Engine.pivotCategoryTime(operating, period);

  const container = document.getElementById('pivot-container');
  if (!container) return;

  if (!categories.length || !periods.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-title">Chưa có dữ liệu</div>
        <div class="empty-state-sub">Vui lòng tải dữ liệu tài chính trước</div>
      </div>
    `;
    return;
  }

  const periodLabels = periods.map(p => Engine.formatPeriodLabel(p, period));

  container.innerHTML = `
    <div class="table-wrapper" style="overflow-x:auto;max-height:600px">
      <table class="pivot-table">
        <thead>
          <tr>
            <th>Danh mục</th>
            ${periodLabels.map(l => `<th>${_escapeHtml(l)}</th>`).join('')}
            <th>Tổng</th>
          </tr>
        </thead>
        <tbody>
          ${categories.map(cat => {
            const catData = data[cat] || {};
            const catIncomeTotal = periods.reduce((s, p) => s + (catData[p]?.income || 0), 0);
            const catExpenseTotal = periods.reduce((s, p) => s + (catData[p]?.expense || 0), 0);
            const isIncomeCat = catIncomeTotal > catExpenseTotal;
            const total = isIncomeCat ? catIncomeTotal : catExpenseTotal;
            const amtClass = isIncomeCat ? 'text-profit' : 'text-loss';

            return `
              <tr>
                <td style="font-weight:600">
                  ${_escapeHtml(cat)} 
                  <span class="badge ${isIncomeCat ? 'badge-green' : 'badge-red'}" style="font-size:9px;padding:2px 4px;margin-left:6px">
                    ${isIncomeCat ? 'Thu' : 'Chi'}
                  </span>
                </td>
                ${periods.map(p => {
                  const val = isIncomeCat ? (catData[p]?.income || 0) : (catData[p]?.expense || 0);
                  return `<td class="clickable-cell ${amtClass}" onclick="window._openPivotDrilldown('${_escapeHtml(cat)}', '${p}')">${val > 0 ? Charts.formatCurrency(val, 'USD', true) : '–'}</td>`;
                }).join('')}
                <td style="font-weight:700" class="${amtClass}">${Charts.formatCurrency(total, 'USD', true)}</td>
              </tr>
            `;
          }).join('')}
          
          <tr class="total-row" style="border-top:2px solid var(--border-default)">
            <td style="font-weight:700">TỔNG THU (INFLOW)</td>
            ${periods.map(p => {
              const colTotal = categories.reduce((s, cat) => s + (data[cat]?.[p]?.income || 0), 0);
              return `<td class="text-profit" style="font-weight:600">${colTotal > 0 ? Charts.formatCurrency(colTotal, 'USD', true) : '–'}</td>`;
            }).join('')}
            <td class="text-profit" style="font-weight:700">
              ${Charts.formatCurrency(categories.reduce((s, cat) => s + periods.reduce((ss, p) => ss + (data[cat]?.[p]?.income || 0), 0), 0), 'USD', true)}
            </td>
          </tr>
          
          <tr class="total-row">
            <td style="font-weight:700">TỔNG CHI (OUTFLOW)</td>
            ${periods.map(p => {
              const colTotal = categories.reduce((s, cat) => s + (data[cat]?.[p]?.expense || 0), 0);
              return `<td class="text-loss" style="font-weight:600">${colTotal > 0 ? Charts.formatCurrency(colTotal, 'USD', true) : '–'}</td>`;
            }).join('')}
            <td class="text-loss" style="font-weight:700">
              ${Charts.formatCurrency(categories.reduce((s, cat) => s + periods.reduce((ss, p) => ss + (data[cat]?.[p]?.expense || 0), 0), 0), 'USD', true)}
            </td>
          </tr>
          
          <tr class="total-row" style="background:var(--bg-glass-hover); border-top:1.5px solid var(--border-default)">
            <td style="font-weight:700">DÒNG TIỀN RÒNG (NET)</td>
            ${periods.map(p => {
              const colIncome = categories.reduce((s, cat) => s + (data[cat]?.[p]?.income || 0), 0);
              const colExpense = categories.reduce((s, cat) => s + (data[cat]?.[p]?.expense || 0), 0);
              const net = colIncome - colExpense;
              return `<td class="${net >= 0 ? 'text-profit' : 'text-loss'}" style="font-weight:700">${net >= 0 ? '+' : ''}${Charts.formatCurrency(net, 'USD', true)}</td>`;
            }).join('')}
            <td class="${categories.reduce((s, cat) => s + periods.reduce((ss, p) => ss + ((data[cat]?.[p]?.income || 0) - (data[cat]?.[p]?.expense || 0)), 0), 0) >= 0 ? 'text-profit' : 'text-loss'}" style="font-weight:700">
              ${Charts.formatCurrency(categories.reduce((s, cat) => s + periods.reduce((ss, p) => ss + ((data[cat]?.[p]?.income || 0) - (data[cat]?.[p]?.expense || 0)), 0), 0), 'USD', true)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  `;

  window._openPivotDrilldown = (cat, periodKey) => {
    const txs = operating.filter(t => t.category === cat && Engine.getTimeKey(t.date, period) === periodKey);
    openDrilldown({
      title: `${cat}`,
      period: Engine.formatPeriodLabel(periodKey, period),
      transactions: txs
    });
  };
}

// ─── Update User Card ──────────────────────────────────────
function updateUserCard() {
  const info = Auth.getUserInfo();
  if (!info) return;

  const nameEl = document.getElementById('user-name');
  const statusEl = document.getElementById('user-status');
  const avatarEl = document.getElementById('user-avatar');

  if (nameEl) nameEl.textContent = info.name || 'Người dùng';
  if (statusEl) statusEl.textContent = Auth.isDemoMode() ? 'Demo Mode' : 'Đã kết nối';
  if (avatarEl) avatarEl.textContent = (info.name || 'U').charAt(0).toUpperCase();
}

// ─── Utility ──────────────────────────────────────────────
function _sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function _escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── Render Accounts ──────────────────────────────────────
function renderAccounts() {
  const container = document.getElementById('accounts-container');
  if (!container) return;

  const accounts = Engine.pivotByAccount(State.transactions);
  if (!accounts.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">🏦</div>
        <div class="empty-state-title">Chưa có dữ liệu</div>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Tài khoản</th>
            <th>Loại</th>
            <th>Tiền tệ</th>
            <th class="text-right">Tổng thu (bản tệ)</th>
            <th class="text-right">Tổng chi (bản tệ)</th>
            <th class="text-right">Ròng (bản tệ)</th>
            <th class="text-right">Ròng (USD)</th>
            <th class="text-center">Số giao dịch</th>
          </tr>
        </thead>
        <tbody>
          ${accounts.map(acc => {
            const accCurrency = acc.currency;
            const icon = acc.accountType === 'credit_card' ? '💳' : '🏦';
            const typeLabel = acc.accountType === 'credit_card' ? 'Thẻ tín dụng' : 'Tài khoản thanh toán';
            const netUSD = Engine.toUSD(acc.net, accCurrency);
            
            return `
              <tr class="clickable" onclick="window._openAccountDrilldown('${acc.fileId}')">
                <td style="font-weight:600">${icon} ${acc.name.replace(/\.csv$/i, '').replace(/_/g, ' ')}</td>
                <td>${typeLabel}</td>
                <td style="font-family:var(--font-mono)">${accCurrency}</td>
                <td class="amount credit text-right">${Charts.formatCurrency(acc.income, accCurrency)}</td>
                <td class="amount debit text-right">${Charts.formatCurrency(acc.expense, accCurrency)}</td>
                <td class="amount ${acc.net >= 0 ? 'credit' : 'debit'} text-right">${acc.net >= 0 ? '+' : ''}${Charts.formatCurrency(acc.net, accCurrency)}</td>
                <td class="amount ${netUSD >= 0 ? 'credit' : 'debit'} text-right" style="font-weight:600">${netUSD >= 0 ? '+' : ''}${Charts.formatCurrency(netUSD, 'USD')}</td>
                <td class="text-center">${acc.count}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;

  window._openAccountDrilldown = (fileId) => {
    const acc = accounts.find(a => a.fileId === fileId);
    if (acc) {
      openDrilldown({
        title: `Tài khoản: ${acc.name.replace(/\.csv$/i, '').replace(/_/g, ' ')}`,
        transactions: acc.transactions
      });
    }
  };
}

// ─── CSV Row Highlight Preview Modal ──────────────────────
function showCSVPreview(fileId, fileName, highlightRowIndex) {
  const file = State.files.find(f => f.id === fileId);
  const csvContent = file ? (file.content || file._normalizedContent) : null;
  if (!csvContent) {
    showToast('Không tìm thấy nội dung file để hiển thị', 'error');
    return;
  }

  const overlay = document.getElementById('csv-preview-overlay');
  const titleEl = document.getElementById('csv-preview-title');
  const subtitleEl = document.getElementById('csv-preview-subtitle');
  const container = document.getElementById('csv-preview-table-container');
  const footerInfo = document.getElementById('csv-preview-footer-info');

  if (!overlay || !container) return;

  // Split content into lines and columns
  const lines = csvContent.split('\n').filter(line => line.trim() !== '');
  if (!lines.length) return;

  titleEl.textContent = `Xem nguồn: ${fileName}`;
  subtitleEl.textContent = `Đang định vị dòng số ${highlightRowIndex} trong sao kê thô`;

  const headers = parseCSVLine(lines[0]);
  const rows = lines.slice(1).map((line, idx) => ({
    index: idx + 2, // 1-indexed header is 1, data starts at 2
    cells: parseCSVLine(line)
  }));

  container.innerHTML = `
    <table class="csv-preview-table">
      <thead>
        <tr>
          <th class="csv-row-num">#</th>
          ${headers.map(h => `<th>${_escapeHtml(h)}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${rows.map(row => {
          const isHighlighted = row.index === highlightRowIndex;
          const rowClass = isHighlighted ? 'class="highlighted-row"' : '';
          return `
            <tr ${rowClass} data-row-num="${row.index}">
              <td class="csv-row-num">${row.index}</td>
              ${row.cells.map(c => `<td>${_escapeHtml(c)}</td>`).join('')}
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;

  overlay.classList.add('open');

  // Smooth scroll to the highlighted row
  setTimeout(() => {
    const targetRow = container.querySelector(`tr[data-row-num="${highlightRowIndex}"]`);
    if (targetRow) {
      targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 150);

  footerInfo.textContent = `Tệp: ${fileName} | Tổng số dòng: ${lines.length}`;
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
}

// ─── Event Listeners ──────────────────────────────────────
function initEventListeners() {
  // Auth buttons
  document.getElementById('btn-demo')?.addEventListener('click', startDemoMode);
  document.getElementById('btn-google-signin')?.addEventListener('click', async () => {
    try {
      await Auth.signIn();
      showView('setup');
    } catch (err) {
      showToast('Đăng nhập thất bại: ' + err.message, 'error');
    }
  });

  // Logout
  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    await Auth.signOut();
    showView('auth');
  });

  // Nav items
  document.querySelectorAll('[data-view]').forEach(item => {
    item.addEventListener('click', () => {
      const view = item.dataset.view;
      if (view === 'drilldown') return;
      showView(view);
      if (view === 'optimizer') { renderOptimizer(); }
      if (view === 'recurring') { renderRecurring(); }
      if (view === 'pivot')     { renderPivotReport(); }
      if (view === 'accounts')  { renderAccounts(); }
    });
  });

  // Drill-down back
  Drilldown.setOnBack(() => showView('dashboard'));

  // CSV Preview Close Event Listeners
  document.getElementById('csv-preview-close')?.addEventListener('click', () => {
    document.getElementById('csv-preview-overlay')?.classList.remove('open');
  });
  document.getElementById('csv-preview-close-btn')?.addEventListener('click', () => {
    document.getElementById('csv-preview-overlay')?.classList.remove('open');
  });
  document.getElementById('csv-preview-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'csv-preview-overlay') {
      document.getElementById('csv-preview-overlay')?.classList.remove('open');
    }
  });

  // Filter period
  document.getElementById('filter-period')?.addEventListener('change', (e) => {
    State.filters.period = e.target.value;
    applyFilters();
  });

  // Filter type
  document.getElementById('filter-type')?.addEventListener('change', (e) => {
    State.filters.type = e.target.value;
    applyFilters();
  });

  // Filter category
  document.getElementById('filter-category')?.addEventListener('change', (e) => {
    State.filters.category = e.target.value;
    applyFilters();
  });

  // Filter dates
  document.getElementById('filter-date-from')?.addEventListener('change', (e) => {
    State.filters.dateFrom = e.target.value;
    applyFilters();
  });
  document.getElementById('filter-date-to')?.addEventListener('change', (e) => {
    State.filters.dateTo = e.target.value;
    applyFilters();
  });

  // Toggle internal
  document.getElementById('filter-internal')?.addEventListener('change', (e) => {
    State.filters.includeInternal = e.target.checked;
    applyFilters();
  });

  // Drive folder setup
  document.getElementById('btn-start-scan')?.addEventListener('click', async () => {
    const folderId = document.getElementById('folder-id-input')?.value.trim();
    if (!folderId) {
      showToast('Vui lòng nhập Folder ID', 'warning');
      return;
    }

    showView('processing');
    updateStep('scan', 'running', 'Đang quét Drive...');
    setProgress(10, '10%');

    try {
      const files = await Scanner.deepScan(folderId);
      updateStep('scan', 'done', `${files.length} file`);
      updateStep('dedup', 'running');
      setProgress(40, '40%');

      const contentsMap = await Scanner.downloadAllFiles(files);
      const { unique, duplicates } = await Scanner.deduplicateFiles(files, contentsMap);

      if (duplicates.length) {
        await Scanner.trashDuplicates(duplicates);
        showToast(`Đã xóa ${duplicates.length} file trùng lặp`, 'warning');
      }

      updateStep('dedup', 'done', `${duplicates.length} trùng lặp`);
      setProgress(58, '58%');

      await processFiles(unique, contentsMap);
    } catch (err) {
      updateStep('scan', 'error', err.message);
      showToast('Lỗi: ' + err.message, 'error');
    }
  });

  // Local file upload
  document.getElementById('local-file-input')?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    showView('processing');
    updateStep('scan', 'running', `Đang đọc ${files.length} file...`);
    setProgress(10, '10%');

    try {
      const { unique, duplicates, contentsMap } = await Scanner.scanDemo(files);

      if (duplicates.length) {
        showToast(`Phát hiện ${duplicates.length} file trùng lặp – đã bỏ qua`, 'warning');
      }

      const fileContentsMap = new Map();
      for (const f of unique) {
        fileContentsMap.set(f.id, contentsMap.get(f.id) || '');
      }

      await processFiles(unique, fileContentsMap);
    } catch (err) {
      showToast('Lỗi đọc file: ' + err.message, 'error');
    }
  });

  // Upload zone drag & drop
  const uploadZone = document.getElementById('upload-zone');
  if (uploadZone) {
    uploadZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadZone.classList.add('drag-over');
    });
    uploadZone.addEventListener('dragleave', () => {
      uploadZone.classList.remove('drag-over');
    });
    uploadZone.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadZone.classList.remove('drag-over');
      const files = Array.from(e.dataTransfer.files).filter(f => f.name.endsWith('.csv'));
      if (files.length) {
        const input = document.getElementById('local-file-input');
        if (input) {
          const dt = new DataTransfer();
          files.forEach(f => dt.items.add(f));
          input.files = dt.files;
          input.dispatchEvent(new Event('change'));
        }
      }
    });
  }

  // Search topbar
  document.getElementById('topbar-search')?.addEventListener('input', (e) => {
    State.filters.search = e.target.value;
    if (State.currentView === 'dashboard') {
      renderRecentTransactions();
    }
  });
}

// ─── Initialize App ───────────────────────────────────────
async function init() {
  Auth.init();
  initEventListeners();

  window._openSourceFile = (link, rowIndex, fileId, fileName) => {
    const file = State.files.find(f => f.id === fileId);
    if (file && (file.content || file._normalizedContent)) {
      showCSVPreview(fileId, fileName, rowIndex);
    } else if (link) {
      window.open(link, '_blank');
    } else {
      showToast(`Dòng dữ liệu #${rowIndex} – không tìm thấy file nguồn để xem chi tiết`, 'info');
    }
  };

  showView('auth');
}

document.addEventListener('DOMContentLoaded', init);
