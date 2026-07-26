/**
 * FinSight Drive – Reconciliation Engine
 * Internal transfer detection & cost accuracy assurance
 */

const Reconciler = (() => {

  // ─── Apply Reconciliation Rules ───────────────────────
  function reconcile(transactions) {
    const result = transactions.map(tx => ({ ...tx }));

    // Rule 1: Flag Chase card payments from checking as internal
    result.forEach(tx => {
      if (
        tx.accountType === 'checking' &&
        tx.isDebit &&
        /PAYMENT TO CHASE CARD/i.test(tx.rawDescription || '')
      ) {
        tx.isInternal = true;
        tx.type = 'internal';
        tx.category = 'Luân chuyển nội bộ';
        tx.tag = 'internal_transfer';
      }
    });

    // Rule 2: Auto-match checking→credit_card payment pairs
    // (same amount within 3 days)
    _matchTransferPairs(result);

    // Rule 3: Categorize remaining unknowns
    result.forEach(tx => {
      if (tx.category === 'Khác' || !tx.category) {
        tx.category = _inferCategory(tx);
      }
    });

    return result;
  }

  function _matchTransferPairs(transactions) {
    const checkingDebits = transactions.filter(
      tx => tx.accountType === 'checking' && tx.isDebit && !tx.isInternal
    );
    const ccCredits = transactions.filter(
      tx => tx.accountType === 'credit_card' && tx.isCredit && !tx.isInternal
    );

    checkingDebits.forEach(debit => {
      const match = ccCredits.find(credit => {
        const daysDiff = Math.abs(debit.date - credit.date) / (1000 * 60 * 60 * 24);
        return Math.abs(debit.amount - credit.amount) < 0.01 && daysDiff <= 3;
      });

      if (match && !match._matched) {
        debit.isInternal = true;
        debit.type = 'internal';
        debit.category = 'Luân chuyển nội bộ';
        debit.tag = 'internal_transfer';
        debit._matchedWith = match.id;

        match._matched = true;
        match.isInternal = true;
        match.type = 'internal';
        match.category = 'Luân chuyển nội bộ';
        match.tag = 'internal_transfer';
        match._matchedWith = debit.id;
      }
    });
  }

  function _inferCategory(tx) {
    const desc = (tx.rawDescription || tx.description || '').toLowerCase();
    if (/salary|payroll|direct deposit/i.test(desc)) return 'Lương';
    if (/wayfair|shopify|amazon|ebay/i.test(desc)) return 'Doanh thu E-commerce';
    if (/fedex|ups|usps|dhl|shipping|freight/i.test(desc)) return 'Chi phí Vận chuyển/Logistics';
    if (/google|facebook|meta|tiktok|ads/i.test(desc)) return 'Quảng cáo';
    if (/aws|microsoft|slack|zoom|saas|software/i.test(desc)) return 'Phần mềm (SaaS)';
    if (/interest|fee|charge/i.test(desc)) return 'Phí & Lãi vay';
    if (/insurance/i.test(desc)) return 'Bảo hiểm';
    if (/rent|lease|office/i.test(desc)) return 'Văn phòng';
    if (/electricity|water|gas|utility/i.test(desc)) return 'Tiện ích';
    if (/medical|pharmacy|health/i.test(desc)) return 'Sức khỏe';
    if (/hotel|flight|travel|airbnb/i.test(desc)) return 'Đi lại';
    if (/restaurant|food|coffee/i.test(desc)) return 'Ăn uống';
    return 'Khác';
  }

  // ─── Generate Reconciliation Summary ─────────────────
  function getSummary(transactions) {
    const operating = transactions.filter(tx => !tx.isInternal);
    const internal  = transactions.filter(tx => tx.isInternal);

    const income  = operating.filter(tx => tx.type === 'income');
    const expense = operating.filter(tx => tx.type === 'expense');

    const totalIncome  = income.reduce((s, tx) => s + tx.amount, 0);
    const totalExpense = expense.reduce((s, tx) => s + tx.amount, 0);
    const netFlow      = totalIncome - totalExpense;
    const totalInternal = internal.reduce((s, tx) => s + tx.amount, 0);

    return {
      totalTransactions: transactions.length,
      operatingTransactions: operating.length,
      internalTransactions: internal.length,
      totalIncome,
      totalExpense,
      netFlow,
      totalInternal,
      isProfitable: netFlow > 0
    };
  }

  // ─── Validate Data Integrity ──────────────────────────
  function validateIntegrity(transactions) {
    const issues = [];

    transactions.forEach(tx => {
      if (!tx.date || isNaN(tx.date.getTime())) {
        issues.push({ txId: tx.id, issue: 'Invalid date', data: tx.dateStr });
      }
      if (typeof tx.amount !== 'number' || isNaN(tx.amount)) {
        issues.push({ txId: tx.id, issue: 'Invalid amount', data: tx.rawAmount });
      }
      if (tx.amount !== Math.round(tx.amount * 100) / 100) {
        issues.push({ txId: tx.id, issue: 'Precision warning', data: tx.amount });
      }
    });

    return {
      valid: issues.length === 0,
      issues,
      integrity: Math.round((1 - issues.length / Math.max(transactions.length, 1)) * 10000) / 100
    };
  }

  return {
    reconcile,
    getSummary,
    validateIntegrity
  };
})();

export default Reconciler;
