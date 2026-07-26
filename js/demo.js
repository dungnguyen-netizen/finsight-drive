/**
 * FinSight Drive – Demo Mode
 * Generates realistic 6-month sample data (Chase Bank format)
 * with multi-currency (USD, VND, CAD) and correct raw descriptors.
 */
import Parser from './parser.js';

const Demo = (() => {

  let _cachedDemoTx = null;

  function rnd(min, max) {
    return Math.round((Math.random() * (max - min) + min) * 100) / 100;
  }

  function addDays(date, days) {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
  }

  function randomDate(startDate, endDate) {
    const ms = endDate - startDate;
    return new Date(startDate.getTime() + Math.random() * ms);
  }

  function clearCache() {
    _cachedDemoTx = null;
  }

  function generateTransactions() {
    if (_cachedDemoTx) return _cachedDemoTx;

    const now  = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const transactions = [];
    let idCounter = 0;

    // ─── Generate income per month ────────────────────
    for (let m = 0; m < 6; m++) {
      const monthStart = new Date(start.getFullYear(), start.getMonth() + m, 1);
      const monthEnd   = new Date(start.getFullYear(), start.getMonth() + m + 1, 0);

      // --- USD checking incomes
      const usdIncomes = [
        { name: 'Shopify', category: 'Doanh thu E-commerce', tag: 'ecommerce', min: 8000, max: 15000 },
        { name: 'Amazon', category: 'Doanh thu E-commerce', tag: 'ecommerce', min: 5000, max: 12000 },
        { name: 'PayPal', category: 'Bộ xử lý thanh toán', tag: 'payment_processor', min: 2000, max: 5000 }
      ];
      for (const vendor of usdIncomes) {
        const count = Math.floor(Math.random() * 2) + 1;
        for (let c = 0; c < count; c++) {
          const date = randomDate(monthStart, monthEnd);
          const amount = rnd(vendor.min, vendor.max);
          transactions.push({
            id: `demo_${idCounter++}`,
            fileId: 'demo_checking_usd',
            fileName: 'Chase_Checking_Business_USD.csv',
            fileWebViewLink: null,
            rowIndex: 0,
            date,
            dateStr: date.toISOString().split('T')[0],
            description: vendor.name,
            rawDescription: `ORIG CO NAME:${vendor.name.toUpperCase()} ORIG ID:USD9876 DESC DATE:${date.toLocaleDateString('en-US')}`,
            category: vendor.category,
            chaseCategory: '',
            tag: vendor.tag,
            amount,
            rawAmount: amount,
            currency: 'USD',
            type: 'income',
            isInternal: false,
            isDebit: false,
            isCredit: true,
            accountType: 'checking',
            source: 'chase_chk'
          });
        }
      }

      // --- VND checking incomes (Vietnam - VND)
      const vndIncomes = [
        { name: 'Wayfair', category: 'Doanh thu E-commerce', tag: 'ecommerce', min: 150000000, max: 450000000 }, // ~6000 to ~18000 USD
        { name: 'Shopify', category: 'Doanh thu E-commerce', tag: 'ecommerce', min: 80000000, max: 200000000 }
      ];
      for (const vendor of vndIncomes) {
        const count = Math.floor(Math.random() * 2) + 1;
        for (let c = 0; c < count; c++) {
          const date = randomDate(monthStart, monthEnd);
          const amount = Math.round(rnd(vendor.min, vendor.max) / 1000) * 1000;
          transactions.push({
            id: `demo_${idCounter++}`,
            fileId: 'demo_checking_vnd',
            fileName: 'Chase_Checking_Vietnam_VND.csv',
            fileWebViewLink: null,
            rowIndex: 0,
            date,
            dateStr: date.toISOString().split('T')[0],
            description: vendor.name,
            rawDescription: `ORIG CO NAME:${vendor.name.toUpperCase()} LLC CO ENTRY 1234 DESC DATE:${date.toLocaleDateString('en-US')}`,
            category: vendor.category,
            chaseCategory: '',
            tag: vendor.tag,
            amount,
            rawAmount: amount,
            currency: 'VND',
            type: 'income',
            isInternal: false,
            isDebit: false,
            isCredit: true,
            accountType: 'checking',
            source: 'chase_chk'
          });
        }
      }

      // --- CAD checking incomes (Canada - CAD)
      const cadIncomes = [
        { name: 'Shopify', category: 'Doanh thu E-commerce', tag: 'ecommerce', min: 5000, max: 15000 }
      ];
      for (const vendor of cadIncomes) {
        const count = Math.floor(Math.random() * 2) + 1;
        for (let c = 0; c < count; c++) {
          const date = randomDate(monthStart, monthEnd);
          const amount = rnd(vendor.min, vendor.max);
          transactions.push({
            id: `demo_${idCounter++}`,
            fileId: 'demo_checking_cad',
            fileName: 'Chase_Checking_Canada_CAD.csv',
            fileWebViewLink: null,
            rowIndex: 0,
            date,
            dateStr: date.toISOString().split('T')[0],
            description: vendor.name,
            rawDescription: `ORIG CO NAME:${vendor.name.toUpperCase()} CANADA CO ENTRY 4321 DESC DATE:${date.toLocaleDateString('en-US')}`,
            category: vendor.category,
            chaseCategory: '',
            tag: vendor.tag,
            amount,
            rawAmount: amount,
            currency: 'CAD',
            type: 'income',
            isInternal: false,
            isDebit: false,
            isCredit: true,
            accountType: 'checking',
            source: 'chase_chk'
          });
        }
      }

      // ─── Generate expenses per month (Credit Card in USD) ───
      const ccExpenses = [
        { name: 'FedEx', category: 'Chi phí Vận chuyển/Logistics', tag: 'shipping', min: 400, max: 1500, freq: 3 },
        { name: 'UPS', category: 'Chi phí Vận chuyển/Logistics', tag: 'shipping', min: 200, max: 1000, freq: 2 },
        { name: 'Interglobal Transportation', category: 'Chi phí Vận chuyển/Logistics', tag: 'logistics', min: 4000, max: 12000, freq: 1 },
        { name: 'Google Ads', category: 'Quảng cáo', tag: 'advertising', min: 1000, max: 4000, freq: 2 },
        { name: 'Meta Ads', category: 'Quảng cáo', tag: 'advertising', min: 800, max: 3500, freq: 2 },
        { name: 'AWS', category: 'Phần mềm (SaaS)', tag: 'saas', min: 600, max: 1200, freq: 1 },
        { name: 'Slack', category: 'Phần mềm (SaaS)', tag: 'saas', min: 87, max: 87, freq: 1 },
        { name: 'Microsoft 365', category: 'Phần mềm (SaaS)', tag: 'saas', min: 150, max: 150, freq: 1 },
        { name: 'Zoom', category: 'Phần mềm (SaaS)', tag: 'saas', min: 15, max: 15, freq: 1 }
      ];

      for (const vendor of ccExpenses) {
        for (let c = 0; c < vendor.freq; c++) {
          const date = randomDate(monthStart, monthEnd);
          const variation = vendor.min === vendor.max ? 0 : rnd(0, (vendor.max - vendor.min) * 0.1);
          const amount = Math.round((rnd(vendor.min, vendor.max) + variation) * 100) / 100;

          const isLogistics = vendor.name === 'Interglobal Transportation';
          const rawDescription = isLogistics
            ? `Online ACH Payment To INTERGLOBALTRANSPORTATION REF:${Math.floor(Math.random() * 1e10)}`
            : `Online ACH Payment To ${vendor.name.toUpperCase()} REF:${Math.floor(Math.random() * 1e10)}`;

          transactions.push({
            id: `demo_${idCounter++}`,
            fileId: 'demo_cc_usd',
            fileName: 'Chase_CreditCard_Visa_USD.csv',
            fileWebViewLink: null,
            rowIndex: 0,
            date,
            dateStr: date.toISOString().split('T')[0],
            description: vendor.name,
            rawDescription,
            category: vendor.category,
            chaseCategory: '',
            tag: vendor.tag,
            amount,
            rawAmount: -amount,
            currency: 'USD',
            type: 'expense',
            isInternal: false,
            isDebit: true,
            isCredit: false,
            accountType: 'credit_card',
            source: 'chase_cc'
          });
        }
      }

      // --- Internal transfers (Checking USD -> CC USD)
      const transferDate = new Date(monthStart.getFullYear(), monthStart.getMonth(), 15 + Math.floor(Math.random() * 10));
      const transferAmt  = rnd(12000, 18000);

      // Checking DEBIT (Checking USD)
      transactions.push({
        id: `demo_${idCounter++}`,
        fileId: 'demo_checking_usd',
        fileName: 'Chase_Checking_Business_USD.csv',
        fileWebViewLink: null,
        rowIndex: 0,
        date: transferDate,
        dateStr: transferDate.toISOString().split('T')[0],
        description: 'Chase Card Payment (…9234)',
        rawDescription: `PAYMENT TO CHASE CARD ENDING IN 9234 ON ${transferDate.toLocaleDateString('en-US')}`,
        category: 'Luân chuyển nội bộ',
        chaseCategory: '',
        tag: 'internal_transfer',
        amount: transferAmt,
        rawAmount: -transferAmt,
        currency: 'USD',
        type: 'internal',
        isInternal: true,
        isDebit: true,
        isCredit: false,
        accountType: 'checking',
        source: 'chase_chk'
      });

      // CC CREDIT (CC USD)
      transactions.push({
        id: `demo_${idCounter++}`,
        fileId: 'demo_cc_usd',
        fileName: 'Chase_CreditCard_Visa_USD.csv',
        fileWebViewLink: null,
        rowIndex: 0,
        date: addDays(transferDate, 1),
        dateStr: addDays(transferDate, 1).toISOString().split('T')[0],
        description: 'Chase Autopay',
        rawDescription: 'AUTOMATIC PAYMENT - THANK YOU',
        category: 'Luân chuyển nội bộ',
        chaseCategory: 'Fees & Adjustments',
        tag: 'internal_transfer',
        amount: transferAmt,
        rawAmount: transferAmt,
        currency: 'USD',
        type: 'internal',
        isInternal: true,
        isDebit: false,
        isCredit: true,
        accountType: 'credit_card',
        source: 'chase_cc'
      });
    }

    // Add one anomalous transaction (spike in shipping) in CC USD
    const anomalyDate = new Date(now.getFullYear(), now.getMonth(), Math.floor(Math.random() * 10) + 1);
    transactions.push({
      id: `demo_anomaly_1`,
      fileId: 'demo_cc_usd',
      fileName: 'Chase_CreditCard_Visa_USD.csv',
      fileWebViewLink: null,
      rowIndex: 0,
      date: anomalyDate,
      dateStr: anomalyDate.toISOString().split('T')[0],
      description: 'FedEx',
      rawDescription: 'FEDEX FREIGHT EMERGENCY SHIPMENT REF:ERG88234',
      category: 'Chi phí Vận chuyển/Logistics',
      chaseCategory: '',
      tag: 'shipping',
      amount: 48500,
      rawAmount: -48500,
      currency: 'USD',
      type: 'expense',
      isInternal: false,
      isDebit: true,
      isCredit: false,
      accountType: 'credit_card',
      source: 'chase_cc'
    });

    // Sort by date descending
    transactions.sort((a, b) => b.date - a.date);

    // Group to assign correct row indices
    const fileGroups = {};
    for (const tx of transactions) {
      if (!fileGroups[tx.fileId]) fileGroups[tx.fileId] = [];
      fileGroups[tx.fileId].push(tx);
    }

    for (const [fileId, list] of Object.entries(fileGroups)) {
      // Sort ascending (oldest first) as they will appear in the CSV file
      const sorted = [...list].sort((a, b) => a.date - b.date);
      sorted.forEach((tx, idx) => {
        tx.rowIndex = idx + 2; // Row 1 is header, data starts at Row 2
      });
    }

    _cachedDemoTx = transactions;
    return _cachedDemoTx;
  }

  // ─── Demo File Metadata ────────────────────────────────
  function getDemoFiles() {
    return [
      {
        id: 'demo_checking_usd',
        name: 'Chase_Checking_Business_USD.csv',
        size: 128000,
        accountType: 'checking',
        webViewLink: null,
        modifiedTime: new Date().toISOString()
      },
      {
        id: 'demo_cc_usd',
        name: 'Chase_CreditCard_Visa_USD.csv',
        size: 96000,
        accountType: 'credit_card',
        webViewLink: null,
        modifiedTime: new Date().toISOString()
      },
      {
        id: 'demo_checking_vnd',
        name: 'Chase_Checking_Vietnam_VND.csv',
        size: 85000,
        accountType: 'checking',
        webViewLink: null,
        modifiedTime: new Date().toISOString()
      },
      {
        id: 'demo_checking_cad',
        name: 'Chase_Checking_Canada_CAD.csv',
        size: 64000,
        accountType: 'checking',
        webViewLink: null,
        modifiedTime: new Date().toISOString()
      }
    ];
  }

  // ─── Generate Demo CSV ────────────────────────────────
  function generateDemoCSV_CreditCard() {
    const lines = [
      'Transaction Date,Post Date,Description,Category,Type,Amount,Memo'
    ];
    const transactions = generateTransactions().filter(t => t.fileId === 'demo_cc_usd');
    const sorted = [...transactions].sort((a, b) => a.date - b.date);

    for (const tx of sorted) {
      const dateStr = tx.date.toLocaleDateString('en-US');
      const sign = tx.type === 'expense' ? '-' : '';
      lines.push(
        `${dateStr},${dateStr},"${tx.rawDescription}","${tx.chaseCategory || tx.category}","${tx.isInternal ? 'Payment' : 'Sale'}",${sign}${tx.amount.toFixed(2)},`
      );
    }

    return lines.join('\n');
  }

  function generateDemoCSV_Checking(fileId) {
    const lines = [
      'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #'
    ];
    const transactions = generateTransactions().filter(t => t.fileId === fileId);
    const sorted = [...transactions].sort((a, b) => a.date - b.date);
    
    // Scale starting balances
    let balance = fileId === 'demo_checking_vnd' ? 2500000000 : 150000;

    for (const tx of sorted) {
      const dateStr = tx.date.toLocaleDateString('en-US');
      const details = tx.isCredit ? 'CREDIT' : 'DEBIT';
      balance += tx.isCredit ? tx.amount : -tx.amount;
      lines.push(
        `${details},${dateStr},"${tx.rawDescription}",${tx.isCredit ? '' : '-'}${tx.amount.toFixed(2)},ACH_CREDIT,${balance.toFixed(2)},`
      );
    }

    return lines.join('\n');
  }

  return {
    generateTransactions,
    getDemoFiles,
    generateDemoCSV_CreditCard,
    generateDemoCSV_Checking,
    clearCache
  };
})();

export default Demo;
