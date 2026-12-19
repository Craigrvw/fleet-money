// Google sign-in with a full-page redirect (works inside an iPhone home-screen app, where pop-ups don't).
// The access token lives about an hour on this device only; there is no server and no refresh token.
(function () {
  const FM = window.FM;
  const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
  const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
  const SCOPES = [SHEETS_SCOPE, 'openid', 'email'].join(' ');
  const K = { token: 'fm_token', email: 'fm_email', state: 'fm_oauth_state', attempt: 'fm_auth_attempt' };

  function redirectUri() {
    return location.origin + location.pathname.replace(/index\.html$/, '');
  }

  const auth = {
    isConfigured() { return !!(window.FM_CONFIG && window.FM_CONFIG.clientId); },

    token() {
      const t = FM.store.get(K.token, null);
      return t && t.exp > Date.now() ? t.token : null;
    },
    email() { return FM.store.get(K.email, ''); },

    // Sends the page to Google. Google skips the questions once the person has said yes before.
    signIn(opts) {
      if (!auth.isConfigured()) throw new Error('The app has no Google client ID yet.');
      const state = FM.randomString(16);
      FM.store.set(K.state, state);
      FM.store.set(K.attempt, Date.now());
      const p = new URLSearchParams({
        client_id: window.FM_CONFIG.clientId,
        redirect_uri: redirectUri(),
        response_type: 'token',
        scope: SCOPES,
        include_granted_scopes: 'true',
        state
      });
      const hint = auth.email();
      if (hint) p.set('login_hint', hint);
      if (opts && opts.chooseAccount) p.set('prompt', 'select_account');
      location.assign(AUTH_URL + '?' + p.toString());
    },

    // True if we tried a redirect in the last 30 seconds (stops a sign-in loop).
    recentlyTried() { return Date.now() - FM.store.get(K.attempt, 0) < 30000; },

    // Reads Google's answer from the address bar, then clears it so the token never sits in history.
    handleRedirect() {
      const hash = location.hash || '';
      if (!/access_token=|error=/.test(hash)) return null;
      const h = new URLSearchParams(hash.slice(1));
      history.replaceState(null, '', location.pathname + location.search);
      const expected = FM.store.get(K.state, null);
      FM.store.del(K.state);
      if (!expected || h.get('state') !== expected) return { error: 'The sign-in answer did not match this device. Try again.' };
      if (h.get('error')) return { error: h.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : 'Google sign-in failed: ' + h.get('error') };
      const granted = (h.get('scope') || '').split(' ');
      if (!granted.includes(SHEETS_SCOPE)) return { error: 'Google sheets access was not allowed, so the app cannot read Tiller. Sign in again and tick the Sheets box.' };
      const ttl = Math.max(60, Number(h.get('expires_in') || 3600) - 120);
      FM.store.set(K.token, { token: h.get('access_token'), exp: Date.now() + ttl * 1000 });
      FM.store.del(K.attempt);
      return { ok: true };
    },

    async loadEmail() {
      const t = auth.token();
      if (!t) return '';
      try {
        const res = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + t } });
        if (!res.ok) return auth.email();
        const j = await res.json();
        if (j.email) FM.store.set(K.email, j.email);
        return j.email || '';
      } catch (e) { return auth.email(); }
    },

    expire() { FM.store.del(K.token); },

    signOut() {
      const t = auth.token();
      FM.store.del(K.token);
      FM.store.del(K.email);
      // Tell Google to drop this app's access too. Fire and forget.
      if (t) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t), { method: 'POST', mode: 'no-cors' }).catch(() => {});
    }
  };

  FM.auth = auth;
})();
