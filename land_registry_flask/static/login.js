function initLogin() {
  const form = document.querySelector('#loginForm');
  const button = document.querySelector('#loginButton');
  const errorHost = document.querySelector('#loginError');
  const demoButtons = Array.from(document.querySelectorAll('[data-demo-role]'));
  const demoError = document.querySelector('#demoLoginError');

  async function signIn(path, payload, activeButton, errorElement) {
    if (errorHost) errorHost.textContent = '';
    if (demoError) demoError.textContent = '';
    const buttons = [button, ...demoButtons].filter(Boolean);
    const originalLabel = activeButton.textContent;
    buttons.forEach(control => { control.disabled = true; });
    activeButton.textContent = 'Signing in…';

    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not sign in.');
      const requested = new URLSearchParams(window.location.search).get('next');
      const destination = requested && requested.startsWith('/') && !requested.startsWith('//') ? requested : '/';
      window.location.assign(destination);
    } catch (error) {
      if (errorElement) errorElement.textContent = error.message;
      buttons.forEach(control => { control.disabled = false; });
      activeButton.textContent = originalLabel;
    }
  }

  demoButtons.forEach(chip => {
    chip.addEventListener('click', () => {
      signIn('/api/auth/demo', { role: chip.dataset.demoRole }, chip, demoError);
    });
  });

  if (form) {
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      signIn('/api/auth/login', { email: form.email.value.trim(), password: form.password.value }, button, errorHost);
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLogin);
} else {
  initLogin();
}
