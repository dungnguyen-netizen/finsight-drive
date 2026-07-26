/**
 * FinSight Drive – Chase Special Adapter (CSV Parser)
 * Handles Chase Bank Credit Card & Checking Account CSV formats
 * with Regex description cleaning and field mapping
 */

const Parser = (() => {

  // ─── Dynamic Header Mapping ───────────────────────────
  function mapHeaders(headers) {
    const h = headers.map(val => (val || '').toLowerCase().trim());
    
    const getIndex = (names, fallback) => {
      for (const name of names) {
        const idx = h.indexOf(name.toLowerCase().trim());
        if (idx !== -1) return idx;
      }
      return fallback;
    };

    return {
      // CC Columns
      transactionDate: getIndex(['transaction date', 'trans date', 'date'], 0),
      postDate: getIndex(['post date', 'posting date', 'date'], 1),
      description: getIndex(['description', 'desc', 'name'], 2),
      category: getIndex(['category', 'cat'], 3),
      type: getIndex(['type'], 4),
      amount: getIndex(['amount', 'value', 'charge'], 5),
      memo: getIndex(['memo', 'notes'], 6),
      
      // Checking Columns
      details: getIndex(['details', 'type'], 0),
      postingDate: getIndex(['posting date', 'post date', 'date'], 1),
      balance: getIndex(['balance'], 5),
      checkSlip: getIndex(['check or slip #', 'check/slip #', 'check or slip', 'check number'], 6)
    };
  }

  // ─── Detect Currency from File Name ───────────────────
  function detectCurrency(fileName) {
    const name = (fileName || '').toUpperCase();
    if (name.includes('VND')) return 'VND';
    if (name.includes('CAD')) return 'CAD';
    if (name.includes('AUD')) return 'AUD';
    if (name.includes('EUR')) return 'EUR';
    if (name.includes('GBP')) return 'GBP';
    if (name.includes('SGD')) return 'SGD';
    if (name.includes('JPY')) return 'JPY';
    return 'USD';
  }

  // ─── Description Regex Patterns ───────────────────────
  const CLEAN_PATTERNS = [
    // Specific vendor overrides first
    { re: /wayfair/i, fn: () => 'Wayfair', tag: 'ecommerce' },
    { re: /shopify/i, fn: () => 'Shopify', tag: 'ecommerce' },
    { re: /interglobal\s*transportation|interglobaltransportation/i, fn: () => 'Interglobal Transportation', tag: 'logistics' },
    { re: /amazon/i, fn: () => 'Amazon', tag: 'ecommerce' },
    { re: /ebay/i, fn: () => 'eBay', tag: 'ecommerce' },
    { re: /walmart/i, fn: () => 'Walmart', tag: 'retail' },
    { re: /target\.com|target\s+corp/i, fn: () => 'Target', tag: 'retail' },

    // ACH Credits – vendor extraction
    { re: /ORIG CO NAME:([A-Za-z0-9\s&.',\-]+?)(?:\s+ORIG ID|\s+CO ENTRY|\s+DESC DATE|\s+TRACE|$)/i,
      fn: m => titleCase(m[1].trim()),
      tag: 'ach_vendor' },

    // Online ACH Payment to vendor
    { re: /Online ACH Payment(?:\s+\d+)?\s+To\s+([A-Za-z0-9\s&.\-]+?)(?:\s+on\s+|\s*$)/i,
      fn: m => titleCase(m[1].trim()),
      tag: 'ach_payment' },

    // Chase card payment (internal transfer)
    { re: /PAYMENT TO CHASE CARD ENDING IN\s*(\d+)/i,
      fn: m => `Chase Card Payment (…${m[1]})`,
      tag: 'internal_transfer' },
    { re: /AUTOMATIC PAYMENT\s*-?\s*THANK YOU/i,
      fn: () => 'Chase Auto Payment',
      tag: 'internal_transfer' },
    { re: /CHASE CREDIT CRD AUTOPAY/i,
      fn: () => 'Chase Autopay',
      tag: 'internal_transfer' },

    // Payroll / Direct Deposit
    { re: /(?:DIRECT DEPOSIT|PAYROLL).*?(?:ORIG CO NAME:)?([A-Za-z0-9\s&.'\-]+?)(?:\s+CO ENTRY|\s+TRACE|$)/i,
      fn: m => `${titleCase(m[1].trim())} (Payroll)`,
      tag: 'payroll' },

    // Zelle
    { re: /Zelle(?:\s+payment)?\s+(?:from|to)\s+([A-Za-z\s]+)/i,
      fn: m => `Zelle – ${titleCase(m[1].trim())}`,
      tag: 'transfer' },

    // Wire
    { re: /WIRE(?:\s+TRANSFER)?(?:\s+\w+)*\s+(?:TO|FROM)\s+([A-Za-z0-9\s&.\-]+?)(?:\s*$|\s+\d)/i,
      fn: m => `Wire – ${titleCase(m[1].trim())}`,
      tag: 'wire' },

    // ATM
    { re: /ATM\s+(?:WITHDRAWAL|DEPOSIT|DEBIT)(?:\s+\d+)?(?:\s+(.+?))?(?:\s+\d{2}\/\d{2}|$)/i,
      fn: m => m[1] ? `ATM – ${titleCase(m[1].trim())}` : 'ATM',
      tag: 'atm' },

    // POS / Purchase
    { re: /(?:POS|PURCHASE)\s+(?:\*\s*)?([A-Za-z0-9\s&.'*\-]+?)(?:\s+\d{2}\/\d{2}|$)/i,
      fn: m => titleCase(m[1].trim()),
      tag: 'purchase' },

    // Common vendors
    { re: /google\s*(?:ads|services|pay)?/i, fn: () => 'Google', tag: 'advertising' },
    { re: /facebook|meta\s*ads/i, fn: () => 'Meta Ads', tag: 'advertising' },
    { re: /tiktok/i, fn: () => 'TikTok Ads', tag: 'advertising' },
    { re: /stripe/i, fn: () => 'Stripe', tag: 'payment_processor' },
    { re: /paypal/i, fn: () => 'PayPal', tag: 'payment_processor' },
    { re: /fedex/i, fn: () => 'FedEx', tag: 'shipping' },
    { re: /ups\b/i, fn: () => 'UPS', tag: 'shipping' },
    { re: /usps/i, fn: () => 'USPS', tag: 'shipping' },
    { re: /dhl/i, fn: () => 'DHL', tag: 'shipping' },
    { re: /aws|amazon\s*web\s*services/i, fn: () => 'AWS', tag: 'saas' },
    { re: /microsoft|msft/i, fn: () => 'Microsoft', tag: 'saas' },
    { re: /slack/i, fn: () => 'Slack', tag: 'saas' },
    { re: /quickbooks|intuit/i, fn: () => 'QuickBooks', tag: 'accounting' },
    { re: /bigcommerce/i, fn: () => 'BigCommerce', tag: 'ecommerce_platform' },
  ];

  // ─── Category Mapping ─────────────────────────────────
  const CHASE_CATEGORY_MAP = {
    'Food & Drink': 'Ăn uống',
    'Shopping': 'Mua sắm',
    'Travel': 'Đi lại',
    'Entertainment': 'Giải trí',
    'Health & Wellness': 'Sức khỏe',
    'Gas': 'Xăng dầu',
    'Groceries': 'Thực phẩm',
    'Bills & Utilities': 'Tiện ích',
    'Personal': 'Cá nhân',
    'Business Services': 'Dịch vụ kinh doanh',
    'Education': 'Giáo dục',
    'Home': 'Nhà cửa',
    'Automotive': 'Ô tô',
    'Electronics': 'Điện tử',
    'Other': 'Khác',
    'Fees & Adjustments': 'Phí & Điều chỉnh',
    'Gifts & Donations': 'Quà tặng & Từ thiện',
    'Media': 'Truyền thông',
    'Professional Services': 'Dịch vụ chuyên nghiệp',
    'Shipping & Logistics': 'Chi phí Vận chuyển/Logistics',
    'Advertising': 'Quảng cáo',
    'Payroll': 'Lương',
  };

  // ─── Utility: Title Case ──────────────────────────────
  function titleCase(str) {
    if (!str) return str;
    const stopWords = new Set(['and','or','the','a','an','in','on','at','to','for','of','with','by','from','as','into','llc','inc','corp','ltd','co']);
    return str
      .toLowerCase()
      .split(/\s+/)
      .map((w, i) => {
        if (i === 0 || !stopWords.has(w.toLowerCase())) {
          return w.charAt(0).toUpperCase() + w.slice(1);
        }
        return w.toLowerCase(); // Keep stop words lowercased
      })
      .join(' ')
      .trim();
  }

  // ─── Clean Description via Regex ──────────────────────
  function cleanDescription(raw) {
    if (!raw) return { clean: 'N/A', tag: 'unknown' };

    const str = raw.trim();

    for (const { re, fn, tag } of CLEAN_PATTERNS) {
      const match = str.match(re);
      if (match) {
        return { clean: fn(match), tag, raw: str };
      }
    }

    // Default: prettify the raw string
    const cleaned = str
      .replace(/\s{2,}/g, ' ')
      .replace(/[\*\#\^]/g, '')
      .replace(/\d{5,}/g, '')
      .trim();

    return { clean: titleCase(cleaned) || str, tag: 'other', raw: str };
  }

  // ─── Trailing Comma Sanitizer ─────────────────────────
  function sanitizeTrailingCommas(csv) {
    return csv
      .split('\n')
      .map(line => line.replace(/,+\s*$/, ''))
      .join('\n');
  }

  // ─── Parse Amount ─────────────────────────────────────
  function parseAmount(raw) {
    if (raw === undefined || raw === null || raw === '') return 0;
    const str = String(raw).replace(/[$\s]/g, '').replace(/,/g, '');
    const val = parseFloat(str);
    return isNaN(val) ? 0 : val;
  }

  // ─── Parse Date ───────────────────────────────────────
  function parseDate(raw) {
    if (!raw) return null;
    const str = raw.trim();

    // MM/DD/YYYY
    const match1 = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (match1) {
      return new Date(parseInt(match1[3]), parseInt(match1[1]) - 1, parseInt(match1[2]));
    }

    // YYYY-MM-DD
    const match2 = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (match2) {
      return new Date(parseInt(match2[1]), parseInt(match2[2]) - 1, parseInt(match2[3]));
    }

    // DD-MM-YYYY
    const match3 = str.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (match3) {
      return new Date(parseInt(match3[3]), parseInt(match3[2]) - 1, parseInt(match3[1]));
    }

    return new Date(str);
  }

  // ─── Detect Account Type by CSV Header ───────────────
  function detectAccountType(headers) {
    const h = headers.map(h => h.toLowerCase().trim());

    if (h.includes('post date') || (h.includes('transaction date') && h.includes('category'))) {
      return 'credit_card';
    }
    if (h.includes('details') && h.includes('posting date')) {
      return 'checking';
    }
    if (h.includes('date') && h.includes('amount') && h.includes('description')) {
      return 'generic';
    }
    return 'unknown';
  }

  // ─── Map Chase Category ───────────────────────────────
  function mapCategory(chaseCategory, tag, description) {
    if (CHASE_CATEGORY_MAP[chaseCategory]) {
      return CHASE_CATEGORY_MAP[chaseCategory];
    }
    const tagMap = {
      'ecommerce': 'Doanh thu E-commerce',
      'payroll': 'Lương',
      'shipping': 'Chi phí Vận chuyển/Logistics',
      'logistics': 'Chi phí Vận chuyển/Logistics',
      'advertising': 'Quảng cáo',
      'saas': 'Phần mềm (SaaS)',
      'internal_transfer': 'Luân chuyển nội bộ',
      'ach_vendor': 'Dịch vụ ACH',
      'wire': 'Chuyển khoản',
      'payment_processor': 'Bộ xử lý thanh toán',
      'accounting': 'Kế toán & Phần mềm',
      'ecommerce_platform': 'Nền tảng thương mại điện tử',
      'purchase': 'Mua sắm',
      'atm': 'Rút tiền mặt',
      'transfer': 'Chuyển khoản',
    };
    return tagMap[tag] || 'Khác';
  }

  // ─── Parse Credit Card CSV ─────────────────────────────
  function parseCreditCard(rows, fileInfo, cols) {
    const transactions = [];
    const currency = detectCurrency(fileInfo.name);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.length <= Math.max(cols.postDate, cols.amount, cols.description)) continue;

      const rawAmount = parseAmount(row[cols.amount]);
      if (isNaN(rawAmount) && row[cols.amount] !== '0') continue;

      const rawDesc = row[cols.description] || '';
      const { clean: description, tag, raw: rawDescOrig } = cleanDescription(rawDesc);

      const dateStr = row[cols.postDate] || row[cols.transactionDate];
      const date = parseDate(dateStr);
      if (!date || isNaN(date.getTime())) continue;

      const isInternal = tag === 'internal_transfer';
      // Chase CC: negative = sale/expense, positive = payment/credit
      const isDebit = rawAmount < 0;
      const isCredit = rawAmount > 0;

      const chaseCategory = cols.category !== -1 ? row[cols.category] : '';
      const category = mapCategory(chaseCategory, tag, description);

      transactions.push({
        id: `${fileInfo.id}_cc_${i}`,
        fileId: fileInfo.id,
        fileName: fileInfo.name,
        fileWebViewLink: fileInfo.webViewLink,
        rowIndex: i + 2, // Row index in CSV file (1-indexed + 1 for header)
        date,
        dateStr: date.toISOString().split('T')[0],
        description,
        rawDescription: rawDescOrig || rawDesc,
        category,
        chaseCategory,
        tag,
        amount: Math.abs(rawAmount),
        rawAmount,
        currency,
        type: isInternal ? 'internal' : (isDebit ? 'expense' : 'income'),
        isInternal,
        isDebit,
        isCredit,
        accountType: 'credit_card',
        source: 'chase_cc'
      });
    }

    return transactions;
  }

  // ─── Parse Checking Account CSV ───────────────────────
  function parseChecking(rows, fileInfo, cols) {
    const transactions = [];
    const currency = detectCurrency(fileInfo.name);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.length <= Math.max(cols.postingDate, cols.amount, cols.description)) continue;

      const details = (cols.details !== -1 ? row[cols.details] : '').toUpperCase().trim();
      const rawAmount = parseAmount(row[cols.amount]);

      if (isNaN(rawAmount) && row[cols.amount] !== '0') continue;

      const dateStr = row[cols.postingDate];
      const date = parseDate(dateStr);
      if (!date || isNaN(date.getTime())) continue;

      const rawDesc = row[cols.description] || '';
      const { clean: description, tag, raw: rawDescOrig } = cleanDescription(rawDesc);

      const isCredit = details === 'CREDIT' || rawAmount > 0;
      const isDebit  = details === 'DEBIT'  || rawAmount < 0;
      const isInternal = tag === 'internal_transfer' ||
                         /PAYMENT TO CHASE CARD/i.test(rawDesc);

      const category = isInternal
        ? 'Luân chuyển nội bộ'
        : mapCategory('', tag, description);

      transactions.push({
        id: `${fileInfo.id}_chk_${i}`,
        fileId: fileInfo.id,
        fileName: fileInfo.name,
        fileWebViewLink: fileInfo.webViewLink,
        rowIndex: i + 2, // CSV row index
        date,
        dateStr: date.toISOString().split('T')[0],
        description,
        rawDescription: rawDescOrig || rawDesc,
        category,
        chaseCategory: '',
        tag,
        details,
        amount: Math.abs(rawAmount),
        rawAmount,
        currency,
        type: isInternal ? 'internal' : (isDebit ? 'expense' : 'income'),
        isInternal,
        isDebit,
        isCredit,
        balance: cols.balance !== -1 ? parseAmount(row[cols.balance]) : 0,
        accountType: 'checking',
        source: 'chase_chk'
      });
    }

    return transactions;
  }

  // ─── Parse Generic CSV ────────────────────────────────
  function parseGeneric(rows, fileInfo, cols) {
    const transactions = [];
    const currency = detectCurrency(fileInfo.name);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.length < 2) continue;

      let date = null, rawDesc = '', rawAmount = 0;

      for (const val of row) {
        if (!date) { const d = parseDate(val); if (d && !isNaN(d)) date = d; }
      }

      if (!date) continue;

      const amounts = row.map(v => parseAmount(v)).filter(v => v !== 0);
      rawAmount = amounts[amounts.length - 1] || 0;

      const strings = row.filter(v => isNaN(parseAmount(v)) && v.length > 2);
      rawDesc = strings.find(s => !parseDate(s)) || '';

      const { clean: description, tag } = cleanDescription(rawDesc);

      transactions.push({
        id: `${fileInfo.id}_gen_${i}`,
        fileId: fileInfo.id,
        fileName: fileInfo.name,
        fileWebViewLink: fileInfo.webViewLink,
        rowIndex: i + 2, // CSV row index
        date,
        dateStr: date.toISOString().split('T')[0],
        description,
        rawDescription: rawDesc,
        category: mapCategory('', tag, description),
        tag,
        amount: Math.abs(rawAmount),
        rawAmount,
        currency,
        type: rawAmount < 0 ? 'expense' : 'income',
        isInternal: tag === 'internal_transfer',
        isDebit: rawAmount < 0,
        isCredit: rawAmount > 0,
        accountType: 'generic',
        source: 'generic'
      });
    }

    return transactions;
  }

  // ─── Main Parse Entry Point ───────────────────────────
  function parseCSV(rawCSV, fileInfo) {
    // 1. Sanitize trailing commas
    const sanitized = sanitizeTrailingCommas(rawCSV);

    // 2. Parse CSV using simple splitter (avoid Papa dependency for pure module)
    const rows = parseCSVRows(sanitized);
    if (rows.length < 2) return [];

    // 3. Detect header row
    const headers = rows[0].map(h => (h || '').trim());
    const accountType = detectAccountType(headers);
    const cols = mapHeaders(headers);

    // 4. Data rows (skip header)
    const dataRows = rows.slice(1).filter(r => r.some(c => c.trim() !== ''));

    // 5. Parse based on type
    let transactions = [];
    if (accountType === 'credit_card') {
      transactions = parseCreditCard(dataRows, fileInfo, cols);
    } else if (accountType === 'checking') {
      transactions = parseChecking(dataRows, fileInfo, cols);
    } else {
      transactions = parseGeneric(dataRows, fileInfo, cols);
    }

    return { transactions, accountType, headers };
  }

  // ─── Simple CSV Row Parser ────────────────────────────
  function parseCSVRows(text) {
    const rows = [];
    const lines = text.split('\n');

    for (const line of lines) {
      if (!line.trim()) continue;
      rows.push(parseCSVLine(line));
    }

    return rows;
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

  return {
    parseCSV,
    cleanDescription,
    titleCase,
    parseAmount,
    parseDate
  };
})();

export default Parser;
