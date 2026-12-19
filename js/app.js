// Starts the app: sign-in, loading, screen switching, and every write to the sheet.
(function () {
  const FM = window.FM;
  const h = FM.h;
  const K = { sheet: 'fm_sheet', cache: 'fm_cache', tab: 'fm_tab', demo: 'fm_demo', hidden: 'fm_hidden_warnings' };

  const state = {
    tab: FM.store.get(K.tab, 'today'),
    budgetMonth: null, bizMonth: null,
    feedFilter: 'all', feedQuery: '', feedLimit: 60, openEntity: null,
    hiddenWarnings: FM.store.get(K.hidden, [])
  };
  let model = null, loadedAt = 0, loading = false, backend = null, demo = false, lastError = null;

  const $ = (id) => document.getElementById(id);

  function sheetIdFrom(text) {
    const s = String(text || '').trim();
    const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
    if (m) return m[1];
    if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) return s;
    return null;
  }

  // ---------- Rendering ----------
  function setSub() {
    const sub = $('topbar-sub');
    if (demo) { sub.textContent = 'Demo data · made-up numbers'; return; }
    if (!model) { sub.textContent = loading ? 'Loading…' : ''; return; }
    const bank = model.summary['Last bank refresh'];
    const bankDate = FM.toDate(bank);
    sub.textContent = 'Updated ' + FM.ago(loadedAt) + (bankDate ? ' · banks ' + FM.shortDate(bankDate) : '');
  }

  function render(opts) {
    $('tabbar').hidden = false;
    $('btn-refresh').hidden = false;
    $('btn-settings').hidden = false;
    document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false'));
    const titles = { today: 'Fleet Money', budget: 'Budget', feed: 'Feed', bills: 'Bills', business: 'Business' };
    $('topbar-title').textContent = titles[state.tab] || 'Fleet Money';
    setSub();
    const view = $('view');
    if (!model) { view.replaceChildren(h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })); return; }
    const scroll = opts && opts.keepScroll ? window.scrollY : 0;
    view.replaceChildren(FM.views[state.tab](ctx()));
    if (opts && opts.keepFocus) {
      const el = document.getElementById(opts.keepFocus);
      if (el) { el.focus(); const v = el.value; el.value = ''; el.value = v; }
    }
    window.scrollTo(0, scroll);
  }

  function banner(text, action, isError) {
    const b = $('banner');
    if (!text) { b.hidden = true; b.replaceChildren(); return; }
    b.hidden = false;
    b.classList.toggle('is-error', !!isError);
    b.replaceChildren(h('span', { text }), action ? h('button', { class: 'btn btn-primary', type: 'button', style: { flex: 'none', height: '40px', padding: '0 14px' }, onclick: action.fn }, action.label) : null);
  }

  function ctx() {
    return {
      m: model, state, act,
      info: { sheetId: FM.store.get(K.sheet, ''), email: FM.auth.email(), demo, hiddenCount: state.hiddenWarnings.length }
    };
  }

  // ---------- Loading ----------
  async function refresh(opts) {
    if (loading) return;
    if (!backend) return;
    if (backend.kind === 'sheets' && !FM.auth.token()) {
      if (opts && opts.interactive) FM.auth.signIn();
      else banner('Sign in with Google to load the latest numbers.', { label: 'Sign in', fn: () => FM.auth.signIn() });
      return;
    }
    loading = true;
    $('btn-refresh').classList.add('spinning');
    setSub();
    try {
      const raw = await backend.load();
      model = FM.buildModel(raw, new Date());
      loadedAt = Date.now();
      lastError = null;
      if (!state.budgetMonth) state.budgetMonth = model.thisMonth;
      if (!state.bizMonth) state.bizMonth = model.thisMonth;
      if (backend.kind === 'sheets') FM.store.set(K.cache, { at: loadedAt, raw }) || FM.store.del(K.cache);
      banner(model.warnings.length ? model.warnings.join(' ') : null, null, true);
      render({ keepScroll: true });
    } catch (e) {
      lastError = e;
      handleError(e);
    } finally {
      loading = false;
      $('btn-refresh').classList.remove('spinning');
      setSub();
    }
  }

  function handleError(e) {
    if (e.code === 'auth') {
      FM.auth.expire();
      banner('Your Google sign-in ran out. Sign in again to keep going.', { label: 'Sign in', fn: () => FM.auth.signIn() });
    } else if (e.code === 'forbidden' || e.code === 'notfound') {
      banner(e.message, { label: 'Settings', fn: () => FM.sheets.settings(ctx()) }, true);
    } else {
      banner(e.message || 'Something went wrong loading the sheet.', { label: 'Try again', fn: () => refresh({ interactive: true }) }, true);
    }
  }

  // Runs one change against the sheet, then reloads so every screen shows what the sheet now says.
  async function write(label, fn) {
    if (backend.kind === 'sheets' && !FM.auth.token()) {
      FM.toast('Sign in again first, then redo the change.', { error: true, ms: 4000 });
      banner('Your Google sign-in ran out.', { label: 'Sign in', fn: () => FM.auth.signIn() });
      return false;
    }
    try {
      FM.toast(label + '…', { ms: 10000 });
      await fn();
      FM.toast(demo ? 'Saved (demo only)' : 'Saved to the Tiller sheet');
      await refresh();
      return true;
    } catch (e) {
      FM.toast(e.message || 'Could not save.', { error: true, ms: 5000 });
      if (e.code === 'auth') handleError(e);
      return false;
    }
  }

  // ---------- Actions the screens can call ----------
  const act = {
    go(tab, patch) {
      state.tab = tab;
      Object.assign(state, patch || {});
      FM.store.set(K.tab, tab);
      render();
      $('view').focus({ preventScroll: true });
    },
    set(patch, opts) { Object.assign(state, patch); render(Object.assign({ keepScroll: true }, opts || {})); },
    openTx(t) { FM.sheets.editTx(ctx(), t); },
    openBudget(cat, key) { FM.sheets.editBudget(ctx(), cat, key); },
    saveTx(t, changes) {
      return write('Saving', async () => {
        if ('category' in changes) await backend.setTxCategory(t.id, changes.category);
        if (changes.override) await backend.setOverride(t.id, changes.override.entity, changes.override.type, changes.override.note);
      });
    },
    saveBudget(cat, key, value, follow) {
      const changes = [{ category: cat, monthKey: key, value }];
      if (follow) {
        // Later months that exist in the sheet go back to "same as the month before".
        model.budgetMonths.filter((k) => k > key).forEach((k) => changes.push({ category: cat, monthKey: k, follow: true }));
      }
      return write('Saving budget', () => backend.setBudgets(changes));
    },
    moveBudget(from, to, key, amount, fromBudget, toBudget) {
      return write('Moving ' + FM.money0(amount), () => backend.setBudgets([
        { category: from, monthKey: key, value: Math.round((fromBudget - amount) * 100) / 100 },
        { category: to, monthKey: key, value: Math.round((toBudget + amount) * 100) / 100 }
      ]));
    },
    hideWarnings(uids) {
      state.hiddenWarnings = uids ? Array.from(new Set(state.hiddenWarnings.concat(uids))) : [];
      FM.store.set(K.hidden, state.hiddenWarnings);
      render({ keepScroll: true });
    },
    setSheet(text) {
      const id = sheetIdFrom(text);
      if (!id) { FM.toast('That does not look like a Google Sheets link.', { error: true }); return false; }
      FM.store.set(K.sheet, id);
      FM.store.del(K.cache);
      model = null;
      backend = new FM.SheetsBackend(id);
      render();
      refresh({ interactive: true });
      return true;
    },
    signOut() {
      FM.auth.signOut();
      FM.store.del(K.cache);
      model = null;
      FM.sheets.close();
      start();
    },
    switchAccount() { FM.auth.expire(); FM.store.del(K.cache); FM.auth.signIn({ chooseAccount: true }); },
    leaveDemo() { FM.store.del(K.demo); location.replace(location.pathname); }
  };

  // ---------- First-run screens ----------
  function setupScreen(kind) {
    $('tabbar').hidden = true;
    $('btn-refresh').hidden = true;
    $('btn-settings').hidden = true;
    $('topbar-title').textContent = 'Fleet Money';
    $('topbar-sub').textContent = '';
    const demoBtn = h('button', { class: 'btn', type: 'button', onclick: () => { FM.store.set(K.demo, true); location.replace(location.pathname); } }, 'Try it with made-up numbers');
    let body;
    if (kind === 'noclient') {
      body = [h('h2', { text: 'Almost ready' }),
        h('p', { text: 'This copy of the app has no Google sign-in key yet. Follow the setup steps in the README, then put the client ID in js/config.js.' }), demoBtn];
    } else if (kind === 'nosheet') {
      const link = h('input', { class: 'input', id: 'setup-sheet', placeholder: 'https://docs.google.com/spreadsheets/d/…', autocomplete: 'off', 'aria-label': 'Tiller sheet link' });
      body = [h('h2', { text: 'Connect your Tiller sheet' }),
        h('p', { text: 'Paste the link to the Tiller Google Sheet. You only do this once on this phone. Then you sign in with the Google account that can open that sheet.' }),
        h('label', { class: 'field' }, h('span', { class: 'field-label', text: 'Tiller sheet link' }), link),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => act.setSheet(link.value) }, 'Connect and sign in'), demoBtn];
    }
    $('view').replaceChildren(h('div', { class: 'setup' }, body));
  }

  // ---------- Boot ----------
  function start() {
    banner(null);
    const params = new URLSearchParams(location.search);
    if (params.get('demo') === '1') FM.store.set(K.demo, true);
    if (params.get('sheet')) {
      const id = sheetIdFrom(params.get('sheet'));
      if (id) FM.store.set(K.sheet, id);
    }
    if (params.has('sheet') || params.has('demo')) history.replaceState(null, '', location.pathname + location.hash);

    demo = !!FM.store.get(K.demo, false);
    if (demo) {
      backend = new FM.DemoBackend();
      render();
      refresh();
      return;
    }

    const result = FM.auth.handleRedirect();
    if (result && result.error) banner(result.error, { label: 'Try again', fn: () => FM.auth.signIn() }, true);
    if (result && result.ok) FM.auth.loadEmail();

    if (!FM.auth.isConfigured()) { setupScreen('noclient'); return; }
    const sheetId = FM.store.get(K.sheet, '');
    if (!sheetId) { setupScreen('nosheet'); return; }
    backend = new FM.SheetsBackend(sheetId);

    // Show the last saved copy right away, then fetch fresh numbers.
    const cache = FM.store.get(K.cache, null);
    if (cache && cache.raw) {
      try {
        model = FM.buildModel(cache.raw, new Date());
        loadedAt = cache.at;
        state.budgetMonth = state.budgetMonth || model.thisMonth;
        state.bizMonth = state.bizMonth || model.thisMonth;
      } catch (e) { model = null; }
    }
    render();
    if (FM.auth.token()) refresh();
    else if (!(result && result.error) && !FM.auth.recentlyTried()) FM.auth.signIn();
    else banner('Sign in with Google to load the latest numbers.', { label: 'Sign in', fn: () => FM.auth.signIn() });
  }

  // Tabs and header buttons
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => act.go(b.dataset.tab)));
  $('btn-refresh').addEventListener('click', () => refresh({ interactive: true }));
  $('btn-settings').addEventListener('click', () => { if (backend || demo) FM.sheets.settings(ctx()); });

  // Coming back to the app after a while: reload if the numbers are older than 10 minutes.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !backend) return;
    setSub();
    if (Date.now() - loadedAt > 10 * 60 * 1000) {
      if (backend.kind === 'demo' || FM.auth.token()) refresh();
      else if (!FM.auth.recentlyTried()) FM.auth.signIn();
    }
  });
  setInterval(setSub, 60000);

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  start();
  FM.app = { state, act, get model() { return model; }, get lastError() { return lastError; } };
})();
