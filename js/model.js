// Turns the raw sheet ranges into one model, and works out each screen's numbers.
(function () {
  const FM = window.FM;
  const HOUSEHOLD = 'Personal';

  FM.buildModel = function buildModel(raw, now) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const thisMonth = FM.monthKey(today);
    const m = { today, thisMonth, warnings: [] };

    // Treasurer summary: Measure -> Value
    m.summary = {};
    FM.table(raw.summary).rows.forEach((r) => { if (r[0]) m.summary[String(r[0]).trim()] = r[1]; });

    // Treasurer accounts (balance, owner, cash floor)
    const ta = FM.table(raw.accounts);
    m.accounts = ta.rows.filter((r) => r[0]).map((r) => ({
      name: String(ta.get(r, 'Account')),
      owner: String(ta.get(r, 'Owner') || ''),
      tag: String(ta.get(r, 'Default tag') || ''),
      kind: String(ta.get(r, 'Kind') || ''),
      type: String(ta.get(r, 'Type') || ''),
      balance: FM.num(ta.get(r, 'Balance')),
      floor: FM.numOrNull(ta.get(r, 'Cash floor')),
      status: String(ta.get(r, 'Status') || ''),
      notes: String(ta.get(r, 'Notes') || '')
    }));
    const tagByAccount = {};
    m.accounts.forEach((a) => { tagByAccount[a.name] = a.tag && a.tag !== 'Review' ? a.tag : a.owner; });

    // Bills this month
    const tb = FM.table(raw.bills);
    m.bills = tb.rows.filter((r) => r[0]).map((r) => ({
      name: String(tb.get(r, 'Bill')),
      entity: String(tb.get(r, 'Entity') || ''),
      paidFrom: String(tb.get(r, 'Paid from') || ''),
      expected: FM.num(tb.get(r, 'Expected')),
      dueDay: FM.num(tb.get(r, 'Due day')) || null,
      paid: FM.num(tb.get(r, 'Paid this month')),
      status: String(tb.get(r, 'Status') || '')
    }));

    // What each company owes the household
    const tp = FM.table(raw.payback);
    m.payback = tp.rows.filter((r) => r[0] && !/^total$/i.test(String(r[0]).trim())).map((r) => ({
      entity: String(tp.get(r, 'Entity')),
      net: FM.num(tp.get(r, 'Net owed to you'))
    }));

    // Business spend by month, entity, type
    const ts = FM.table(raw.spend);
    m.spend = ts.rows.filter((r) => r[1]).map((r) => {
      const d = FM.toDate(ts.get(r, 'Month'));
      return { month: d ? FM.monthKey(d) : '', entity: String(ts.get(r, 'Entity')), type: String(ts.get(r, 'Type') || 'Other'), amount: FM.num(ts.get(r, 'Spend')) };
    });

    // Treasurer review list
    const tr = FM.table(raw.review);
    m.reviewIds = new Set(tr.rows.map((r) => String(tr.get(r, 'Transaction ID') || '')).filter(Boolean));

    // Categories and monthly budgets
    const cr = raw.categories || [];
    const chdr = cr[0] || [];
    m.monthCols = {};
    chdr.forEach((v, i) => { if (i >= 4) { const d = FM.toDate(v); if (d) m.monthCols[FM.monthKey(d)] = i; } });
    m.budgetMonths = Object.keys(m.monthCols).sort();
    m.categories = cr.slice(1).filter((r) => r[0]).map((r) => {
      const budgets = {};
      Object.entries(m.monthCols).forEach(([k, i]) => { budgets[k] = FM.num(r[i]); });
      return {
        name: String(r[0]), group: String(r[1] || 'Other'), type: String(r[2] || ''),
        hidden: String(r[3] || '').trim() !== '', budgets
      };
    });
    m.catByName = {};
    m.categories.forEach((c) => { m.catByName[c.name] = c; });

    // Entity tags from TR Tagged (row-aligned id and entity columns)
    const entById = {};
    const ids = raw.taggedId || [], ents = raw.taggedEnt || [];
    for (let i = 1; i < ids.length; i++) {
      const id = ids[i] && ids[i][0];
      if (id) entById[String(id)] = { entity: String((ents[i] && ents[i][0]) || ''), type: String((ents[i] && ents[i][1]) || '') };
    }
    const to = FM.table(raw.overrides);
    m.overrides = {};
    to.rows.forEach((r) => { if (r[0]) m.overrides[String(r[0])] = { entity: String(r[1] || ''), type: String(r[2] || ''), note: String(r[3] || '') }; });

    // Transactions
    const tt = FM.table(raw.tx);
    const need = ['Date', 'Description', 'Category', 'Amount', 'Account', 'Transaction ID'];
    const missing = need.filter((n) => !tt.has(n));
    if (missing.length) m.warnings.push('The Transactions tab is missing: ' + missing.join(', '));
    m.tx = tt.rows.map((r) => {
      const id = String(tt.get(r, 'Transaction ID') || '');
      const date = FM.toDate(tt.get(r, 'Date'));
      if (!id || !date) return null;
      const account = String(tt.get(r, 'Account') || '');
      const tag = entById[id];
      const entity = (tag && tag.entity) || tagByAccount[account] || HOUSEHOLD;
      return {
        id, date, day: FM.dayKey(date), month: FM.monthKey(date),
        desc: String(tt.get(r, 'Description') || ''),
        category: String(tt.get(r, 'Category') || ''),
        amount: FM.num(tt.get(r, 'Amount')),
        account, institution: String(tt.get(r, 'Institution') || ''),
        entity, etype: (tag && tag.type) || ''
      };
    }).filter(Boolean).sort((a, b) => b.date - a.date);

    // Tiller's own account list: last update per bank connection (for "sign in again" warnings)
    const tl = FM.table(raw.tillerAccounts);
    const hiddenIds = new Set();
    tl.rows.forEach((r) => { if (String(r[3] || '').trim().toLowerCase() === 'hide' && r[0]) hiddenIds.add(String(r[0]).trim()); });
    m.connections = [];
    // The tab has two "Account" headers; the right-hand table's name sits 4 columns after the identifier.
    const uidIdx = tl.idx('Unique Account Identifier');
    tl.rows.forEach((r) => {
      if (uidIdx < 0) return;
      const uid = String(r[uidIdx] || '').trim();
      if (!uid || hiddenIds.has(uid)) return;
      const name = String(r[uidIdx + 4] || uid);
      m.connections.push({ uid, name, institution: String(r[uidIdx + 6] || ''), lastUpdate: FM.toDate(tl.get(r, 'Last Update')) });
    });

    // Entities (companies) and the types the Treasurer uses
    const ents2 = new Set();
    m.accounts.forEach((a) => { if (a.kind === 'Business' && a.owner) ents2.add(a.owner); });
    m.payback.forEach((p) => ents2.add(p.entity));
    m.spend.forEach((s) => ents2.add(s.entity));
    ents2.delete(HOUSEHOLD); ents2.delete('Review'); ents2.delete('Total'); ents2.delete('');
    m.entities = Array.from(ents2).sort();

    // Which Treasurer types count as spending: the ones it adds up on TR Spend.
    // Transfers, card payments, money paid for an LLC (Reimbursement) and income are left out, like the Treasurer does.
    m.spendTypes = new Set(m.spend.map((x) => x.type).filter(Boolean));
    const types = new Set();
    m.spend.forEach((s) => types.add(s.type));
    Object.values(m.overrides).forEach((o) => o.type && types.add(o.type));
    Object.values(entById).forEach((t) => t.type && types.add(t.type));
    types.delete('');
    m.types = Array.from(types).sort();
    return m;
  };

  FM.HOUSEHOLD = HOUSEHOLD;

  // Budget of a category for a month. Months past the last column carry the last month forward,
  // which is what the sheet will do once the column is added.
  FM.budgetOf = (m, cat, key) => {
    if (key in cat.budgets) return cat.budgets[key];
    const months = m.budgetMonths;
    if (!months.length) return 0;
    if (key > months[months.length - 1]) return cat.budgets[months[months.length - 1]];
    return 0;
  };

  // Does this household transaction count as spending? Follows the Treasurer's type when it has one.
  const NOT_SPEND = ['Transfer', 'Card Payment', 'Reimbursement', 'Income'];
  FM.countsAsSpend = (m, t) => {
    if (!t.etype) return true;
    if (m.spendTypes && m.spendTypes.size) return m.spendTypes.has(t.etype);
    return !NOT_SPEND.includes(t.etype);
  };

  // Household spending per category in a month (Tiller amounts: spending is negative).
  FM.householdSpend = (m, key) => {
    const byCat = {};
    let uncategorized = 0, uncategorizedCount = 0, other = 0, otherCount = 0;
    const income = {};
    for (const t of m.tx) {
      if (t.month !== key || t.entity !== HOUSEHOLD) continue;
      const c = m.catByName[t.category];
      if (c && c.type === 'Income' && !c.hidden) {
        if (!['Transfer', 'Card Payment', 'Reimbursement'].includes(t.etype)) income[c.name] = (income[c.name] || 0) + t.amount;
        continue;
      }
      if (!FM.countsAsSpend(m, t)) continue;
      if (!t.category) { if (t.amount < 0) { uncategorized += -t.amount; uncategorizedCount++; } continue; }
      if (FM.isOtherSpend(m, t)) { other += -t.amount; otherCount++; continue; }
      byCat[c.name] = (byCat[c.name] || 0) - t.amount;
    }
    return { byCat, income, uncategorized, uncategorizedCount, other, otherCount };
  };

  // Spending the Treasurer counts whose Tiller category is not a spending category (e.g. "Transfer").
  FM.isOtherSpend = (m, t) => {
    if (t.entity !== HOUSEHOLD || !t.category || !FM.countsAsSpend(m, t)) return false;
    const c = m.catByName[t.category];
    if (c && c.type === 'Income' && !c.hidden) return false;
    return !c || c.hidden || c.type !== 'Expense';
  };


  FM.budgetMonth = (m, key) => {
    const s = FM.householdSpend(m, key);
    const groups = {};
    let budget = 0, spent = 0;
    const expense = m.categories.filter((c) => c.type === 'Expense' && !c.hidden);
    for (const c of expense) {
      const b = FM.budgetOf(m, c, key);
      const sp = s.byCat[c.name] || 0;
      if (!b && !sp) continue;
      budget += b; spent += sp;
      (groups[c.group] = groups[c.group] || []).push({ cat: c, budget: b, spent: sp });
    }
    spent += s.uncategorized + s.other;
    const order = ['Living', 'Discretionary', 'Financial', 'Other'];
    const groupList = Object.keys(groups).sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    }).map((g) => ({ name: g, items: groups[g].sort((a, b) => (b.budget - a.budget) || (b.spent - a.spent)) }));
    const incomeCats = m.categories.filter((c) => c.type === 'Income' && !c.hidden)
      .map((c) => ({ cat: c, budget: FM.budgetOf(m, c, key), got: s.income[c.name] || 0 }))
      .filter((x) => x.budget || x.got);
    const isCurrent = key === m.thisMonth;
    const pace = isCurrent ? m.today.getDate() / FM.daysInMonth(key) : key < m.thisMonth ? 1 : 0;
    const unbudgeted = expense.filter((c) => !FM.budgetOf(m, c, key));
    return { key, budget, spent, left: budget - spent, groups: groupList, income: incomeCats, pace, isCurrent,
      uncategorized: s.uncategorized, uncategorizedCount: s.uncategorizedCount, other: s.other, otherCount: s.otherCount, unbudgetedCats: unbudgeted };
  };

  // Spending in one category over earlier months (for quick budget picks).
  FM.categoryHistory = (m, catName, key) => {
    const out = [];
    const firstMonth = m.tx.length ? m.tx[m.tx.length - 1].month : key;
    for (let i = 1; i <= 3; i++) {
      const k = FM.addMonths(key, -i);
      if (k < firstMonth && out.length) break; // no bank history that far back
      let sp = 0;
      for (const t of m.tx) if (t.month === k && t.entity === HOUSEHOLD && t.category === catName && FM.countsAsSpend(m, t)) sp -= t.amount;
      out.push({ key: k, spent: sp });
    }
    return out;
  };

  FM.meterState = (spent, budget, pace) => {
    if (!budget) return spent > 0 ? 'none' : 'ok';
    if (spent > budget) return 'over';
    if (spent / budget > 0.9 || (pace && spent / budget > pace + 0.15)) return 'warn';
    return 'ok';
  };

  // Things that need someone: floors, late bills, items to sort, bank logins.
  FM.attention = (m, hidden) => {
    const out = [];
    m.accounts.filter((a) => a.status === 'Below floor').forEach((a) => out.push({
      level: 'bad', title: a.name + ' is below its floor', sub: FM.money(a.balance) + ' vs ' + FM.money(a.floor) + ' floor', go: 'business'
    }));
    m.bills.filter((b) => b.status === 'Late').forEach((b) => out.push({
      level: 'bad', title: b.name + ' looks late', sub: FM.money(b.expected) + ' due on the ' + ordinal(b.dueDay) + (b.entity ? ' · ' + b.entity : ''), go: 'bills'
    }));
    const day = m.today.getDate();
    m.bills.filter((b) => b.status === 'Upcoming' && b.dueDay && b.dueDay >= day && b.dueDay - day <= 7).forEach((b) => out.push({
      level: 'warn', title: b.name + ' is due ' + (b.dueDay === day ? 'today' : 'on the ' + ordinal(b.dueDay)), sub: FM.money(b.expected) + ' from ' + b.paidFrom, go: 'bills'
    }));
    const stale = m.connections.filter((c) => c.lastUpdate && (m.today - c.lastUpdate) / 86400000 >= 2 && !(hidden || []).includes(c.uid));
    if (stale.length) out.push({
      level: 'warn', title: stale.length === 1 ? '1 bank connection stopped updating' : stale.length + ' bank connections stopped updating',
      sub: stale.map((c) => c.name + ' (' + FM.shortDate(c.lastUpdate) + ')').join(', ') + '. Sign in again in Tiller.', stale
    });
    const uncat = m.tx.filter((t) => !t.category && t.date >= new Date(m.today.getFullYear(), m.today.getMonth() - 1, 1)).length;
    const review = m.tx.filter((t) => m.reviewIds.has(t.id)).length;
    if (review) out.push({ level: 'info', title: review + ' transactions need a company', sub: 'The Treasurer could not tell whose they are.', go: 'feed', filter: 'review' });
    if (uncat) out.push({ level: 'info', title: uncat + ' transactions have no category', sub: 'Since the start of last month.', go: 'feed', filter: 'uncat' });
    return out;
  };

  FM.entityMonth = (m, entity, key) => {
    const rows = m.spend.filter((s) => s.entity === entity && s.month === key);
    const byType = {};
    rows.forEach((s) => { byType[s.type] = (byType[s.type] || 0) + s.amount; });
    const types = Object.entries(byType).map(([type, amount]) => ({ type, amount })).filter((x) => x.amount).sort((a, b) => b.amount - a.amount);
    const total = types.reduce((a, b) => a + b.amount, 0);
    const accounts = m.accounts.filter((a) => a.owner === entity && a.kind === 'Business');
    const cash = accounts.filter((a) => a.type === 'Checking' || a.type === 'Savings').reduce((s, a) => s + a.balance, 0);
    const p = m.payback.find((x) => x.entity === entity);
    const tx = m.tx.filter((t) => t.entity === entity && t.month === key);
    return { entity, types, total, accounts, cash, owed: p ? p.net : 0, tx };
  };

  function ordinal(n) {
    if (!n) return '?';
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  FM.ordinal = ordinal;
})();
