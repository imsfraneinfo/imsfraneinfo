(() => {
  const form = document.getElementById('atlas-find');
  const panel = document.getElementById('auberge-availability-result');
  if (!form || !panel || !window.fetch || !window.AbortController) return;

  const endpoint = 'https://ktrcrfoywokuuwzwnqsu.supabase.co/rest/v1/rpc/ims_auberge_availability';
  const publishableKey = 'sb_publishable_GS2PtVM4vBv7epvV6aZSpA_XQyD9bCj';
  const message = panel.querySelector('[role="status"]');
  const roomList = panel.querySelector('[data-available-rooms]');
  const next = panel.querySelector('a');
  const button = form.querySelector('button[type="submit"]');
  let active;
  let stay;
  let generatedMessage = '';
  const booking = () => {
    try {
      return window.parent.imsAubergeReservation;
    } catch {
      return undefined;
    }
  };

  function show(text, selection, rooms = []) {
    message.textContent = text;
    stay = selection;
    next.hidden = !selection;
    roomList.replaceChildren();
    roomList.hidden = rooms.length === 0;
    for (const [index, option] of rooms.entries()) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'available-rooms';
      input.value = option.numbers.join(', ');
      input.checked = index === 0;
      const name = document.createElement('span');
      name.textContent = option.numbers.length === 1
        ? `Chambre ${input.value} · ${option.capacity} places`
        : `Chambres ${input.value} · ${option.capacity} places`;
      label.append(input, name);
      roomList.append(label);
    }
    panel.hidden = false;
  }

  function roomOptions(rooms, guests) {
    if (!Array.isArray(rooms)) return [];
    const available = rooms.filter(room => Number.isInteger(room.number) && room.number >= 1
      && room.number <= 9 && room.capacity === (room.number === 8 ? 4 : 3));
    const single = available.filter(room => room.capacity >= guests);
    if (single.length) return single.map(room => ({numbers: [room.number], capacity: room.capacity}));
    const group = {numbers: [], capacity: 0};
    for (const room of available.sort((a, b) => b.capacity - a.capacity || a.number - b.number)) {
      group.numbers.push(room.number);
      group.capacity += room.capacity;
      if (group.capacity >= guests) return [group];
    }
    return [];
  }

  next.addEventListener('click', event => {
    if (!stay || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const chosen = roomList.querySelector(':checked')?.value;
    const reservation = booking();
    if (chosen && reservation) {
      event.preventDefault();
      reservation.start(stay, chosen.split(', ').map(Number));
      return;
    }
    let host;
    try {
      host = window.parent.document;
    } catch {
      return;
    }
    const enquiry = host.getElementById('contactForm');
    if (!enquiry) return;
    const fields = ['contactSubject', 'contactDate', 'contactPeople', 'contactMessage']
      .map(id => enquiry.querySelector('#' + id));
    if (fields.some(field => !field)) return;
    event.preventDefault();
    const [subject, date, people, notes] = fields;
    const format = value => value.split('-').reverse().join('/');
    const rooms = roomList.querySelector(':checked')?.value;
    const summary = [
      'Séjour au gîte en demi-pension',
      `Arrivée : ${format(stay.arrival)} · Départ : ${format(stay.departure)}`,
      `Voyageurs : ${stay.adults} adulte(s), ${stay.children} enfant(s)`,
    ];
    if (rooms) summary.push(`Chambre(s) souhaitée(s) : ${rooms}`);
    const draft = notes.value.startsWith(generatedMessage)
      ? notes.value.slice(generatedMessage.length).trimStart()
      : notes.value;
    generatedMessage = summary.join('\n');
    subject.value = 'gite-atlas';
    date.value = stay.arrival;
    people.value = String(stay.adults + stay.children);
    notes.value = generatedMessage + (draft ? '\n\n' + draft : '');
    for (const field of fields) {
      field.dispatchEvent(new host.defaultView.Event('input', {bubbles: true}));
    }
    const title = host.getElementById('enquiryTitle');
    title?.focus({preventScroll: true});
    enquiry.scrollIntoView({block: 'start'});
  });

  form.querySelector('.af-track')?.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (booking()?.follow()) event.preventDefault();
  });

  form.addEventListener('change', event => {
    if (event.target.name === 'available-rooms') return;
    active?.abort();
    active = undefined;
    stay = undefined;
    panel.hidden = true;
    button.disabled = false;
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    active?.abort();
    const controller = new AbortController();
    active = controller;
    button.disabled = true;
    show('Vérification du planning…');

    const fields = new FormData(form);
    const children = Number(fields.get('children'));
    const guests = Number(fields.get('guests'));
    const selection = {
      arrival: fields.get('arrival'), departure: fields.get('departure'),
      adults: guests - children, children,
    };
    const fallback = 'Le planning ne peut pas être vérifié pour ces dates. Envoyez une demande au gîte.';
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {'apikey': publishableKey, 'Content-Type': 'application/json'},
        body: JSON.stringify({
          arrival: selection.arrival, departure: selection.departure, guests,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Disponibilités indisponibles');
      const result = await response.json();
      if (active !== controller) return;
      if (result.status === 'available') {
        const rooms = roomOptions(result.rooms, guests);
        show(rooms.length
          ? 'Choisissez votre chambre et envoyez votre demande pour confirmation.'
          : 'Le planning indique de la disponibilité. Envoyez votre demande pour confirmation.',
        selection, rooms);
      } else if (result.status === 'unavailable') {
        show('Le planning indique que le gîte ne peut pas accueillir tout le groupe à ces dates. Essayez d’autres dates.');
      } else {
        show(fallback, selection);
      }
    } catch {
      if (active === controller) show(fallback, selection);
    } finally {
      clearTimeout(timeout);
      if (active === controller) {
        active = undefined;
        button.disabled = false;
      }
    }
  });
})();
