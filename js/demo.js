// Made-up data in the same shape the Tiller sheet returns, so the app can be tried and tested
// without a Google sign-in. Every name and number here is invented.
(function () {
  const FM = window.FM;

  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function makeRaw(now) {
    const r = rng(20261219);
    const ser = (d) => FM.dateToSerial(d);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const thisKey = FM.monthKey(today);
    const lastKey = FM.addMonths(thisKey, -1);
    const yearStart = new Date(today.getFullYear(), 0, 1);

    // Categories with budgets from January to this month.
    const cats = [
      ['Groceries', 'Living', 'Expense', 1100], ['Housing', 'Living', 'Expense', 2400], ['Utilities and Bills', 'Living', 'Expense', 420],
      ['Transportation', 'Living', 'Expense', 380], ['Kids', 'Living', 'Expense', 250], ['Medical and Dental', 'Living', 'Expense', 150],
      ['Insurance', 'Living', 'Expense', 310], ['Restaurants', 'Discretionary', 'Expense', 350], ['Shopping', 'Discretionary', 'Expense', 400],
      ['Entertainment', 'Discretionary', 'Expense', 120], ['Gifts', 'Discretionary', 'Expense', 300], ['Travel', 'Discretionary', 'Expense', 0],
      ['Subscriptions', 'Discretionary', 'Expense', 90], ['Charity', 'Discretionary', 'Expense', 500], ['Bank Fees', 'Financial', 'Expense', 0],
      ['Paycheck', 'Income', 'Income', 9800], ['Other Income', 'Income', 'Income', 0], ['Transfer', 'Transfer', 'Transfer', 0]
    ];
    const monthCount = today.getMonth() + 1;
    const catHdr = ['Category', 'Group', 'Type', 'Hide From Reports'];
    for (let m = 0; m < monthCount; m++) catHdr.push(ser(new Date(yearStart.getFullYear(), m, 1)));
    const categories = [catHdr].concat(cats.map((c) => [c[0], c[1], c[2], ''].concat(Array(monthCount).fill(c[3]))));

    const accounts = [
      ['Account', 'Owner', 'Default tag', 'Kind', 'Type', 'Balance', 'Cash floor', 'Status', 'Notes'],
      ['Everyday Checking', 'Personal', 'Personal', 'Personal', 'Checking', 8420.55, 3000, 'OK', 'Paychecks land here'],
      ['Rainy Day Savings', 'Personal', 'Personal', 'Personal', 'Savings', 15200, '', '', ''],
      ['Harbor Rentals LLC', 'Harbor Rentals', 'Harbor Rentals', 'Business', 'Checking', 4210.4, 1500, 'OK', 'Two demo rentals'],
      ['Lighthouse Flips LLC', 'Lighthouse Flips', 'Lighthouse Flips', 'Business', 'Checking', 980.12, 1500, 'Below floor', 'Demo flip company'],
      ['Anchor Holdings', 'Anchor Holdings', 'Anchor Holdings', 'Business', 'Checking', 2650, 1000, 'OK', 'Demo holding company'],
      ['Demo Rewards Card', 'Personal', 'Personal', 'Personal', 'Card', 1840.22, '', '', '']
    ];

    const summary = [
      ['Measure', 'Value'], ['This month', ser(FM.monthStart(thisKey))], ['Business cash', 7840.52], ['Personal cash', 23620.55],
      ['Credit card debt', 1840.22], ['Owed to you by your LLCs', 12850], ['Mortgage balances', 512400], ['Transactions to review', 3],
      ['Last bank refresh', ser(today)]
    ];

    const due = (d) => Math.min(d, 28);
    const bills = [
      ['Bill', 'Entity', 'Paid from', 'Description contains', 'Expected', 'Due day', 'Exact amount', 'Paid this month', 'Status'],
      ['Home mortgage', 'Personal', 'Everyday Checking', 'Mortgage', 2400, due(1), 'Yes', 2400, 'Paid'],
      ['Harbor rental mortgage', 'Harbor Rentals', 'Everyday Checking', 'Mortgage', 1850, due(5), 'Yes', 1850, 'Paid'],
      ['Harbor pays you back', 'Harbor Rentals', 'Harbor Rentals LLC', 'to Checking', 1850, due(8), 'No', 0, today.getDate() > 8 ? 'Late' : 'Upcoming'],
      ['Power and water', 'Personal', 'Everyday Checking', 'Utility', 240, due(today.getDate() + 3), 'No', 0, 'Upcoming'],
      ['Car insurance', 'Personal', 'Demo Rewards Card', 'Insurance', 155, due(today.getDate() + 9), 'Yes', 0, 'Upcoming']
    ];

    const payback = [
      ['Entity', 'You paid for it', 'It paid for you', 'Net owed to you'],
      ['Harbor Rentals', 14200, 2100, 12100], ['Lighthouse Flips', 1900, 400, 1500], ['Anchor Holdings', 0, 750, -750]
    ];

    // Transactions: the last ~75 days, newest first, like Tiller.
    const merchants = [
      ['Fresh Market', 'Groceries', 40, 180], ['Corner Grocer', 'Groceries', 15, 90], ['Pizza Place', 'Restaurants', 18, 60],
      ['Taco Stand', 'Restaurants', 10, 35], ['Online Store', 'Shopping', 12, 140], ['Gas Station', 'Transportation', 35, 70],
      ['Movie House', 'Entertainment', 15, 45], ['Streaming Service', 'Subscriptions', 12, 18], ['Kids Swim Club', 'Kids', 40, 90],
      ['Pharmacy', 'Medical and Dental', 8, 60], ['Hardware Store', '', 20, 120]
    ];
    const bizMerchants = [
      ['Lumber Yard', 'Lighthouse Flips', 'Materials', 80, 600], ['Plumbing Supply', 'Harbor Rentals', 'Repairs', 40, 300],
      ['Listing Site', 'Harbor Rentals', 'Marketing', 30, 70], ['Accounting Software', 'Anchor Holdings', 'Software', 30, 30]
    ];
    const txHdr = ['', 'Date', 'Description', 'Category', 'Amount', 'Account', 'Account #', 'Institution', 'Month', 'Week', 'Transaction ID', 'Account ID'];
    const txRows = [];
    const tagged = [];
    let n = 0;
    for (let back = 0; back < 75; back++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
      const count = Math.floor(r() * 3) + (back % 4 === 0 ? 1 : 0);
      for (let c = 0; c < count; c++) {
        const m = merchants[Math.floor(r() * merchants.length)];
        const amt = -Math.round((m[2] + r() * (m[3] - m[2])) * 100) / 100;
        const id = 'demo-' + (++n);
        txRows.push(['', ser(d), m[0], m[1], amt, r() < 0.5 ? 'Everyday Checking' : 'Demo Rewards Card', '0000', 'Demo Bank', '', '', id, 'acct']);
        tagged.push([id, 'Personal', 'Expense']);
      }
      if (back % 9 === 2) {
        const b = bizMerchants[Math.floor(r() * bizMerchants.length)];
        const amt = -Math.round((b[3] + r() * (b[4] - b[3])) * 100) / 100;
        const id = 'demo-' + (++n);
        txRows.push(['', ser(d), b[0], 'Home Improvement', amt, b[1] + ' LLC', '0000', 'Demo Bank', '', '', id, 'acct']);
        tagged.push([id, b[1], b[2]]);
      }
      if (d.getDate() === 1 || d.getDate() === 15) {
        const id = 'demo-' + (++n);
        txRows.push(['', ser(d), 'Employer Payroll', 'Paycheck', 4900, 'Everyday Checking', '0000', 'Demo Bank', '', '', id, 'acct']);
        tagged.push([id, 'Personal', 'Income']);
      }
      if (d.getDate() === 1) {
        const id = 'demo-' + (++n);
        txRows.push(['', ser(d), 'Home Mortgage Co', 'Housing', -2400, 'Everyday Checking', '0000', 'Demo Bank', '', '', id, 'acct']);
        tagged.push([id, 'Personal', 'Expense']);
      }
      if (d.getDate() === 3) {
        const id = 'demo-' + (++n);
        txRows.push(['', ser(d), 'City Power and Water', 'Utilities and Bills', -236.4, 'Everyday Checking', '0000', 'Demo Bank', '', '', id, 'acct']);
        tagged.push([id, 'Personal', 'Expense']);
      }
    }
    // One clearly mis-tagged item, to show the fix-it flow.
    const odd = 'demo-' + (++n);
    txRows.splice(3, 0, ['', ser(new Date(today.getFullYear(), today.getMonth(), Math.max(1, today.getDate() - 2))), 'Brokerage Deposit', 'Shopping', -2000, 'Everyday Checking', '0000', 'Demo Bank', '', '', odd, 'acct']);
    tagged.splice(3, 0, [odd, 'Personal', 'Expense']);

    const spend = [['Month', 'Entity', 'Type', 'Spend']];
    const sums = {};
    txRows.forEach((row, i) => {
      const [id, ent, type] = tagged[i];
      if (ent === 'Personal' || row[4] >= 0) return;
      const k = FM.monthKey(FM.serialToDate(row[1])) + '|' + ent + '|' + type;
      sums[k] = (sums[k] || 0) - row[4];
    });
    Object.entries(sums).forEach(([k, v]) => { const [mk, e, t] = k.split('|'); spend.push([ser(FM.monthStart(mk)), e, t, Math.round(v * 100) / 100]); });

    const review = [['Date', 'Description', 'Amount', 'Account', 'Transaction ID']];
    txRows.filter((row) => row[3] === '').slice(0, 3).forEach((row) => review.push([row[1], row[2], row[4], row[5], row[10]]));

    const tillerAccounts = [
      ['Account', 'Class Override', 'Group', 'Hide', '', 'Unique Account Identifier', 'Account Id', 'Last Update', 'Last Balance', 'Account', 'Account #', 'Institution', 'Type', 'Class (BH)'],
      ['', '', '', '', '', 'Everyday Checking - 0000 (A1)', 'a1', ser(today), 8420.55, 'Everyday Checking', '0000', 'Demo Bank', 'CHECKING', 'Asset'],
      ['', '', '', '', '', 'Demo Student Loan - 0000 (A2)', 'a2', ser(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 5)), 18200, 'Demo Student Loan', '0000', 'Demo Lender', 'STUDENT_LOAN', 'Liability']
    ];

    return {
      summary, accounts, bills, payback, spend, review, categories,
      tx: [txHdr].concat(txRows),
      taggedId: [['Transaction ID']].concat(tagged.map((t) => [t[0]])),
      taggedEnt: [['Entity', 'Type']].concat(tagged.map((t) => [t[1], t[2]])),
      overrides: [['Transaction ID', 'Tag as entity', 'Type', 'Note']],
      tillerAccounts,
      _thisKey: thisKey, _lastKey: lastKey
    };
  }

  class DemoBackend {
    constructor() { this.kind = 'demo'; this.raw = makeRaw(new Date()); }
    async load() { await new Promise((r) => setTimeout(r, 250)); return JSON.parse(JSON.stringify(this.raw)); }

    async setTxCategory(txId, category) {
      const row = this.raw.tx.find((r) => r[10] === txId);
      if (!row) throw new Error('That transaction is no longer in the sheet.');
      row[3] = category;
    }

    async setOverride(txId, entity, type, note) {
      const o = this.raw.overrides.find((r) => r[0] === txId);
      if (o) { o[1] = entity; o[2] = type; o[3] = note; } else this.raw.overrides.push([txId, entity, type, note]);
      // The real sheet recalculates TR Tagged; do the same here.
      const i = this.raw.taggedId.findIndex((r) => r[0] === txId);
      if (i > 0) this.raw.taggedEnt[i] = [entity, type || 'Expense'];
    }

    async setBudgets(changes) {
      const hdr = this.raw.categories[0];
      const monthIdx = (key) => hdr.findIndex((v, i) => i >= 4 && FM.monthKey(FM.serialToDate(v)) === key);
      for (const c of changes) {
        while (monthIdx(c.monthKey) < 0) {
          const last = hdr[hdr.length - 1];
          const next = FM.addMonths(FM.monthKey(FM.serialToDate(last)), 1);
          if (next > c.monthKey) throw new Error('No column for that month.');
          hdr.push(FM.dateToSerial(FM.monthStart(next)));
          this.raw.categories.slice(1).forEach((row) => row.push(row[row.length - 1]));
        }
      }
      for (const c of changes) {
        const row = this.raw.categories.find((r, i) => i > 0 && r[0] === c.category);
        if (!row) throw new Error('"' + c.category + '" is not a category.');
        const ci = monthIdx(c.monthKey);
        row[ci] = c.follow ? row[ci - 1] : Number(c.value);
      }
      // Later months that "follow" should keep following after a change: re-apply in order.
      const followers = changes.filter((c) => c.follow).sort((a, b) => (a.monthKey < b.monthKey ? -1 : 1));
      for (const c of followers) {
        const row = this.raw.categories.find((r, i) => i > 0 && r[0] === c.category);
        const ci = monthIdx(c.monthKey);
        row[ci] = row[ci - 1];
      }
    }
  }

  FM.DemoBackend = DemoBackend;
})();
