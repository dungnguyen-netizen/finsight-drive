/**
 * FinSight Drive – Drill-down Module
 * Deep transaction detail view with source linking
 */

import Charts from './charts.js';

const Drilldown = (() => {

  let _currentContext = null;
  let _onBack = null;

  function setOnBack(fn) { _onBack = fn; }

  // ─── Open Drill-down ──────────────────────────────────
  function open(context) {
    /**
     * context: {
     *   title: string,
     *   category?: string,
     *   period?: string,
     *   account?: string,
     *   transactions: Transaction[]
     * }
     */
    _currentContext = context;
    _render(context);
  }

  function _render(ctx) {
    const transactions = ctx.transactions || [];

    const income  = transactions.filter(t => t.type === 'income');
    const expense = transactions.filter(t => t.type === 'expense');
    const internal = transactions.filter(t => t.isInternal);

    const totalIncome  = income.reduce((s, t)  => s + t.amount, 0);
    const totalExpense = expense.reduce((s, t) => s + t.amount, 0);

    const container = document.getElementById('drilldown-container');
    if (!container) return;

    container.innerHTML = `
      <div class="drilldown-header">
        <button class="drilldown-back" onclick="window._drilldownBack()">
          ← Quay lại
        </button>
        <div class="drilldown-crumb">
          <span>Dashboard</span>
          <span class="separator">›</span>
          <span class="current">${_escapeHtml(ctx.title)}</span>
          ${ctx.period ? `<span class="separator">›</span><span>${_escapeHtml(ctx.period)}</span>` : ''}
        </div>
      </div>

      <div class="drilldown-stats">
        <div class="drilldown-stat">
          <div class="drilldown-stat-value text-profit">${Charts.formatCurrency(totalIncome)}</div>
          <div class="drilldown-stat-label">Tổng thu</div>
        </div>
        <div class="drilldown-stat">
          <div class="drilldown-stat-value text-loss">${Charts.formatCurrency(totalExpense)}</div>
          <div class="drilldown-stat-label">Tổng chi</div>
        </div>
        <div class="drilldown-stat">
          <div class="drilldown-stat-value ${totalIncome - totalExpense >= 0 ? 'text-profit' : 'text-loss'}">${Charts.formatCurrency(Math.abs(totalIncome - totalExpense))}</div>
          <div class="drilldown-stat-label">Dòng tiền ròng</div>
        </div>
        <div class="drilldown-stat">
          <div class="drilldown-stat-value text-accent">${transactions.length}</div>
          <div class="drilldown-stat-label">Số giao dịch</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">📋 Chi tiết giao dịch</span>
          <div class="flex gap-2">
            <div class="input-with-icon" style="width:220px">
              <span class="input-icon">🔍</span>
              <input type="text" class="input" id="drilldown-search" placeholder="Tìm kiếm..." oninput="window._drilldownSearch(this.value)">
            </div>
            <button class="btn btn-secondary btn-sm" onclick="window._drilldownExport()">📥 Export</button>
          </div>
        </div>
        <div class="table-wrapper" style="max-height:520px;overflow-y:auto;">
          <table class="data-table" id="drilldown-table">
            <thead>
              <tr>
                <th>Ngày</th>
                <th>Mô tả</th>
                <th>Danh mục</th>
                <th>Tài khoản</th>
                <th class="text-right">Số tiền</th>
                <th>Loại</th>
                <th>Nguồn</th>
              </tr>
            </thead>
            <tbody id="drilldown-tbody">
              ${_renderRows(transactions)}
            </tbody>
          </table>
        </div>
        <div class="card-footer flex justify-between items-center">
          <span class="text-sm text-muted">${transactions.length} giao dịch${internal.length ? ` (${internal.length} luân chuyển nội bộ ẩn trong tổng chi)` : ''}</span>
          <div class="pagination" id="drilldown-pagination"></div>
        </div>
      </div>
    `;

    // Global callbacks
    window._drilldownBack = () => {
      if (_onBack) _onBack();
    };

    window._drilldownSearch = (q) => {
      const tbody = document.getElementById('drilldown-tbody');
      if (!tbody) return;
      const filtered = transactions.filter(t =>
        t.description.toLowerCase().includes(q.toLowerCase()) ||
        t.rawDescription?.toLowerCase().includes(q.toLowerCase()) ||
        t.category.toLowerCase().includes(q.toLowerCase())
      );
      tbody.innerHTML = _renderRows(filtered);
    };

    window._drilldownExport = () => {
      _exportCSV(transactions, ctx.title);
    };

    window._openSourceFile = (link, rowIndex) => {
      if (link) {
        window.open(link, '_blank');
      } else {
        _showToast(`Dòng dữ liệu #${rowIndex} – Demo Mode: không có file nguồn`, 'info');
      }
    };
  }

  function _renderRows(transactions) {
    if (!transactions.length) {
      return `<tr><td colspan="7" class="text-center text-muted" style="padding:40px">Không có dữ liệu</td></tr>`;
    }

    return transactions.map(tx => {
      const isInternal = tx.isInternal;
      const isIncome   = tx.type === 'income';
      const amtClass   = isInternal ? '' : (isIncome ? 'credit' : 'debit');
      const sign       = isIncome ? '+' : (isInternal ? '↔' : '-');
      const typeLabel  = isInternal
        ? '<span class="badge badge-gray">Nội bộ</span>'
        : (isIncome
          ? '<span class="badge badge-green">Thu</span>'
          : '<span class="badge badge-red">Chi</span>');

      const sourceBtn = tx.fileWebViewLink || tx.rowIndex
        ? `<button class="source-link" onclick="window._openSourceFile('${tx.fileWebViewLink || ''}', ${tx.rowIndex || 0}, '${tx.fileId || ''}', '${tx.fileName || ''}')">
            📎 Xem nguồn
           </button>`
        : '<span class="text-muted text-xs">Demo</span>';

      const accountName = (tx.fileName || '').replace(/\.csv$/i, '').replace(/_/g, ' ');
      const accountIcon = tx.accountType === 'credit_card' ? '💳' : '🏦';

      return `
        <tr class="${isInternal ? 'internal-transfer' : ''}">
          <td style="white-space:nowrap;font-family:var(--font-mono);font-size:12px">${tx.dateStr}</td>
          <td>
            <div style="font-weight:600;font-size:13px;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${_escapeHtml(tx.rawDescription || tx.description)}">
              ${_escapeHtml(tx.description)}
            </div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
              ${_escapeHtml(tx.rawDescription || '')}
            </div>
          </td>
          <td><span class="badge badge-cyan" style="font-size:10px">${_escapeHtml(tx.category)}</span></td>
          <td style="font-size:12px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            ${accountIcon} ${_escapeHtml(accountName)}
          </td>
          <td class="amount ${amtClass}" style="white-space:nowrap">${sign}${Charts.formatCurrency(tx.amount)}</td>
          <td>${typeLabel}</td>
          <td>${sourceBtn}</td>
        </tr>
      `;
    }).join('');
  }

  // ─── Export CSV ───────────────────────────────────────
  function _exportCSV(transactions, title) {
    const headers = ['Ngày', 'Mô tả', 'Mô tả gốc', 'Danh mục', 'Tài khoản', 'Số tiền', 'Loại', 'File nguồn'];
    const rows = transactions.map(tx => [
      tx.dateStr,
      tx.description,
      tx.rawDescription || '',
      tx.category,
      tx.fileName || '',
      (tx.type === 'income' ? '' : '-') + tx.amount.toFixed(2),
      tx.isInternal ? 'Nội bộ' : (tx.type === 'income' ? 'Thu' : 'Chi'),
      tx.fileWebViewLink || ''
    ]);

    const csv = [headers, ...rows]
      .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `finsight_${title.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ─── Escape HTML ──────────────────────────────────────
  function _escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _showToast(msg, type = 'info') {
    if (window.App && window.App.showToast) {
      window.App.showToast(msg, type);
    }
  }

  return { open, setOnBack };
})();

export default Drilldown;
