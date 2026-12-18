(() => {
  const form = document.getElementById('atlas-find');
  const panel = document.getElementById('auberge-availability-result');
  if (!form || !panel || !window.fetch || !window.AbortController) return;

  const endpoint = 'https://ktrcrfoywokuuwzwnqsu.supabase.co/rest/v1/rpc/ims_auberge_availability';
  const publishableKey = 'sb_publishable_GS2PtVM4vBv7epvV6aZSpA_XQyD9bCj';
  const message = panel.querySelector('[role="status"]');
  const next = panel.querySelector('a');
  const button = form.querySelector('button[type="submit"]');
  let active;

  function show(text, bookingUrl) {
    message.textContent = text;
    next.hidden = !bookingUrl;
    if (bookingUrl) next.href = bookingUrl;
    panel.hidden = false;
  }

  form.addEventListener('change', () => {
    active?.abort();
    active = undefined;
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
    const booking = new URL(form.action);
    booking.search = new URLSearchParams(fields).toString();
    const fallback = 'Le planning ne peut pas être vérifié pour ces dates. Envoyez une demande au gîte.';
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {'apikey': publishableKey, 'Content-Type': 'application/json'},
        body: JSON.stringify({
          arrival: fields.get('arrival'), departure: fields.get('departure'), guests: Number(fields.get('guests')),
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Disponibilités indisponibles');
      const result = await response.json();
      if (active !== controller) return;
      if (result.status === 'available') {
        show('Le planning indique de la disponibilité. Envoyez votre demande pour confirmation.', booking);
      } else if (result.status === 'unavailable') {
        show('Le planning indique que le gîte ne peut pas accueillir tout le groupe à ces dates. Essayez d’autres dates.');
      } else {
        show(fallback, booking);
      }
    } catch {
      if (active === controller) show(fallback, booking);
    } finally {
      clearTimeout(timeout);
      if (active === controller) {
        active = undefined;
        button.disabled = false;
      }
    }
  });
})();
