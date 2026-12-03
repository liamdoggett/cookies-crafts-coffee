(function () {
  'use strict';

  const STORAGE_KEY = 'ccc-host-code';
  const gate = document.getElementById('gate');
  const dashboard = document.getElementById('dashboard');
  const unlock = document.getElementById('unlock');
  const unlockStatus = document.getElementById('unlock-status');
  const stats = document.getElementById('stats');
  const list = document.getElementById('list');
  const search = document.getElementById('search');
  const dashStatus = document.getElementById('dash-status');
  const state = { key: '', rsvps: [], summary: null };

  function setUnlockStatus(message) {
    unlockStatus.textContent = message;
  }

  function setDashStatus(message) {
    dashStatus.textContent = message;
  }

  async function request(url, options) {
    const res = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        'X-Organizer-Key': state.key,
        ...(options && options.headers),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      const error = new Error(data.error || 'That code did not open the list.');
      error.unauthorized = true;
      throw error;
    }
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || 'The list could not be loaded.');
    }
    return data;
  }

  function formatWhen(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  }

  function renderStats(summary) {
    stats.replaceChildren();
    [
      ['Replies', summary.replies],
      ['Coming', summary.parties],
      ['Seats', summary.seats],
      ['Regrets', summary.regrets],
    ].forEach(([label, value]) => {
      const item = document.createElement('div');
      item.className = 'stat';
      const number = document.createElement('strong');
      number.textContent = String(value);
      const caption = document.createElement('span');
      caption.textContent = label;
      item.append(number, caption);
      stats.appendChild(item);
    });
  }

  function addLine(parent, className, text) {
    if (!text) return;
    const p = document.createElement('p');
    p.className = className;
    p.textContent = text;
    parent.appendChild(p);
  }

  function renderReply(rsvp) {
    const card = document.createElement('article');
    card.className = 'reply';

    const main = document.createElement('div');
    const titleRow = document.createElement('div');
    titleRow.className = 'reply-title';
    const heading = document.createElement('h3');
    heading.textContent = rsvp.name;
    const badge = document.createElement('span');
    badge.className = rsvp.attending ? 'badge' : 'badge no';
    badge.textContent = rsvp.attending ? 'Coming' : 'Regrets';
    titleRow.append(heading, badge);

    const mail = document.createElement('a');
    mail.href = `mailto:${encodeURIComponent(rsvp.email)}`;
    mail.textContent = rsvp.email;

    main.append(titleRow, mail);
    if (rsvp.attending) {
      const seatsWord = rsvp.partySize === 1 ? '1 seat' : `${rsvp.partySize} seats`;
      addLine(main, 'reply-meta', seatsWord);
      addLine(main, 'reply-meta', rsvp.companions ? `With ${rsvp.companions}` : '');
      addLine(main, 'reply-meta', rsvp.dietary ? `Cookie table: ${rsvp.dietary}` : '');
    }
    addLine(main, 'note-text', rsvp.note || '');

    const updated = rsvp.updatedAt && rsvp.createdAt
      && Math.abs(new Date(rsvp.updatedAt) - new Date(rsvp.createdAt)) > 2000;
    addLine(
      main,
      'reply-when',
      updated ? `Updated ${formatWhen(rsvp.updatedAt)}` : `Received ${formatWhen(rsvp.createdAt)}`,
    );

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-button danger';
    remove.dataset.id = rsvp.id;
    remove.dataset.name = rsvp.name;
    remove.textContent = 'Remove';

    card.append(main, remove);
    return card;
  }

  function renderList() {
    list.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const rows = state.rsvps.filter((rsvp) => {
      if (!query) return true;
      return [rsvp.name, rsvp.email, rsvp.note, rsvp.companions, rsvp.dietary]
        .join('\n')
        .toLowerCase()
        .includes(query);
    });
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = state.rsvps.length
        ? 'No replies match that search.'
        : 'No replies yet. The oven is still warming.';
      list.appendChild(empty);
      return;
    }
    rows.forEach((rsvp) => list.appendChild(renderReply(rsvp)));
  }

  function showDashboard() {
    gate.hidden = true;
    dashboard.hidden = false;
  }

  function showGate(message) {
    state.key = '';
    sessionStorage.removeItem(STORAGE_KEY);
    dashboard.hidden = true;
    gate.hidden = false;
    if (message) setUnlockStatus(message);
  }

  async function loadList() {
    const data = await request('/api/admin/rsvps');
    state.rsvps = data.rsvps || [];
    state.summary = data.summary;
    renderStats(data.summary);
    renderList();
    showDashboard();
  }

  unlock.addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = unlock.elements.code.value.trim();
    if (!code) return;
    const button = unlock.querySelector('button');
    button.disabled = true;
    setUnlockStatus('');
    try {
      const res = await fetch('/api/admin/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'That code did not open the list.');
      state.key = code;
      sessionStorage.setItem(STORAGE_KEY, code);
      await loadList();
    } catch (err) {
      setUnlockStatus(err.message);
    } finally {
      button.disabled = false;
    }
  });

  search.addEventListener('input', renderList);

  list.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-id]');
    if (!button) return;
    const name = button.dataset.name || 'this guest';
    if (!window.confirm(`Remove ${name} from the list?`)) return;
    button.disabled = true;
    try {
      await request(`/api/admin/rsvps/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' });
      await loadList();
      setDashStatus(`Removed ${name}.`);
    } catch (err) {
      button.disabled = false;
      if (err.unauthorized) showGate(err.message);
      else setDashStatus(err.message);
    }
  });

  document.getElementById('refresh').addEventListener('click', async () => {
    setDashStatus('');
    try {
      await loadList();
      setDashStatus('List refreshed.');
    } catch (err) {
      if (err.unauthorized) showGate(err.message);
      else setDashStatus(err.message);
    }
  });

  document.getElementById('lock').addEventListener('click', () => {
    unlock.reset();
    showGate('The list is locked on this tab.');
  });

  document.getElementById('copy').addEventListener('click', async () => {
    const coming = state.rsvps.filter((rsvp) => rsvp.attending);
    const regrets = state.rsvps.filter((rsvp) => !rsvp.attending);
    const lines = [
      'Cookies, Crafts & Coffee',
      'Friday, December 18, 2026',
      '',
      `Coming — ${coming.length} ${coming.length === 1 ? 'party' : 'parties'}, ${state.summary ? state.summary.seats : 0} seats`,
    ];
    coming.forEach((rsvp) => {
      const bits = [`- ${rsvp.name}`, rsvp.email, rsvp.partySize === 1 ? '1 seat' : `${rsvp.partySize} seats`];
      if (rsvp.companions) bits.push(`with ${rsvp.companions}`);
      if (rsvp.dietary) bits.push(rsvp.dietary);
      if (rsvp.note) bits.push(rsvp.note);
      lines.push(bits.join(' · '));
    });
    lines.push('', `Regrets — ${regrets.length}`);
    regrets.forEach((rsvp) => {
      const bits = [`- ${rsvp.name}`, rsvp.email];
      if (rsvp.note) bits.push(rsvp.note);
      lines.push(bits.join(' · '));
    });
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setDashStatus('Copied the guest list.');
    } catch {
      const box = document.createElement('textarea');
      box.className = 'export-box';
      box.value = text;
      box.readOnly = true;
      dashStatus.after(box);
      box.focus();
      box.select();
      setDashStatus('Copy was blocked. The list is selected below.');
    }
  });

  const saved = sessionStorage.getItem(STORAGE_KEY);
  if (saved) {
    state.key = saved;
    loadList().catch((err) => {
      showGate(err.unauthorized ? 'Enter the host code to open the list.' : err.message);
    });
  }
})();
