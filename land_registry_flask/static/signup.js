const form = document.querySelector('#signupForm');
const button = document.querySelector('#signupButton');
const message = document.querySelector('#signupMessage');
form.addEventListener('submit', async (event) => {
  event.preventDefault(); message.textContent = ''; message.classList.remove('success');
  if (!form.reportValidity()) return;
  button.disabled = true; button.textContent = 'Submitting…';
  try {
    const response = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not submit your request.');
    form.reset(); message.textContent = `${result.message} Request #${result.account_request_id}.`; message.classList.add('success'); button.textContent = 'Request submitted';
  } catch (error) { message.textContent = error.message; button.disabled = false; button.textContent = 'Submit account request'; }
});
