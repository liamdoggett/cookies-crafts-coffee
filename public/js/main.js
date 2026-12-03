(function () {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.querySelectorAll('.snow').forEach((root) => {
    if (reduceMotion) return;
    const count = Number(root.dataset.count || 24);
    for (let i = 0; i < count; i += 1) {
      const flake = document.createElement('span');
      flake.className = i % 5 === 0 ? 'flake flake-gold' : 'flake';
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.animationDuration = `${9 + Math.random() * 12}s`;
      flake.style.animationDelay = `${-Math.random() * 18}s`;
      flake.style.setProperty('--drift', `${Math.random() * 80 - 40}px`);
      flake.style.setProperty('--size', `${3 + Math.random() * 5}px`);
      flake.style.opacity = String(0.35 + Math.random() * 0.55);
      root.appendChild(flake);
    }
  });

  const seats = document.getElementById('seats');

  function seatLabel(summary) {
    const count = summary.seats || 0;
    if (count === 0) return 'Be the first to save a seat';
    if (count === 1) return '1 seat saved';
    return `${count} seats saved`;
  }

  function showSeats(summary) {
    if (!seats || !summary) return;
    seats.hidden = false;
    seats.textContent = seatLabel(summary);
  }

  fetch('/api/summary', { cache: 'no-store', headers: { Accept: 'application/json' } })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && data.summary) showSeats(data.summary);
    })
    .catch(() => {});

  const form = document.getElementById('rsvp-form');
  if (!form) return;

  const status = document.getElementById('form-status');
  const submit = document.getElementById('submit-rsvp');
  const yesFields = form.querySelectorAll('.only-yes');
  let closePickers = function () {};

  try {
    const saved = JSON.parse(sessionStorage.getItem('ccc-guest') || '{}');
    if (saved.name && form.elements.name && !form.elements.name.value) form.elements.name.value = saved.name;
    if (saved.email && form.elements.email && !form.elements.email.value) form.elements.email.value = saved.email;
  } catch {
    /* ignore broken session storage */
  }

  function attendingValue() {
    const picked = form.querySelector('input[name="attending"]:checked');
    return picked ? picked.value : '';
  }

  function syncAttending() {
    const coming = attendingValue() !== 'no';
    yesFields.forEach((field) => {
      field.hidden = !coming;
    });
    if (submit && !submit.dataset.sending) {
      submit.textContent = attendingValue() === 'no' ? 'Send my regrets' : 'Save me a seat';
    }
    closePickers();
  }

  form.querySelectorAll('input[name="attending"]').forEach((input) => {
    input.addEventListener('change', syncAttending);
  });

  function applyHash() {
    if (window.location.hash !== '#regrets') return;
    const no = form.querySelector('input[value="no"]');
    if (!no) return;
    no.checked = true;
    syncAttending();
  }

  applyHash();
  window.addEventListener('hashchange', applyHash);
  syncAttending();

  const pickers = [];

  function enhanceSelect(select) {
    const picker = document.createElement('div');
    picker.className = 'picker';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'picker-button';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    const value = document.createElement('span');
    value.className = 'picker-value';
    const chevron = document.createElement('span');
    chevron.className = 'picker-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    button.append(value, chevron);

    const labelText = select.closest('label')?.querySelector('span');
    if (labelText) {
      if (!labelText.id) labelText.id = `${select.id || select.name}-label`;
      button.setAttribute('aria-labelledby', labelText.id);
    }

    const list = document.createElement('ul');
    list.className = 'picker-list';
    list.id = `${select.id || select.name}-list`;
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    if (labelText) list.setAttribute('aria-labelledby', labelText.id);
    button.setAttribute('aria-controls', list.id);

    const options = [...select.options];
    options.forEach((option, index) => {
      const item = document.createElement('li');
      item.className = 'picker-option';
      item.id = `${select.id || select.name}-opt-${index}`;
      item.setAttribute('role', 'option');
      item.dataset.value = option.value;
      item.textContent = option.textContent;
      list.appendChild(item);
    });

    let activeIndex = Math.max(0, select.selectedIndex);
    const items = () => [...list.querySelectorAll('.picker-option')];

    function paint() {
      const selected = select.options[select.selectedIndex];
      value.textContent = selected ? selected.textContent : '';
      items().forEach((item, index) => {
        const isSelected = index === select.selectedIndex;
        item.classList.toggle('is-selected', isSelected);
        item.classList.toggle('is-active', index === activeIndex);
        item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      });
      const active = items()[activeIndex];
      if (active) button.setAttribute('aria-activedescendant', active.id);
    }

    function open() {
      activeIndex = Math.max(0, select.selectedIndex);
      list.hidden = false;
      picker.classList.add('is-open');
      button.setAttribute('aria-expanded', 'true');
      paint();
    }

    function close() {
      list.hidden = true;
      picker.classList.remove('is-open');
      button.setAttribute('aria-expanded', 'false');
      activeIndex = Math.max(0, select.selectedIndex);
      paint();
    }

    function commit(index) {
      select.selectedIndex = index;
      activeIndex = index;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      paint();
      close();
      button.focus();
    }

    button.addEventListener('click', () => {
      if (list.hidden) open();
      else close();
    });

    button.addEventListener('keydown', (event) => {
      const count = items().length;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (list.hidden) open();
        activeIndex = event.key === 'ArrowDown'
          ? Math.min(count - 1, activeIndex + 1)
          : Math.max(0, activeIndex - 1);
        paint();
      } else if (event.key === 'Home') {
        event.preventDefault();
        if (list.hidden) open();
        activeIndex = 0;
        paint();
      } else if (event.key === 'End') {
        event.preventDefault();
        if (list.hidden) open();
        activeIndex = count - 1;
        paint();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (list.hidden) open();
        else commit(activeIndex);
      } else if (event.key === 'Escape') {
        close();
      }
    });

    list.addEventListener('mousemove', (event) => {
      const item = event.target.closest('.picker-option');
      if (!item) return;
      const index = items().indexOf(item);
      if (index !== activeIndex) {
        activeIndex = index;
        paint();
      }
    });

    list.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });

    list.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const item = event.target.closest('.picker-option');
      if (!item) return;
      commit(items().indexOf(item));
    });

    document.addEventListener('click', (event) => {
      if (!picker.contains(event.target)) close();
    });

    select.classList.add('picker-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.before(picker);
    picker.append(button, list);
    paint();
    pickers.push({ close });
  }

  form.querySelectorAll('select').forEach(enhanceSelect);
  closePickers = function () {
    pickers.forEach((picker) => picker.close());
  };

  function setStatus(message, isError) {
    status.textContent = message;
    status.className = isError ? 'form-status error' : 'form-status';
  }

  function markInvalid(field, invalid) {
    if (!field) return;
    if (invalid) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }

  function showThanks(rsvp, updated) {
    const wrap = document.createElement('div');
    wrap.className = 'thanks';
    const kicker = document.createElement('p');
    kicker.className = 'script';
    kicker.textContent = rsvp.attending ? "you're on the list" : "you'll be missed";
    const title = document.createElement('h3');
    title.tabIndex = -1;
    title.textContent = rsvp.attending
      ? `We'll save your seat, ${rsvp.name}.`
      : `Thank you for telling us, ${rsvp.name}.`;
    const copy = document.createElement('p');
    if (rsvp.attending) {
      const seatsWord = rsvp.partySize === 1 ? 'one seat' : `${rsvp.partySize} seats`;
      copy.textContent = updated
        ? `Your reply is updated. We'll keep ${seatsWord} at the table.`
        : `We'll keep ${seatsWord} at the cookie table. A reminder can find you at ${rsvp.email}.`;
    } else {
      copy.textContent = updated
        ? 'Your note is updated. If the morning opens up, send another reply with this same email.'
        : 'We will miss you by the oven. If plans change, reply again with this same email and we will save you a seat.';
    }
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'text-button';
    again.textContent = 'Change my reply';
    again.addEventListener('click', () => window.location.reload());
    wrap.append(kicker, title, copy, again);
    form.replaceWith(wrap);
    title.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = form.elements.name.value.trim();
    const email = form.elements.email.value.trim();
    const attending = attendingValue();
    markInvalid(form.elements.name, name.length < 2);
    markInvalid(form.elements.email, !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));

    if (name.length < 2) {
      setStatus('Tell us the name to put on your seat.', true);
      form.elements.name.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus('Add an email so we can send a reminder.', true);
      form.elements.email.focus();
      return;
    }
    if (attending !== 'yes' && attending !== 'no') {
      setStatus('Let us know if you can come.', true);
      form.querySelector('input[name="attending"]').focus();
      return;
    }

    const payload = {
      name,
      email,
      attending,
      partySize: form.elements.partySize.value,
      companions: form.elements.companions.value,
      dietary: form.elements.dietary.value,
      note: form.elements.note.value,
      ccc_trap: form.elements.ccc_trap.value,
    };

    submit.dataset.sending = '1';
    submit.disabled = true;
    submit.textContent = 'Sending…';
    setStatus('', false);

    try {
      const res = await fetch('/api/rsvp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Please try once more.');
      }
      try {
        sessionStorage.setItem('ccc-guest', JSON.stringify({ name, email }));
      } catch {
        /* ignore */
      }
      showSeats(data.summary);
      showThanks(data.rsvp, data.updated);
    } catch (err) {
      submit.disabled = false;
      delete submit.dataset.sending;
      syncAttending();
      setStatus(err.message || 'We could not reach the kitchen just now. Try once more.', true);
    }
  });
})();
