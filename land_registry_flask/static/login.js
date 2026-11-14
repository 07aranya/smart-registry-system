function initLogin() {
  const form = document.querySelector('#loginForm');
  const button = document.querySelector('#loginButton');
  const errorHost = document.querySelector('#loginError');

  // Demo account autofill buttons
  document.querySelectorAll('.demo-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (form) {
        form.email.value = chip.dataset.user;
        form.password.value = chip.dataset.pass;
      }
      if (errorHost) errorHost.textContent = '';
      if (button) button.focus();
    });
  });

  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (errorHost) errorHost.textContent = '';
      if (!form.reportValidity()) return;
      if (button) {
        button.disabled = true;
        button.textContent = 'Signing in…';
      }
      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: form.email.value.trim(), password: form.password.value }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not sign in.');
        const requested = new URLSearchParams(window.location.search).get('next');
        const destination = requested && requested.startsWith('/') && !requested.startsWith('//') ? requested : '/';
        window.location.assign(destination);
      } catch (error) {
        if (errorHost) errorHost.textContent = error.message;
        if (button) {
          button.disabled = false;
          button.textContent = 'Sign in';
        }
      }
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLogin);
} else {
  initLogin();
}
