(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const name = (params.get('name') || '').trim();
  const going = params.get('going') !== 'no';
  const updated = params.get('updated') === '1';
  const title = document.getElementById('thanks-title');
  const deck = document.getElementById('thanks-deck');
  const kicker = document.getElementById('thanks-kicker');
  if (!title || !deck || !kicker) return;

  if (going) {
    kicker.textContent = "you're on the list";
    title.textContent = name ? `We'll save your seat, ${name}.` : 'Your seat is saved.';
    deck.textContent = updated
      ? 'Your reply is updated. Same warm welcome, same place at the table.'
      : 'The cookie table has a place with your name on it. We will see you Friday, December 18.';
  } else {
    kicker.textContent = "you'll be missed";
    title.textContent = name ? `Thank you for telling us, ${name}.` : 'Thank you for telling us.';
    deck.textContent = 'We will miss you by the oven. If the morning opens up, send another reply with the same email.';
  }
})();
