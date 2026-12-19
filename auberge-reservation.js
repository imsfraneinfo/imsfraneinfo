(() => {
  const dialog = document.getElementById('aubergeReservation');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const content = dialog.querySelector('[data-reservation-content]');
  const status = dialog.querySelector('[role="status"]');
  const endpoint = 'https://ktrcrfoywokuuwzwnqsu.supabase.co/rest/v1/rpc/ims_auberge_reservation';
  const key = 'sb_publishable_GS2PtVM4vBv7epvV6aZSpA_XQyD9bCj';
  const storageKey = 'ims-auberge-reservation';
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
    anchor.href = 'https://wa.me/212667772551?text=' + encodeURIComponent(text);
    return anchor;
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
    content.append(element('p', ref));
    if (state === 'queued') {
      status.textContent = 'Demande enregistrée. Le planning vérifie votre option. Cela peut prendre une minute.';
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
    content.append(element('p', 'Chambre(s) ' + record.rooms.join(', ') + ' · ' + format(record.arrival) + ' → ' + format(record.departure)));
    if (state === 'held') {
      if (!record.holder || !record.rib) {
        status.textContent = 'Votre option est enregistrée. Contactez-nous pour connaître les modalités de paiement.';
        content.append(whatsapp('Contacter le gîte', 'Bonjour, au sujet de mon option ' + ref + '.'));
      } else {
        status.textContent = 'Chambre mise en option · En attente de l’acompte';
        const details = [
          'Séjour : ' + money(record.total),
          'Acompte par virement : ' + money(record.advance),
          'Solde au gîte : ' + money(record.total - record.advance),
          'Titulaire : ' + record.holder,
          'RIB : ' + record.rib,
          'Option jusqu’au ' + new Intl.DateTimeFormat('fr-FR', {
            dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Casablanca',
          }).format(new Date(record.expires_at)) + ', heure du Maroc.',
        ];
        const bank = document.createElement('div');
        bank.className = 'reservation-bank';
        bank.append(...details.map(detail => element('p', detail)));
        const paid = button('J’ai effectué le virement', async () => {
          paid.disabled = true;
          try {
            const updated = await request('report', {ticket});
            render(updated, version);
          } catch {
            status.textContent = 'Déclaration indisponible. Réessayez ou contactez le gîte.';
            paid.disabled = false;
          }
        });
        content.append(bank, paid, whatsapp('Contacter le gîte', 'Bonjour, au sujet de mon option ' + ref + '.'));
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
    content.append(whatsapp('Joindre mon reçu sur WhatsApp', 'Bonjour, voici le reçu du virement de mon acompte pour la réservation ' + ref + '.'));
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
    status.textContent = '';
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
    const submit = element('button', 'Envoyer ma demande');
    submit.className = 'reservation-action';
    submit.type = 'submit';
    form.append(nameLabel, phoneLabel, submit);
    const stay = element('p', 'Chambre(s) ' + rooms.join(', ') + ' · ' + format(selection.arrival) + ' → ' + format(selection.departure));
    const price = element('p', 'Demi-pension · Total : ' + money(nights * (selection.adults * 250 + selection.children * 125)));
    content.replaceChildren(stay, price, form);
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
