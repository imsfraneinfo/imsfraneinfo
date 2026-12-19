(() => {
  const dialog = document.getElementById('aubergeReservation');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const content = dialog.querySelector('[data-reservation-content]');
  const status = dialog.querySelector('[role="status"]');
  const endpoint = 'https://ktrcrfoywokuuwzwnqsu.supabase.co/rest/v1/rpc/ims_auberge_reservation';
  const key = 'sb_publishable_GS2PtVM4vBv7epvV6aZSpA_XQyD9bCj';
  const storageKey = 'ims-auberge-reservation';
  const whatsappNumber = '212667772551';
  const whatsappDisplay = '+212 667 772 551';
  const money = amount => new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 2}).format(amount) + ' DH';
  const format = date => date.split('-').reverse().join('/');
  let ticket;
  let timer;
  let current = 0;
  let submitPending = false;

  function readTicket() {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return ticket;
    }
  }

  function saveTicket(value) {
    try {
      localStorage.setItem(storageKey, value);
    } catch {
      // The request remains recoverable while this page is open.
    }
  }

  async function request(cmd, data) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {apikey: key, 'Content-Type': 'application/json'},
      body: JSON.stringify({cmd, p: data}),
      signal: AbortSignal.timeout(12000),
      keepalive: cmd === 'report',
    });
    if (!response.ok) throw new Error('service');
    const result = await response.json();
    if (result.error) throw new Error(result.error);
    return result;
  }

  function element(tag, label) {
    const node = document.createElement(tag);
    node.textContent = label;
    return node;
  }

  function reference(record) {
    return 'IMS-' + record.id.slice(0, 8).toUpperCase();
  }

  function whatsapp(label, text) {
    const anchor = element('a', label);
    anchor.className = 'reservation-action';
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.href = 'https://wa.me/' + whatsappNumber + '?text=' + encodeURIComponent(text);
    return anchor;
  }

  function receipt(ref, onOpen) {
    const link = whatsapp('Envoyer mon reçu sur WhatsApp',
      'Bonjour, voici le reçu du virement de mon acompte pour la réservation ' + ref + '.');
    link.classList.add('reservation-whatsapp');
    link.append(element('small', whatsappDisplay));
    if (onOpen) link.addEventListener('click', onOpen);
    return link;
  }

  function paymentDetails(record) {
    const details = document.createElement('div');
    details.className = 'reservation-bank';
    const amount = element('strong', money(record.advance));
    amount.className = 'reservation-amount';
    const bank = element('dl', '');
    const value = document.createElement('dd');
    value.className = 'reservation-rib';
    const account = element('span', record.rib);
    value.append(account);
    bank.append(element('dt', 'Titulaire'), element('dd', record.holder), element('dt', 'RIB'), value);
    if (navigator.clipboard?.writeText) {
      const copy = button('Copier le RIB', async () => {
        try {
          await navigator.clipboard.writeText(record.rib.replace(/\s/g, ''));
          copy.textContent = 'RIB copié';
        } catch {
          const selection = window.getSelection();
          if (!selection) return;
          const range = document.createRange();
          range.selectNodeContents(account);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      });
      copy.className = 'reservation-copy';
      value.append(copy);
    }
    details.append(element('span', 'Acompte à virer'), amount, bank,
      element('p', 'Total : ' + money(record.total) + ' · Solde au gîte : ' + money(record.total - record.advance)));
    return details;
  }

  function button(label, onClick) {
    const action = element('button', label);
    action.type = 'button';
    action.className = 'reservation-action';
    action.addEventListener('click', onClick);
    return action;
  }

  function open() {
    clearTimeout(timer);
    current++;
    status.textContent = '';
    content.replaceChildren();
    if (!dialog.open) dialog.showModal();
    return current;
  }

  function poll(version, interval = 5000) {
    clearTimeout(timer);
    if (dialog.open && current === version) timer = setTimeout(() => fetchStatus(version), interval);
  }

  function render(record, version) {
    if (current !== version || !dialog.open) return;
    content.replaceChildren();
    status.textContent = '';
    const state = record.state;
    const ref = reference(record);
    const referenceLine = element('p', ref);
    referenceLine.className = 'reservation-reference';
    content.append(referenceLine);
    if (state === 'queued') {
      status.textContent = 'Demande reçue. Votre séjour est en cours de mise en option. Cela peut prendre une minute.';
      poll(version);
      return;
    }
    if (['unavailable', 'declined', 'expired'].includes(state)) {
      status.textContent = {
        unavailable: 'Cette option n’a pas pu être enregistrée. Vérifiez les chambres disponibles ou contactez-nous.',
        declined: 'La demande a été clôturée. Contactez-nous si vous avez déjà fait un virement.',
        expired: 'Votre option a expiré. Contactez-nous si vous avez déjà fait un virement.',
      }[state];
      content.append(whatsapp('Contacter le gîte', 'Bonjour, je souhaite de l’aide pour ma demande ' + ref + '.'));
      return;
    }
    content.append(element('p', 'Séjour du ' + format(record.arrival) + ' au ' + format(record.departure)));
    if (state === 'held') {
      if (!record.holder || !record.rib) {
        status.textContent = 'Votre option est enregistrée. Contactez-nous pour connaître les modalités de paiement.';
        content.append(whatsapp('Contacter le gîte', 'Bonjour, au sujet de mon option ' + ref + '.'));
      } else {
        status.textContent = 'Votre séjour est en option';
        const expiry = new Intl.DateTimeFormat('fr-FR', {
          dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Casablanca',
        }).format(new Date(record.expires_at));
        const instruction = element('p', 'Après le virement, envoyez une capture du reçu sur WhatsApp.');
        const deadline = element('p', 'Option valable jusqu’au ' + expiry + ' (heure du Maroc).');
        deadline.className = 'reservation-deadline';
        const send = receipt(ref, async () => {
          clearTimeout(timer);
          try {
            const updated = await request('report', {ticket});
            render(updated, version);
          } catch {
            if (current !== version || !dialog.open) return;
            status.textContent = 'Le suivi est indisponible. Vous pouvez joindre le reçu dans WhatsApp.';
            poll(version);
          }
        });
        content.append(paymentDetails(record), deadline, instruction, send);
      }
      clearTimeout(timer);
      timer = setTimeout(() => fetchStatus(version), Math.min(30000, Math.max(1000, Date.parse(record.expires_at) - Date.now())));
      return;
    }
    if (state === 'confirmed') {
      status.textContent = 'Votre réservation est confirmée.';
      return;
    }
    status.textContent = state === 'review' ? 'Virement à vérifier · Envoyez le reçu au gîte.'
      : 'Le gîte est en train de traiter votre demande.';
    content.append(receipt(ref));
    poll(version, 15000);
  }

  async function fetchStatus(version) {
    if (current !== version || !dialog.open) return null;
    try {
      const result = await request('status', {ticket});
      render(result, version);
      return result;
    } catch (error) {
      status.textContent = error.message === 'unknown' ? 'Aucune demande retrouvée sur cet appareil.'
        : 'Suivi indisponible. Vous pouvez réessayer.';
      content.replaceChildren(button('Réessayer', () => fetchStatus(version)));
      return null;
    }
  }

  function identity(version, selection, rooms) {
    status.textContent = 'Votre séjour est disponible';
    const nights = (Date.parse(selection.departure) - Date.parse(selection.arrival)) / 86400000;
    const form = document.createElement('form');
    form.className = 'reservation-identity';
    const name = document.createElement('input');
    Object.assign(name, {autocomplete: 'name', required: true, minLength: 2, maxLength: 90, type: 'text'});
    const phone = document.createElement('input');
    Object.assign(phone, {autocomplete: 'tel', required: true, maxLength: 30, type: 'tel', inputMode: 'tel'});
    const nameLabel = element('label', 'Nom complet');
    nameLabel.append(name);
    const phoneLabel = element('label', 'Téléphone / WhatsApp');
    phoneLabel.append(phone);
    const submit = element('button', 'Continuer vers le virement');
    submit.className = 'reservation-action';
    submit.type = 'submit';
    form.append(nameLabel, phoneLabel, submit);
    const summary = document.createElement('div');
    summary.className = 'reservation-summary';
    const guests = selection.adults + selection.children;
    summary.append(
      element('p', format(selection.arrival) + ' → ' + format(selection.departure)),
      element('p', guests + (guests === 1 ? ' voyageur' : ' voyageurs') + ' · Demi-pension'),
      element('strong', 'Total : ' + money(nights * (selection.adults * 250 + selection.children * 125)))
    );
    content.replaceChildren(summary, form);
    const pendingTicket = crypto.randomUUID();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submitPending) return;
      submitPending = true;
      submit.disabled = true;
      status.textContent = 'Envoi de votre demande…';
      ticket = pendingTicket;
      saveTicket(ticket);
      try {
        const result = await request('submit', {...selection, rooms, guest: name.value, phone: phone.value, ticket});
        render(result, version);
      } catch (error) {
        if (version !== current) return;
        status.textContent = ({
          invalid: 'Vérifiez votre nom, votre numéro et les dates sélectionnées.',
          rooms: 'La disponibilité a changé. Fermez cette fenêtre et relancez la recherche.',
          unavailable: 'Ces dates ne sont plus disponibles. Relancez la recherche.',
          stale: 'Le planning se met à jour. Réessayez dans quelques minutes.',
          limit: 'Une demande est déjà active ou la limite d’envoi est atteinte. Vérifiez votre suivi.',
        })[error.message] || 'Envoi interrompu. Réessayez pour retrouver la même demande.';
      } finally {
        submitPending = false;
        submit.disabled = false;
      }
    });
  }

  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    current++;
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  window.imsAubergeReservation = {
    follow() {
      if (!readTicket()) return false;
      const version = open();
      ticket = readTicket();
      status.textContent = 'Chargement de votre demande…';
      fetchStatus(version);
      return true;
    },
    async start(selection, rooms) {
      const version = open();
      ticket = readTicket();
      if (ticket) {
        try {
          const result = await request('status', {ticket});
          if (current !== version || !dialog.open) return;
          if (['queued', 'held', 'review', 'confirming', 'releasing'].includes(result.state)) {
            render(result, version);
            return;
          }
        } catch (error) {
          if (current !== version || !dialog.open) return;
          if (error.message !== 'unknown') {
            status.textContent = 'Suivi momentanément indisponible. Réessayez avant d’envoyer une nouvelle demande.';
            return;
          }
        }
      }
      identity(version, selection, rooms);
    },
  };
})();
