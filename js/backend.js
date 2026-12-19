// Talks to the Tiller Google Sheet. Reads are one batch call; each write re-reads the row it changes first.
(function () {
  const FM = window.FM;

  // Everything the app reads, in one request. Keys become raw.<key>.
  FM.RANGES = {
    summary: "'TR Summary'!A1:B60",
    accounts: "'TR Accounts'!A1:I100",
    bills: "'TR Bills'!A1:I100",
    payback: "'TR Payback'!A1:G40",
    spend: "'TR Spend'!A1:D3000",
    review: "'TR Review'!A1:E2000",
    categories: 'Categories!A1:BZ300',
    tx: 'Transactions!A1:L',
    taggedId: "'TR Tagged'!E1:E",
    taggedEnt: "'TR Tagged'!L1:M",
    overrides: "'TR Overrides'!A1:D",
    tillerAccounts: 'Accounts!A1:N300'
  };

  function apiError(res, body) {
    const msg = (body && body.error && body.error.message) || ('Google Sheets answered ' + res.status);
    const e = new Error(msg);
    e.code = res.status === 401 ? 'auth' : res.status === 403 ? 'forbidden' : res.status === 404 ? 'notfound' : 'api';
    const tab = /parse range: '?([^'!]+)'?!/.exec(msg);
    if (e.code === 'auth') e.message = 'Your Google sign-in expired.';
    else if (e.code === 'forbidden' && /has not been used|is disabled/i.test(msg)) e.message = 'The Google Sheets API is turned off in the Google Cloud project. Turn it on (setup step 2).';
    else if (e.code === 'forbidden') e.message = 'This Google account cannot open the Tiller sheet. Ask the sheet owner to share it with you.';
    else if (e.code === 'notfound') e.message = 'The Tiller sheet was not found. Check the sheet link in Settings.';
    else if (tab) e.message = 'The sheet has no tab named "' + tab[1] + '". It may have been renamed.';
    return e;
  }

  class SheetsBackend {
    constructor(sheetId) { this.id = sheetId; this.kind = 'sheets'; }

    async api(path, opts) {
      const token = FM.auth.token();
      if (!token) { const e = new Error('Your Google sign-in expired.'); e.code = 'auth'; throw e; }
      const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(this.id) + path, {
        method: (opts && opts.method) || 'GET',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: opts && opts.body ? JSON.stringify(opts.body) : undefined,
        cache: 'no-store'
      });
      let body = null;
      try { body = await res.json(); } catch (e) { /* empty body */ }
      if (!res.ok) throw apiError(res, body);
      return body;
    }

    async get(range, render) {
      const qs = new URLSearchParams({ valueRenderOption: render || 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' });
      const j = await this.api('/values/' + encodeURIComponent(range) + '?' + qs.toString());
      return j.values || [];
    }

    async load() {
      const qs = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER', majorDimension: 'ROWS' });
      const keys = Object.keys(FM.RANGES);
      keys.forEach((k) => qs.append('ranges', FM.RANGES[k]));
      const j = await this.api('/values:batchGet?' + qs.toString());
      const raw = {};
      keys.forEach((k, i) => { raw[k] = (j.valueRanges && j.valueRanges[i] && j.valueRanges[i].values) || []; });
      return raw;
    }

    // Finds a header's column letter in row 1 of a tab.
    async headerCol(tab, name) {
      const hdr = (await this.get("'" + tab + "'!1:1", 'FORMATTED_VALUE'))[0] || [];
      const i = hdr.findIndex((v) => String(v).trim().toLowerCase() === name.toLowerCase());
      if (i < 0) throw new Error('The ' + tab + ' tab has no "' + name + '" column.');
      return FM.colLetter(i);
    }

    // Changes a transaction's Tiller category. Finds the row by Transaction ID right before writing,
    // because Tiller adds new rows and the row number can move.
    async setTxCategory(txId, category) {
      const idCol = await this.headerCol('Transactions', 'Transaction ID');
      const catCol = await this.headerCol('Transactions', 'Category');
      const ids = await this.get('Transactions!' + idCol + '1:' + idCol, 'FORMATTED_VALUE');
      const i = ids.findIndex((r) => r[0] === txId);
      if (i < 1) throw new Error('That transaction is no longer in the sheet. Refresh and try again.');
      await this.api('/values/' + encodeURIComponent('Transactions!' + catCol + (i + 1)) + '?valueInputOption=RAW', {
        method: 'PUT', body: { values: [[category]] }
      });
    }

    // Says which company a transaction belongs to, through the Treasurer's TR Overrides tab.
    async setOverride(txId, entity, type, note) {
      const ids = await this.get("'TR Overrides'!A1:A", 'FORMATTED_VALUE');
      const i = ids.findIndex((r) => r[0] === txId);
      const row = [entity, type || '', note || ''];
      if (i >= 1) {
        await this.api('/values/' + encodeURIComponent("'TR Overrides'!B" + (i + 1) + ':D' + (i + 1)) + '?valueInputOption=RAW', {
          method: 'PUT', body: { values: [row] }
        });
      } else {
        // Write into the first empty row under the table.
        const next = Math.max(ids.length, 1) + 1;
        await this.api('/values/' + encodeURIComponent("'TR Overrides'!A" + next + ':D' + next) + '?valueInputOption=RAW', {
          method: 'PUT', body: { values: [[txId].concat(row)] }
        });
      }
    }

    // changes: [{category, monthKey, value}] or {category, monthKey, follow: true} (later months copy the month before).
    async setBudgets(changes) {
      if (!changes.length) return;
      const meta = await this.api('?fields=sheets.properties');
      const props = meta.sheets.map((s) => s.properties).find((p) => p.title === 'Categories');
      if (!props) throw new Error('The sheet has no Categories tab.');
      let hdr = (await this.get('Categories!1:1'))[0] || [];
      const names = await this.get('Categories!A1:A', 'FORMATTED_VALUE');

      const scan = () => {
        const months = {};
        let lastIdx = -1, lastKey = null;
        hdr.forEach((v, i) => {
          if (i < 4) return;
          const d = FM.toDate(v);
          if (!d) return;
          const k = FM.monthKey(d);
          months[k] = i; lastIdx = i; lastKey = k;
        });
        return { months, lastIdx, lastKey };
      };
      let { months, lastIdx, lastKey } = scan();
      if (!lastKey) throw new Error('The Categories tab has no month columns to budget in.');

      const need = changes.map((c) => c.monthKey).sort().pop();
      if (need > lastKey) {
        await this.addMonthColumns(props, lastIdx, lastKey, need, names.length);
        hdr = (await this.get('Categories!1:1'))[0] || [];
        ({ months, lastIdx, lastKey } = scan());
      }

      const data = [];
      for (const c of changes) {
        const r = names.findIndex((x, i) => i > 0 && x[0] === c.category);
        if (r < 1) throw new Error('"' + c.category + '" is not on the Categories tab.');
        const ci = months[c.monthKey];
        if (ci == null) throw new Error('There is no ' + FM.monthLabel(c.monthKey) + ' column on the Categories tab.');
        const cell = FM.colLetter(ci) + (r + 1);
        let value = c.value;
        if (c.follow) {
          if (ci <= 4) continue; // the first month has nothing before it
          value = '=' + FM.colLetter(ci - 1) + (r + 1);
        }
        data.push({ range: 'Categories!' + cell, values: [[value]] });
      }
      if (data.length) await this.api('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'USER_ENTERED', data } });
    }

    // Adds month columns the way Tiller's template does: header = month after the last one,
    // each budget cell = the month before. Formats are copied from the last month column.
    async addMonthColumns(props, lastIdx, lastKey, needKey, rowCount) {
      let n = 0, k = lastKey;
      while (k < needKey) { k = FM.addMonths(k, 1); n++; }
      if (n > 24) throw new Error('That month is too far ahead.');
      const sheetId = props.sheetId;
      const requests = [];
      const extra = lastIdx + 1 + n - props.gridProperties.columnCount;
      if (extra > 0) requests.push({ appendDimension: { sheetId, dimension: 'COLUMNS', length: extra } });
      requests.push({
        copyPaste: {
          source: { sheetId, startRowIndex: 0, endRowIndex: rowCount, startColumnIndex: lastIdx, endColumnIndex: lastIdx + 1 },
          destination: { sheetId, startRowIndex: 0, endRowIndex: rowCount, startColumnIndex: lastIdx + 1, endColumnIndex: lastIdx + 1 + n },
          pasteType: 'PASTE_FORMAT'
        }
      });
      await this.api(':batchUpdate', { method: 'POST', body: { requests } });
      const names = await this.get('Categories!A1:A' + rowCount, 'FORMATTED_VALUE');
      const data = [];
      for (let j = 1; j <= n; j++) {
        const ci = lastIdx + j, col = FM.colLetter(ci), prev = FM.colLetter(ci - 1);
        const vals = [['=EOMONTH(' + prev + '1,0)+1']];
        for (let r = 2; r <= rowCount; r++) vals.push([names[r - 1] && names[r - 1][0] ? '=' + prev + r : '']);
        data.push({ range: 'Categories!' + col + '1:' + col + rowCount, values: vals });
      }
      await this.api('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'USER_ENTERED', data } });
    }
  }

  FM.SheetsBackend = SheetsBackend;
})();
