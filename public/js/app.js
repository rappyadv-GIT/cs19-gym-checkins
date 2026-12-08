// Shared helpers for every page: PIN login, API calls, nav bar, formatting.
(function () {
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* ignore */ } },
    remove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };

  const Auth = {
    get pin() { return store.get('gym_pin'); },
    get role() { return store.get('gym_role'); },
    save(pin, role) { store.set('gym_pin', pin); store.set('gym_role', role); },
    logout() { store.remove('gym_pin'); store.remove('gym_role'); location.href = '/'; },
  };

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (Auth.pin) headers['x-staff-pin'] = Auth.pin;
    const res = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (res.status === 401 && !options.noLoginPrompt) {
      showLogin();
    }
    if (!res.ok && !options.allowError) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return { status: res.status, ok: res.ok, data };
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function formatDate(str) {
    if (!str) return '—';
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  // Times are shown in the gym's time zone (from /api/config), not the browser's.
  let timeZone;
  const configReady = fetch('/api/config')
    .then((r) => r.json())
    .then((c) => { timeZone = c.timeZone; })
    .catch(() => {});

  function formatTime(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone });
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone });
  }

  const STATUS_STYLE = {
    active: ['Active', 'bg-emerald-100 text-emerald-800'],
    expiring: ['Expiring soon', 'bg-amber-100 text-amber-800'],
    expired: ['Expired', 'bg-rose-100 text-rose-800'],
    none: ['No plan', 'bg-slate-200 text-slate-700'],
  };

  function statusBadge(status, daysLeft) {
    const [label, cls] = STATUS_STYLE[status] || STATUS_STYLE.none;
    let extra = '';
    if (status === 'expiring') extra = daysLeft === 0 ? ' (today)' : ` (${daysLeft}d)`;
    return `<span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}">${label}${extra}</span>`;
  }

  const PLAN_NAMES = { daily: 'Daily', monthly: 'Monthly', annual: 'Annual' };
  const planName = (code) => PLAN_NAMES[code] || '—';

  function toast(message, type = 'info') {
    const colors = { info: 'bg-slate-800', success: 'bg-emerald-600', error: 'bg-rose-600' };
    const el = document.createElement('div');
    el.className = `fixed bottom-4 right-4 left-4 sm:left-auto z-50 rounded-lg px-4 py-3 text-white shadow-lg ${colors[type]}`;
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function renderNav(active) {
    const links = [
      ['dashboard', '/', 'Dashboard'],
      ['checkin', '/checkin', 'Check-in'],
      ['members', '/members', 'Members'],
    ];
    if (Auth.role === 'owner') links.push(['payments', '/payments', 'Payments']);

    const nav = document.getElementById('nav');
    if (!nav) return;
    nav.innerHTML = `
      <div class="bg-slate-900 text-white">
        <div class="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <a href="/" class="flex items-center gap-2 font-bold text-lg">
            <span class="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500">🏋️</span>
            IronPulse Gym
          </a>
          <nav class="flex flex-wrap gap-1 text-sm">
            ${links.map(([key, href, label]) => `
              <a href="${href}" class="rounded-md px-3 py-1.5 ${key === active ? 'bg-white/15 font-semibold' : 'hover:bg-white/10'}">${label}</a>
            `).join('')}
          </nav>
          <div class="ml-auto flex items-center gap-3 text-sm">
            ${Auth.role ? `<span class="rounded bg-white/10 px-2 py-1 capitalize">${escapeHtml(Auth.role)}</span>
              <button id="logoutBtn" class="rounded-md px-3 py-1.5 hover:bg-white/10">Log out</button>` : ''}
          </div>
        </div>
      </div>`;
    const btn = document.getElementById('logoutBtn');
    if (btn) btn.addEventListener('click', Auth.logout);
  }

  let loginShown = false;
  function showLogin() {
    if (loginShown) return;
    loginShown = true;
    const wrap = document.createElement('div');
    wrap.className = 'fixed inset-0 z-40 flex items-center justify-center bg-slate-900/70 p-4';
    wrap.innerHTML = `
      <form class="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <h2 class="text-xl font-bold text-slate-900">Staff login</h2>
        <p class="mt-1 text-sm text-slate-500">Enter the front desk or owner PIN.</p>
        <input name="pin" type="password" inputmode="numeric" autocomplete="current-password" required
          class="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-lg tracking-widest focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200"
          placeholder="PIN" />
        <p class="error mt-2 hidden text-sm text-rose-600"></p>
        <button class="mt-4 w-full rounded-lg bg-orange-500 py-2.5 font-semibold text-white hover:bg-orange-600">Log in</button>
      </form>`;
    document.body.appendChild(wrap);
    const form = wrap.querySelector('form');
    form.pin.focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = form.pin.value.trim();
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = form.querySelector('.error');
        err.textContent = data.error || 'Login failed';
        err.classList.remove('hidden');
        return;
      }
      Auth.save(pin, data.role);
      location.reload();
    });
  }

  // Call at the top of staff pages. Resolves true when logged in.
  async function requireLogin() {
    await configReady;
    if (!Auth.pin) {
      showLogin();
      return false;
    }
    const res = await api('/api/auth/me', { allowError: true, noLoginPrompt: true });
    if (!res.ok) {
      store.remove('gym_pin');
      showLogin();
      return false;
    }
    store.set('gym_role', res.data.role);
    return true;
  }

  window.Gym = {
    Auth, api, escapeHtml, peso, formatDate, formatTime, formatDateTime,
    statusBadge, planName, toast, renderNav, requireLogin, showLogin,
  };
}());
