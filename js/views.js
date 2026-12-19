// The five screens. Each returns a DOM node built from the model; nothing here writes to the sheet.
(function () {
  const FM = window.FM;
  const h = FM.h;

  const chev = () => h('svg', { class: 'chev', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M9 6l6 6-6 6' }));
  const section = (title, link, ...kids) => h('section', { class: 'section' },
    h('div', { class: 'section-head' }, h('h2', { class: 'section-title', text: title }), link || null), kids);
  const chip = (word, level) => h('span', { class: 'chip' + (level ? ' is-' + level : '') }, level ? h('span', { class: 'chip-dot', 'aria-hidden': 'true' }) : null, word);
  const pct = (x) => Math.max(0, Math.min(100, x * 100)).toFixed(1) + '%';

  function meter(spent, budget, pace, large) {
    const state = FM.meterState(spent, budget, pace);
    const ratio = budget ? spent / budget : spent > 0 ? 1 : 0;
    const el = h('div', { class: 'meter' + (large ? ' meter-lg' : '') + ' is-' + state, role: 'img',
      'aria-label': budget ? FM.money0(spent) + ' spent of ' + FM.money0(budget) : FM.money0(spent) + ' spent, no budget' });
    el.append(h('div', { class: 'meter-fill', style: { width: pct(ratio) } }));
    if (pace && pace < 1 && budget) el.append(h('div', { class: 'meter-pace', style: { left: pct(pace) }, title: 'Where spending would be at an even pace' }));
    return el;
  }

  function monthSwitch(key, label, onChange, min, max) {
    const btn = (dir, d, name) => h('button', { class: 'month-btn', type: 'button', 'aria-label': name, disabled: (dir < 0 && min && key <= min) || (dir > 0 && max && key >= max),
      onclick: () => onChange(FM.addMonths(key, dir)) }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d })));
    return h('div', { class: 'month-switch' },
      btn(-1, 'M15 6l-6 6 6 6', 'Previous month'), h('h2', { text: label }), btn(1, 'M9 6l6 6-6 6', 'Next month'));
  }

  function txRow(t, act, m) {
    const cat = t.category || 'No category';
    const bits = [t.account];
    bits.push(cat);
    return h('button', { class: 'row', type: 'button', onclick: () => act.openTx(t) },
      h('div', { class: 'row-main' },
        h('p', { class: 'row-title', text: t.desc }),
        h('p', { class: 'row-sub', text: bits.join(' · ') })),
      h('div', { class: 'row-end' },
        h('p', { class: 'row-amt' + (t.amount > 0 ? ' pos' : ''), text: FM.moneySigned(t.amount) }),
        t.entity !== FM.HOUSEHOLD ? h('p', { class: 'row-amt-sub' }, chip(t.entity, 'entity')) :
          (m.reviewIds.has(t.id) ? h('p', { class: 'row-amt-sub' }, chip('Needs a company', 'warn')) : null)));
  }

  // ---------- Today ----------
  function today(ctx) {
    const { m, act, state } = ctx;
    const b = FM.budgetMonth(m, m.thisMonth);
    const s = m.summary;
    const root = h('div', {});

    const hero = h('div', { class: 'card hero', id: 'hero' });
    if (b.budget > 0) {
      const over = b.left < 0;
      hero.append(
        h('p', { class: 'hero-label', text: over ? 'Over budget in ' + FM.monthName(m.thisMonth) : 'Left to spend in ' + FM.monthName(m.thisMonth) }),
        h('p', { class: 'hero-value' + (over ? ' is-over' : ''), text: FM.money0(Math.abs(b.left)) }),
        h('p', { class: 'hero-sub', text: FM.money0(b.spent) + ' spent of ' + FM.money0(b.budget) + ' · ' + Math.round(b.pace * 100) + '% of the month gone' }),
        meter(b.spent, b.budget, b.pace, true),
        h('div', { class: 'meter-legend' }, h('span', { text: 'Household budget' }), h('span', { text: 'Dashed line = even pace' })));
    } else {
      hero.append(
        h('p', { class: 'hero-label', text: 'Household spending in ' + FM.monthName(m.thisMonth) }),
        h('p', { class: 'hero-value', text: FM.money0(b.spent) }),
        h('p', { class: 'hero-sub', text: 'No budget is set for this month yet.' }),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => act.go('budget') }, 'Set up the budget'));
    }
    root.append(hero);

    const tile = (label, value, note, id) => h('div', { class: 'card tile', id }, h('p', { class: 'tile-label', text: label }),
      h('p', { class: 'tile-value', text: value }), note ? h('p', { class: 'tile-note', text: note }) : null);
    const has = (k) => k in s && s[k] !== '';
    const tiles = h('div', { class: 'tiles' });
    if (has('Personal cash')) tiles.append(tile('Household cash', FM.money0(FM.num(s['Personal cash'])), 'Checking and savings', 'tile-home-cash'));
    if (has('Business cash')) tiles.append(tile('Business cash', FM.money0(FM.num(s['Business cash'])), 'All LLC checking', 'tile-biz-cash'));
    if (has('Credit card debt')) tiles.append(tile('Cards owed', FM.money0(FM.num(s['Credit card debt'])), 'Current card balances', 'tile-cards'));
    if (has('Owed to you by your LLCs')) tiles.append(tile('LLCs owe you', FM.money0(FM.num(s['Owed to you by your LLCs'])), 'Paid personally, not paid back', 'tile-owed'));
    if (tiles.childNodes.length) root.append(section('Money now', null, tiles));

    const att = FM.attention(m, state.hiddenWarnings);
    if (att.length) {
      const list = h('div', { class: 'card rows' });
      att.forEach((a) => {
        const icon = h('span', { class: 'alert-icon is-' + a.level, 'aria-hidden': 'true', text: a.level === 'info' ? 'i' : '!' });
        const body = h('div', { class: 'row-main' }, h('p', { class: 'row-title', text: a.title }), h('p', { class: 'row-sub', text: a.sub }));
        const label = a.level === 'bad' ? 'Problem: ' : a.level === 'warn' ? 'Heads up: ' : '';
        if (a.go) list.append(h('button', { class: 'row alert', type: 'button', 'aria-label': label + a.title, onclick: () => act.go(a.go, a.filter ? { feedFilter: a.filter } : null) }, icon, body, chev()));
        else list.append(h('div', { class: 'row alert' }, icon, body,
          a.stale ? h('button', { class: 'link-btn', type: 'button', onclick: () => act.hideWarnings(a.stale.map((c) => c.uid)) }, 'Hide') : null));
      });
      root.append(section('Needs attention', null, list));
    }

    const recent = m.tx.slice(0, 5);
    if (recent.length) {
      root.append(section('Latest', h('button', { class: 'section-link', type: 'button', onclick: () => act.go('feed') }, 'See all'),
        h('div', { class: 'card rows' }, recent.map((t) => txRow(t, act, m)))));
    }
    return root;
  }

  // ---------- Budget ----------
  function budget(ctx) {
    const { m, act, state } = ctx;
    const key = state.budgetMonth;
    const b = FM.budgetMonth(m, key);
    const first = m.budgetMonths[0] || FM.addMonths(m.thisMonth, -12);
    const root = h('div', {});
    root.append(monthSwitch(key, FM.monthLabel(key), (k) => act.set({ budgetMonth: k }), first, FM.addMonths(m.thisMonth, 12)));

    if (key > (m.budgetMonths[m.budgetMonths.length - 1] || key)) {
      root.append(h('p', { class: 'note', text: 'The sheet has no ' + FM.monthName(key) + ' column yet. These amounts carry over from the last month; saving a change adds the month to the sheet.' }));
    }

    const totals = h('div', { class: 'card card-pad', id: 'budget-totals' },
      h('div', { class: 'budget-totals' },
        h('div', {}, h('span', { class: 'k', text: 'Budget' }), h('span', { class: 'v', text: FM.money0(b.budget) })),
        h('div', {}, h('span', { class: 'k', text: 'Spent' }), h('span', { class: 'v', text: FM.money0(b.spent) })),
        b.budget > 0
          ? h('div', {}, h('span', { class: 'k', text: b.left < 0 ? 'Over' : 'Left' }), h('span', { class: 'v' + (b.left < 0 ? ' neg' : ''), text: FM.money0(Math.abs(b.left)) }))
          : h('div', {}, h('span', { class: 'k', text: 'Left' }), h('span', { class: 'v', text: '—' }))),
      meter(b.spent, b.budget, b.isCurrent ? b.pace : 0, true),
      h('div', { class: 'meter-legend' }, h('span', { text: b.budget > 0 ? 'Household only' : 'Household only · no budget set yet' }), b.isCurrent && b.budget > 0 ? h('span', { text: 'Dashed line = even pace' }) : null));
    root.append(totals);

    if (b.uncategorized > 0) {
      root.append(h('div', { class: 'section' }, h('div', { class: 'card rows' },
        h('button', { class: 'row alert', type: 'button', onclick: () => act.go('feed', { feedFilter: 'uncat' }) },
          h('span', { class: 'alert-icon is-warn', 'aria-hidden': 'true', text: '!' }),
          h('div', { class: 'row-main' }, h('p', { class: 'row-title', text: FM.money0(b.uncategorized) + ' has no category' }),
            h('p', { class: 'row-sub', text: b.uncategorizedCount + (b.uncategorizedCount === 1 ? ' transaction' : ' transactions') + '. Tap to sort them.' })), chev()))));
    }

    if (b.other > 0) {
      root.append(h('div', { class: 'section' }, h('div', { class: 'card rows' },
        h('button', { class: 'row alert', type: 'button', onclick: () => act.go('feed', { feedFilter: 'other', feedMonth: b.key }) },
          h('span', { class: 'alert-icon is-info', 'aria-hidden': 'true', text: 'i' }),
          h('div', { class: 'row-main' }, h('p', { class: 'row-title', text: FM.money0(b.other) + ' of spending has no budget category' }),
            h('p', { class: 'row-sub', text: b.otherCount + (b.otherCount === 1 ? ' transaction the Treasurer counts as spending, but Tiller files' : ' transactions the Treasurer counts as spending, but Tiller files') + ' under a non-spending category like Transfer. Tap to check.' })), chev()))));
    }

    if (!b.groups.length) root.append(h('div', { class: 'card empty', text: 'No household spending or budget for this month.' }));
    b.groups.forEach((g) => {
      const card = h('div', { class: 'card' });
      g.items.forEach((it) => card.append(catRow(it, b, key, act)));
      root.append(section(g.name, null, card));
    });

    if (b.unbudgetedCats.length) {
      const sel = h('select', { class: 'select', 'aria-label': 'Add a budget for a category' },
        h('option', { value: '', text: 'Add a budget for…' }), b.unbudgetedCats.map((c) => h('option', { value: c.name, text: c.name })));
      sel.addEventListener('change', () => { if (sel.value) act.openBudget(sel.value, key); sel.value = ''; });
      root.append(section('More categories', null, sel));
    }

    if (b.income.length) {
      const card = h('div', { class: 'card rows' });
      b.income.forEach((x) => card.append(h('button', { class: 'row', type: 'button', onclick: () => act.openBudget(x.cat.name, key) },
        h('div', { class: 'row-main' }, h('p', { class: 'row-title', text: x.cat.name }),
          h('p', { class: 'row-sub', text: x.budget ? 'Expected ' + FM.money0(x.budget) : 'No amount expected' })),
        h('div', { class: 'row-end' }, h('p', { class: 'row-amt pos', text: FM.money0(x.got) }), h('p', { class: 'row-amt-sub', text: 'received' })), chev())));
      root.append(section('Income', null, card));
    }
    return root;
  }

  function catRow(it, b, key, act) {
    const state = FM.meterState(it.spent, it.budget, b.isCurrent ? b.pace : 0);
    const left = it.budget - it.spent;
    const leftText = !it.budget ? 'No budget' : left < 0 ? FM.money0(-left) + ' over' : FM.money0(left) + ' left';
    const word = state === 'over' ? chip('Over', 'bad') : state === 'warn' ? chip(left < 0.5 ? 'Used up' : 'Close', 'warn') : null;
    return h('button', { class: 'cat', type: 'button', id: 'cat-' + it.cat.name.replace(/[^A-Za-z0-9]+/g, '-'), onclick: () => act.openBudget(it.cat.name, key) },
      h('div', { class: 'cat-top' }, h('span', { class: 'cat-name', text: it.cat.name }),
        h('span', { class: 'cat-nums' }, h('strong', { text: FM.money0(it.spent) }), it.budget ? ' of ' + FM.money0(it.budget) : '')),
      meter(it.spent, it.budget, 0, false),
      h('div', { class: 'cat-left' }, h('span', { class: state === 'over' ? 'is-over' : '', text: leftText }), word));
  }

  // ---------- Feed ----------
  function feed(ctx) {
    const { m, act, state } = ctx;
    const root = h('div', {});
    const search = h('input', { class: 'search', type: 'search', placeholder: 'Search transactions', 'aria-label': 'Search transactions', value: state.feedQuery || '', autocomplete: 'off' });
    let timer = null;
    search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => act.set({ feedQuery: search.value, feedLimit: 60 }, { keepFocus: 'feed-search' }), 250); });
    search.id = 'feed-search';
    root.append(search);

    const filters = [['all', 'All'], ['home', 'Household'], ['biz', 'Business'], ['uncat', 'No category'], ['review', 'Needs a company'], ['income', 'Money in']];
    if (state.feedFilter === 'other') filters.push(['other', 'Spending, no budget category · ' + FM.monthName(state.feedMonth || m.thisMonth)]);
    root.append(h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter' },
      filters.map(([k, label]) => h('button', { class: 'filter', type: 'button', 'aria-pressed': state.feedFilter === k ? 'true' : 'false',
        onclick: () => act.set({ feedFilter: k, feedLimit: 60 }) }, label))));

    const q = (state.feedQuery || '').trim().toLowerCase();
    const f = state.feedFilter || 'all';
    const list = m.tx.filter((t) => {
      if (f === 'home' && t.entity !== FM.HOUSEHOLD) return false;
      if (f === 'biz' && t.entity === FM.HOUSEHOLD) return false;
      if (f === 'uncat' && t.category) return false;
      if (f === 'review' && !m.reviewIds.has(t.id)) return false;
      if (f === 'income' && t.amount <= 0) return false;
      if (f === 'other' && !(t.month === (state.feedMonth || m.thisMonth) && FM.isOtherSpend(m, t))) return false;
      if (q && !(t.desc + ' ' + t.category + ' ' + t.account + ' ' + t.entity + ' ' + Math.abs(t.amount).toFixed(2)).toLowerCase().includes(q)) return false;
      return true;
    });
    if (!list.length) { root.append(h('div', { class: 'card empty', text: 'Nothing matches.' })); return root; }

    const shown = list.slice(0, state.feedLimit || 60);
    let day = null, card = null;
    shown.forEach((t) => {
      if (t.day !== day) {
        day = t.day;
        root.append(h('h3', { class: 'day-head', text: FM.dayHeading(t.date, m.today) }));
        card = h('div', { class: 'card rows' });
        root.append(card);
      }
      card.append(txRow(t, act, m));
    });
    if (list.length > shown.length) root.append(h('button', { class: 'more-btn', type: 'button', onclick: () => act.set({ feedLimit: (state.feedLimit || 60) + 100 }) }, 'Show more (' + (list.length - shown.length) + ' left)'));
    return root;
  }

  // ---------- Bills ----------
  function bills(ctx) {
    const { m } = ctx;
    const root = h('div', {});
    const counts = { Paid: 0, Upcoming: 0, Late: 0 };
    m.bills.forEach((b) => { if (b.status in counts) counts[b.status]++; });
    root.append(h('p', { class: 'muted', text: FM.monthLabel(m.thisMonth) + ': ' + counts.Paid + ' paid, ' + counts.Upcoming + ' coming up, ' + counts.Late + ' late' }));

    const order = { Late: 0, Upcoming: 1, 'Check Bilt': 2, Paid: 3 };
    const sorted = m.bills.slice().sort((a, b) => ((order[a.status] ?? 2) - (order[b.status] ?? 2)) || ((a.dueDay || 99) - (b.dueDay || 99)));
    const card = h('div', { class: 'card rows', id: 'bills-list' });
    sorted.forEach((b) => {
      const level = b.status === 'Paid' ? 'good' : b.status === 'Late' ? 'bad' : b.status === 'Upcoming' ? '' : 'warn';
      const partial = b.paid > 0 && b.paid < b.expected * 0.95;
      card.append(h('div', { class: 'row' },
        h('div', { class: 'row-main' },
          h('p', { class: 'row-title', text: b.name }),
          h('p', { class: 'row-sub', text: [b.entity, b.dueDay ? 'due the ' + FM.ordinal(b.dueDay) : '', b.paidFrom ? 'from ' + b.paidFrom : ''].filter(Boolean).join(' · ') })),
        h('div', { class: 'row-end' },
          h('p', { class: 'row-amt', text: FM.money(b.expected) }),
          h('p', { class: 'row-amt-sub' }, partial ? 'Paid ' + FM.money(b.paid) + ' ' : '', chip(b.status || 'Unknown', level)))));
    });
    if (!m.bills.length) card.append(h('div', { class: 'empty', text: 'No bills on the TR Bills tab.' }));
    root.append(section('Bills this month', null, card));

    const owed = m.payback.filter((p) => Math.abs(p.net) >= 0.5).sort((a, b) => b.net - a.net);
    if (owed.length) {
      const max = Math.max(...owed.map((p) => Math.abs(p.net)));
      const ul = h('ul', { class: 'hbars', id: 'payback-bars' });
      owed.forEach((p) => ul.append(h('li', { class: 'hbar' },
        h('span', { class: 'hbar-label', text: p.entity + (p.net < 0 ? ' (you owe it)' : '') }),
        h('span', { class: 'hbar-val', text: FM.money0(Math.abs(p.net)) }),
        h('div', { class: 'hbar-track' }, h('div', { class: 'hbar-fill' + (p.net < 0 ? ' is-neg' : ''), style: { width: pct(Math.abs(p.net) / max) } })))));
      root.append(section('What the LLCs owe you', null, h('div', { class: 'card' }, ul,
        h('p', { class: 'note', style: { padding: '0 16px' }, text: 'Costs paid personally for each company, less what it paid back. Blue: it owes you. Red: you owe it.' }))));
    }
    return root;
  }

  // ---------- Business ----------
  function business(ctx) {
    const { m, act, state } = ctx;
    const key = state.bizMonth;
    const root = h('div', {});
    root.append(monthSwitch(key, FM.monthLabel(key), (k) => act.set({ bizMonth: k }), null, m.thisMonth));
    if (!m.entities.length) { root.append(h('div', { class: 'card empty', text: 'No companies found on the TR Accounts tab.' })); return root; }

    const all = m.entities.map((e) => FM.entityMonth(m, e, key))
      .filter((x) => x.accounts.length || x.total || Math.abs(x.owed) >= 0.5)
      .sort((a, b) => b.total - a.total || b.cash - a.cash);
    all.forEach((x) => {
      const card = h('div', { class: 'card section', id: 'entity-' + x.entity.replace(/[^A-Za-z0-9]+/g, '-') });
      const below = x.accounts.some((a) => a.status === 'Below floor');
      card.append(h('div', { class: 'entity-head' }, h('h3', { class: 'entity-name', text: x.entity }), below ? chip('Below floor', 'bad') : x.accounts.length ? chip('Cash OK', 'good') : null));
      x.accounts.forEach((a) => {
        const kind = a.type === 'Mortgage' ? 'Mortgage owed' : a.type === 'Card' ? 'Card owed' : '';
        card.append(h('div', { class: 'kv' },
          h('span', { class: 'k' }, kind ? kind + ' · ' + a.name : a.name,
            a.floor != null && !kind ? h('span', { class: 'kv-note', text: 'Cash floor ' + FM.money0(a.floor) }) : null),
          h('span', { class: 'v' + (a.status === 'Below floor' ? ' is-low' : ''), text: FM.money0(a.balance) })));
      });
      card.append(h('div', { class: 'kv' }, h('span', { class: 'k', text: 'Spent in ' + FM.monthName(key) }), h('span', { class: 'v', text: FM.money0(x.total) })));
      if (Math.abs(x.owed) >= 0.5) card.append(h('div', { class: 'kv' }, h('span', { class: 'k', text: x.owed >= 0 ? 'Owes you' : 'You owe it' }), h('span', { class: 'v', text: FM.money0(Math.abs(x.owed)) })));
      if (x.types.length) {
        const max = x.types[0].amount;
        const ul = h('ul', { class: 'hbars', 'aria-label': 'Spending by type' });
        x.types.slice(0, 5).forEach((t) => ul.append(h('li', { class: 'hbar' },
          h('span', { class: 'hbar-label', text: t.type }), h('span', { class: 'hbar-val', text: FM.money0(t.amount) }),
          h('div', { class: 'hbar-track' }, h('div', { class: 'hbar-fill', style: { width: pct(t.amount / max) } })))));
        card.append(ul);
      }
      const open = state.openEntity === x.entity;
      if (x.tx.length) {
        card.append(h('div', { class: 'entity-foot' }, h('button', { class: 'link-btn', type: 'button', 'aria-expanded': open ? 'true' : 'false',
          onclick: () => act.set({ openEntity: open ? null : x.entity }) }, open ? 'Hide transactions' : 'Show ' + x.tx.length + (x.tx.length === 1 ? ' transaction' : ' transactions'))));
        if (open) card.append(h('div', { class: 'rows' }, x.tx.map((t) => txRow(t, act, m))));
      }
      root.append(card);
    });
    return root;
  }

  FM.views = { today, budget, feed, bills, business, meter };
})();
