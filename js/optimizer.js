import Engine from './engine.js';
import Charts from './charts.js';

const Optimizer = (() => {

  // ─── Credit Card Cashback Profiles ───────────────────
  const CARD_PROFILES = [
    {
      id: 'chase_ink_unlimited',
      name: 'Chase Ink Business Unlimited',
      issuer: 'Chase',
      icon: '💳',
      color: '#1a73e8',
      categories: {
        'default': 0.015,  // 1.5% everywhere
      },
      annualFee: 0,
      notes: 'Flat 1.5% on everything. Best for miscellaneous spending.'
    },
    {
      id: 'chase_ink_cash',
      name: 'Chase Ink Business Cash',
      issuer: 'Chase',
      icon: '💳',
      color: '#0052cc',
      categories: {
        'Phần mềm (SaaS)': 0.05,     // 5% on office & internet
        'Tiện ích': 0.05,
        'Ăn uống': 0.02,
        'Mua sắm': 0.02,
        'default': 0.01
      },
      annualFee: 0,
      notes: '5% on office/software, 2% on dining/gas, 1% elsewhere.'
    },
    {
      id: 'amex_blue_business_plus',
      name: 'Amex Blue Business Plus',
      issuer: 'Amex',
      icon: '💳',
      color: '#00897B',
      categories: {
        'default': 0.02,  // 2% on first $50k/year
      },
      annualFee: 0,
      notes: '2% on all purchases up to $50k/year.'
    },
    {
      id: 'chase_freedom_flex',
      name: 'Chase Freedom Flex',
      issuer: 'Chase',
      icon: '💳',
      color: '#FF6B35',
      categories: {
        'Đi lại': 0.05,
        'Ăn uống': 0.03,
        'Quảng cáo': 0.05,
        'default': 0.01
      },
      annualFee: 0,
      notes: '5% on rotating categories & travel, 3% dining.'
    },
    {
      id: 'amex_business_gold',
      name: 'Amex Business Gold',
      issuer: 'Amex',
      icon: '💳',
      color: '#C9A227',
      categories: {
        'Quảng cáo': 0.04,
        'Phần mềm (SaaS)': 0.04,
        'Vận chuyển': 0.04,
        'Đi lại': 0.04,
        'Ăn uống': 0.04,
        'default': 0.01
      },
      annualFee: 295,
      notes: '4x on top 2 spending categories (advertising, software, etc.).'
    },
    {
      id: 'capital_one_spark',
      name: 'Capital One Spark Cash Plus',
      issuer: 'Capital One',
      icon: '💳',
      color: '#D40F17',
      categories: {
        'default': 0.02,
      },
      annualFee: 150,
      notes: 'Flat 2% cashback on all purchases. No limit.'
    }
  ];

  // ─── Get Best Card for Category ───────────────────────
  function getBestCardForCategory(category) {
    let best = null;
    let bestRate = 0;

    for (const card of CARD_PROFILES) {
      const rate = card.categories[category] ?? card.categories['default'] ?? 0;
      if (rate > bestRate) {
        bestRate = rate;
        best = { card, rate };
      }
    }

    return best;
  }

  // ─── Cashback Optimization ────────────────────────────
  function optimizeCashback(transactions) {
    const byCategory = {};

    for (const tx of transactions) {
      if (tx.type !== 'expense' || tx.isInternal) continue;
      const cat = tx.category;
      const amountUSD = Engine.toUSD(tx.amount, tx.currency);
      byCategory[cat] = (byCategory[cat] || 0) + amountUSD;
    }

    const recommendations = [];
    let totalCurrentCashback = 0;
    let totalOptimalCashback = 0;

    for (const [category, totalSpent] of Object.entries(byCategory)) {
      if (totalSpent < 100) continue; // Skip tiny categories

      const best = getBestCardForCategory(category);
      const currentRate = 0.01; // Assume 1% baseline
      const currentCashback = totalSpent * currentRate;
      const optimalCashback = totalSpent * (best?.rate || currentRate);
      const savings = optimalCashback - currentCashback;

      totalCurrentCashback += currentCashback;
      totalOptimalCashback += optimalCashback;

      if (savings > 10 && best) {
        recommendations.push({
          category,
          totalSpent,
          currentRate,
          optimalRate: best.rate,
          savings,
          annualSavings: savings * 12,
          card: best.card,
          priority: savings > 500 ? 'high' : savings > 100 ? 'medium' : 'low'
        });
      }
    }

    recommendations.sort((a, b) => b.savings - a.savings);

    return {
      recommendations,
      totalCurrentCashback,
      totalOptimalCashback,
      totalSavings: totalOptimalCashback - totalCurrentCashback,
      annualSavings: (totalOptimalCashback - totalCurrentCashback) * 12
    };
  }

  // ─── SaaS Subscription Scrubber ───────────────────────
  function scrubSubscriptions(recurring) {
    const subscriptions = recurring.filter(r =>
      ['monthly', 'annual', 'quarterly'].includes(r.frequency)
    );

    const saasCategories = [
      'Phần mềm (SaaS)', 'Kế toán & Phần mềm', 'Nền tảng thương mại điện tử',
      'Dịch vụ kinh doanh', 'Công nghệ', 'Cloud Services'
    ];

    return subscriptions.map(sub => {
      const amountUSD = Engine.toUSD(sub.amount, sub.currency);
      const isSaasCategory = saasCategories.includes(sub.category);
      const isSaasKeyword = /(subscription|monthly|annual|plan|license|saas|cloud|platform)/i.test(sub.description);
      const isLowUsage = amountUSD < 500; // Under $500/month USD

      const flagged = isSaasCategory || isSaasKeyword || isLowUsage;

      const potentialAnnualSavingUSD = sub.frequency === 'monthly' ? amountUSD * 12
        : sub.frequency === 'quarterly' ? amountUSD * 4
        : amountUSD;

      const potentialAnnualSavingLocal = sub.frequency === 'monthly' ? sub.amount * 12
        : sub.frequency === 'quarterly' ? sub.amount * 4
        : sub.amount;

      return {
        ...sub,
        flagged,
        amountUSD,
        risk: amountUSD > 200 ? 'high' : amountUSD > 50 ? 'medium' : 'low',
        suggestion: `Kiểm tra xem ${sub.description} có đang được sử dụng thực tế không. Có thể tiết kiệm ${Charts.formatCurrency(potentialAnnualSavingLocal, sub.currency)}/năm nếu hủy.`,
        potentialAnnualSaving: potentialAnnualSavingUSD
      };
    }).filter(sub => sub.flagged);
  }

  // ─── Optimization Summary ─────────────────────────────
  function getOptimizationSummary(transactions, recurring) {
    const cashback = optimizeCashback(transactions);
    const subscriptions = scrubSubscriptions(recurring);

    const totalSaasSavings = subscriptions.reduce((s, sub) =>
      s + sub.potentialAnnualSaving, 0
    );

    return {
      cashback,
      subscriptions,
      totalAnnualOpportunity: cashback.annualSavings + totalSaasSavings,
      highlights: [
        cashback.recommendations[0],
        cashback.recommendations[1],
        cashback.recommendations[2]
      ].filter(Boolean)
    };
  }

  return {
    CARD_PROFILES,
    optimizeCashback,
    scrubSubscriptions,
    getOptimizationSummary,
    getBestCardForCategory
  };
})();

export default Optimizer;
