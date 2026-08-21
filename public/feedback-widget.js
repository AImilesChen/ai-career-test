(() => {
  if (document.querySelector('.feedback-trigger')) return;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'feedback-trigger';
  trigger.setAttribute('aria-label', 'Send feedback');
  trigger.innerHTML = '<span aria-hidden="true">✦</span> Feedback';
  document.body.append(trigger);

  let overlay;
  let key = '';
  const browser = () => {
    const ua = navigator.userAgent;
    if (/Edg\//.test(ua)) return 'Edge';
    if (/Firefox\//.test(ua)) return 'Firefox';
    if (/Chrome\//.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua)) return 'Safari';
    return 'Other';
  };
  const device = () => window.innerWidth < 600 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop';

  function close() {
    overlay?.remove();
    overlay = undefined;
    document.body.style.overflow = '';
    trigger.focus();
  }

  function open() {
    overlay = document.createElement('div');
    overlay.className = 'feedback-overlay';
    overlay.innerHTML = `<aside class="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
      <button class="feedback-close" type="button" aria-label="Close feedback">×</button>
      <p class="feedback-eyebrow">Help us improve</p>
      <h2 id="feedback-title">Send feedback</h2>
      <p class="feedback-intro">Report a bug or share an idea. You can submit anonymously.</p>
      <form class="feedback-form">
        <fieldset><legend>Feedback type</legend><div class="feedback-types">
          <label><input type="radio" name="feedback-type" value="bug" checked><span>Bug</span></label>
          <label><input type="radio" name="feedback-type" value="suggestion"><span>Suggestion</span></label>
          <label><input type="radio" name="feedback-type" value="other"><span>Other</span></label>
        </div></fieldset>
        <label class="feedback-field"><span>Message <small class="feedback-count">0/2,000</small></span><textarea aria-label="Message" maxlength="2000" rows="6" required></textarea></label>
        <label class="feedback-field"><span>Email (optional)</span><input aria-label="Email (optional)" type="email" maxlength="254" autocomplete="email"></label>
        <p class="feedback-privacy">We save your message, optional email, current page, and basic browser/device category. Do not include sensitive information.</p>
        <p class="feedback-error" role="alert" hidden></p>
        <button class="btn btn-primary feedback-submit" type="submit" disabled>Submit feedback</button>
      </form>
    </aside>`;
    document.body.append(overlay);
    document.body.style.overflow = 'hidden';

    const dialog = overlay.querySelector('.feedback-dialog');
    const closeButton = overlay.querySelector('.feedback-close');
    const form = overlay.querySelector('form');
    const message = overlay.querySelector('textarea');
    const email = overlay.querySelector('input[type="email"]');
    const count = overlay.querySelector('.feedback-count');
    const error = overlay.querySelector('.feedback-error');
    const submit = overlay.querySelector('.feedback-submit');

    closeButton.addEventListener('click', close);
    closeButton.focus();
    overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close(); });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') return close();
      if (event.key !== 'Tab') return;
      const focusable = [...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),textarea:not([disabled])')];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    message.addEventListener('input', () => {
      count.textContent = `${message.value.length}/2,000`;
      submit.disabled = !message.value.trim();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const value = message.value.trim();
      if (!value) return;
      submit.disabled = true;
      submit.textContent = 'Submitting…';
      error.hidden = true;
      key ||= crypto.randomUUID();
      try {
        const response = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify({
            type: new FormData(form).get('feedback-type'),
            message: value,
            email: email.value.trim() || null,
            pagePath: `${location.pathname}${location.search}`,
            browserCategory: browser(),
            deviceCategory: device(),
          }),
        });
        if (!response.ok) throw new Error(response.status === 429 ? 'rate' : 'request');
        key = '';
        dialog.innerHTML = `<button class="feedback-close" type="button" aria-label="Close feedback">×</button><div class="feedback-success"><p class="feedback-success-icon" aria-hidden="true">✓</p><h2 id="feedback-title">Thanks for helping us improve.</h2><p>Your feedback was saved.</p><button class="btn btn-primary feedback-done" type="button">Done</button></div>`;
        dialog.querySelector('.feedback-close').addEventListener('click', close);
        dialog.querySelector('.feedback-done').addEventListener('click', close);
        dialog.querySelector('.feedback-done').focus();
      } catch (requestError) {
        error.textContent = requestError.message === 'rate' ? 'Please wait and try again.' : 'Feedback could not be sent. Please try again.';
        error.hidden = false;
        submit.disabled = false;
        submit.textContent = 'Submit feedback';
      }
    });
  }

  trigger.addEventListener('click', open);
})();
