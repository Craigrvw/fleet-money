// Pop-up panels: fix a transaction, set a budget, settings. Saving calls back into app.js, which writes.
(function () {
  const FM = window.FM;
  const h = FM.h;

  function open(build) {
    const dlg = document.getElementById('sheet');
    dlg.replaceChildren(h('div', { class: 'sheet-inner' }, h('div', { class: 'sheet-grab', 'aria-hidden': 'true' }), build(close)));
    if (!dlg.open) dlg.showModal();
    return dlg;
  }
  function close() { const dlg = document.getElementById('sheet'); if (dlg.open) dlg.close(); }

  // Tap outside the panel to close it.
  document.addEventListener('DOMContentLoaded', () => {
    const dlg = document.getElementById('sheet');
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  });

  const field = (label, control) => h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), control);

  // ---------- A transaction ----------
  function editTx(ctx, t) {
    const { m, act } = ctx;
    open((close) => {
      const groups = {};
      m.categories.forEach((c) => { (groups[c.group] = groups[c.group] || []).push(c.name); });
      const catSel = h('select', { class: 'select', id: 'tx-category' },
        h('option', { value: '', text: 'No category' }),
        Object.keys(groups).sort().map((g) => h('optgroup', { label: g }, groups[g].map((n) => h('option', { value: n, text: n })))));
      if (t.category && !m.catByName[t.category]) catSel.append(h('option', { value: t.category, text: t.category + ' (not on Categories tab)' }));
      catSel.value = t.category;

      const ov = m.overrides[t.id];
      const entSel = h('select', { class: 'select', id: 'tx-entity' },
        h('option', { value: FM.HOUSEHOLD, text: 'Household (Personal)' }),
        m.entities.map((e) => h('option', { value: e, text: e })));
      if (t.entity && t.entity !== FM.HOUSEHOLD && !m.entities.includes(t.entity)) entSel.append(h('option', { value: t.entity, text: t.entity }));
      entSel.value = t.entity || FM.HOUSEHOLD;

      const typeList = h('datalist', { id: 'type-list' }, m.types.map((x) => h('option', { value: x })));
      const typeIn = h('input', { class: 'input', id: 'tx-type', list: 'type-list', value: (ov && ov.type) || t.etype || '', placeholder: 'Mortgage, Repairs, Supplies…', autocomplete: 'off' });
      const noteIn = h('input', { class: 'input', id: 'tx-note', value: (ov && ov.note) || '', placeholder: 'Optional', autocomplete: 'off' });

      const save = h('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
      save.addEventListener('click', async () => {
        const changes = {};
        if (catSel.value !== t.category) changes.category = catSel.value;
        const entChanged = entSel.value !== t.entity || (typeIn.value.trim() !== ((ov && ov.type) || t.etype || '')) || (noteIn.value.trim() !== ((ov && ov.note) || ''));
        if (entChanged) changes.override = { entity: entSel.value, type: typeIn.value.trim() || (entSel.value === FM.HOUSEHOLD ? 'Expense' : ''), note: noteIn.value.trim() };
        if (!Object.keys(changes).length) { close(); return; }
        save.disabled = true; save.textContent = 'Saving…';
        const ok = await act.saveTx(t, changes);
        if (ok) close(); else { save.disabled = false; save.textContent = 'Save'; }
      });

      return h('div', {},
        h('h2', { class: 'sheet-title', id: 'sheet-title', text: t.desc }),
        h('p', { class: 'sheet-sub', text: FM.moneySigned(t.amount) + ' · ' + t.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) }),
        h('dl', { class: 'detail-grid' },
          h('dt', { text: 'Account' }), h('dd', { text: t.account }),
          t.institution ? [h('dt', { text: 'Bank' }), h('dd', { text: t.institution })] : null,
          h('dt', { text: 'Belongs to' }), h('dd', { text: t.entity === FM.HOUSEHOLD ? 'Household' : t.entity })),
        field('Category (Tiller)', catSel),
        h('hr', { class: 'divider' }),
        field('Belongs to', entSel),
        field('Type for the Treasurer', typeIn), typeList,
        field('Note', noteIn),
        h('p', { class: 'note', text: 'Category goes on the Transactions tab. "Belongs to" goes on the TR Overrides tab, so the Treasurer counts it for that company.' }),
        h('div', { class: 'btns' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'), save));
    });
  }

  // ---------- A budget line ----------
  function editBudget(ctx, catName, key) {
    const { m, act } = ctx;
    const cat = m.catByName[catName];
    if (!cat) return;
    const isIncome = cat.type === 'Income';
    const b = FM.budgetMonth(m, key);
    const spent = isIncome ? (FM.householdSpend(m, key).income[catName] || 0) : (FM.householdSpend(m, key).byCat[catName] || 0);
    const hist = FM.categoryHistory(m, catName, key).map((x) => ({ ...x, spent: isIncome ? -x.spent : x.spent }));
    const avg = hist.reduce((a, x) => a + x.spent, 0) / hist.length;
    const current = FM.budgetOf(m, cat, key);

    open((close) => {
      const amt = h('input', { class: 'input input-money', id: 'budget-amount', inputmode: 'decimal', value: current ? String(Math.round(current * 100) / 100) : '', placeholder: '0', autocomplete: 'off', 'aria-label': 'Budget amount' });
      const setAmt = (v) => { amt.value = String(Math.round(v)); amt.focus(); };
      const follow = h('input', { type: 'checkbox', id: 'budget-follow', checked: true });

      const save = h('button', { class: 'btn btn-primary', type: 'button' }, 'Save budget');
      save.addEventListener('click', async () => {
        const v = FM.num(amt.value);
        if (v < 0) { FM.toast('Use a positive amount.', { error: true }); return; }
        save.disabled = true; save.textContent = 'Saving…';
        const ok = await act.saveBudget(catName, key, v, follow.checked);
        if (ok) close(); else { save.disabled = false; save.textContent = 'Save budget'; }
      });

      // Move money in from another category that has room left.
      const donors = b.groups.flatMap((g) => g.items).filter((it) => it.cat.name !== catName && it.budget - it.spent > 0)
        .sort((a, c) => (c.budget - c.spent) - (a.budget - a.spent));
      let moveBox = null;
      if (!isIncome && donors.length) {
        const from = h('select', { class: 'select', id: 'move-from' }, donors.map((d) => h('option', { value: d.cat.name, text: d.cat.name + ' (' + FM.money0(d.budget - d.spent) + ' left)' })));
        const howMuch = h('input', { class: 'input', id: 'move-amount', inputmode: 'decimal', placeholder: 'Amount', autocomplete: 'off' });
        const moveBtn = h('button', { class: 'btn', type: 'button' }, 'Move it');
        moveBtn.addEventListener('click', async () => {
          const v = FM.num(howMuch.value);
          const d = donors.find((x) => x.cat.name === from.value);
          if (!v || v <= 0) { FM.toast('Type an amount to move.', { error: true }); return; }
          if (v > d.budget) { FM.toast(d.cat.name + ' only has ' + FM.money0(d.budget) + ' budgeted.', { error: true }); return; }
          moveBtn.disabled = true; moveBtn.textContent = 'Moving…';
          const ok = await act.moveBudget(d.cat.name, catName, key, v, d.budget, current);
          if (ok) close(); else { moveBtn.disabled = false; moveBtn.textContent = 'Move it'; }
        });
        moveBox = h('div', {}, h('hr', { class: 'divider' }),
          h('h3', { class: 'field-label', text: 'Or move money here from another category' }),
          field('From', from), field('Amount', howMuch), h('div', { class: 'btns' }, moveBtn));
      }

      return h('div', {},
        h('h2', { class: 'sheet-title', id: 'sheet-title', text: catName }),
        h('p', { class: 'sheet-sub', text: FM.monthLabel(key) + ' · ' + cat.group }),
        h('div', { class: 'stats3' },
          h('div', {}, h('span', { class: 'k', text: isIncome ? 'Received' : 'Spent' }), h('span', { class: 'v', text: FM.money0(spent) })),
          h('div', {}, h('span', { class: 'k', text: FM.monthShort(hist[0].key) }), h('span', { class: 'v', text: FM.money0(hist[0].spent) })),
          h('div', {}, h('span', { class: 'k', text: '3-month avg' }), h('span', { class: 'v', text: FM.money0(avg) }))),
        field(isIncome ? 'Expected each month' : 'Budget for ' + FM.monthName(key), amt),
        h('div', { class: 'quick' },
          hist[0].spent > 0 ? h('button', { type: 'button', onclick: () => setAmt(hist[0].spent) }, FM.monthShort(hist[0].key) + ': ' + FM.money0(hist[0].spent)) : null,
          avg > 0 ? h('button', { type: 'button', onclick: () => setAmt(avg) }, 'Average: ' + FM.money0(avg)) : null,
          h('button', { type: 'button', onclick: () => setAmt(0) }, 'No budget')),
        h('label', { class: 'check' }, follow, h('span', { text: 'Later months use this amount too' })),
        h('div', { class: 'btns' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'), save),
        moveBox);
    });
  }

  // ---------- Settings ----------
  function settings(ctx) {
    const { act, info } = ctx;
    open((close) => {
      const link = h('input', { class: 'input', id: 'sheet-link', value: info.sheetId ? 'https://docs.google.com/spreadsheets/d/' + info.sheetId : '', placeholder: 'Paste the Tiller sheet link', autocomplete: 'off' });
      return h('div', {},
        h('h2', { class: 'sheet-title', id: 'sheet-title', text: 'Settings' }),
        h('p', { class: 'sheet-sub', text: info.demo ? 'Demo mode: made-up numbers, nothing is saved to Google.' : (info.email ? 'Signed in as ' + info.email : 'Not signed in') }),
        info.demo ? null : field('Tiller sheet', link),
        info.demo ? null : h('div', { class: 'btns' }, h('button', { class: 'btn', type: 'button', onclick: () => { if (act.setSheet(link.value)) close(); } }, 'Use this sheet')),
        info.sheetId && !info.demo ? h('p', { class: 'note' }, h('a', { href: 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(info.sheetId), target: '_blank', rel: 'noopener', text: 'Open the sheet in Google Sheets' })) : null,
        h('hr', { class: 'divider' }),
        info.hiddenCount ? h('div', { class: 'btns' }, h('button', { class: 'btn', type: 'button', onclick: () => { act.hideWarnings(null); close(); } }, 'Show hidden bank warnings (' + info.hiddenCount + ')')) : null,
        info.demo ? h('div', { class: 'btns' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: act.leaveDemo }, 'Leave demo')) :
          h('div', { class: 'btns' },
            h('button', { class: 'btn', type: 'button', onclick: act.switchAccount }, 'Switch Google account'),
            h('button', { class: 'btn btn-danger', type: 'button', onclick: act.signOut }, 'Sign out')),
        h('p', { class: 'note', style: { 'margin-top': '16px' }, text: 'Sign out also clears the saved copy of your numbers from this phone. Version ' + (window.FM_CONFIG.version || '') }),
        h('div', { class: 'btns' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Close')));
    });
  }

  FM.sheets = { editTx, editBudget, settings, close };
})();
