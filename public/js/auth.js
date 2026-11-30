import { api, setToken, getToken } from './api.js';
import { icon, esc } from './util.js';

const $ = (s) => document.querySelector(s);
const msg = $('#msg');
const show = (html, type = 'danger') => { msg.innerHTML = `<div class="alert ${type}" role="alert">${html}</div>`; };
const showError = (e) => {
  if (e.errors && e.errors.length > 1) show(`<ul>${e.errors.map((x) => `<li>${esc(x.msg)}</li>`).join('')}</ul>`);
  else show(esc(e.message));
};

// show/hide password buttons
document.querySelectorAll('[data-toggle-pw]').forEach((b) => {
  b.innerHTML = icon('eye');
  b.addEventListener('click', () => {
    const input = b.parentElement.querySelector('input');
    input.type = input.type === 'password' ? 'text' : 'password';
  });
});

const params = new URLSearchParams(location.search);
if (params.get('expired')) show('Your session expired. Please sign in again.');

// already signed in? skip the form
if (getToken() && /login|register/.test(location.pathname)) {
  api.get('/auth/me').then(() => { location.href = '/'; }).catch(() => setToken(null));
}

async function submit(form, fn) {
  const btn = form.querySelector('button[type=submit]');
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Please wait…';
  msg.innerHTML = '';
  try { await fn(); } catch (e) { showError(e); } finally { btn.disabled = false; btn.textContent = label; }
}

const login = $('[data-page=login]');
if (login) login.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(login, async () => {
    const data = await api.post('/auth/login', { email: $('#email').value.trim(), password: $('#password').value });
    setToken(data.token);
    location.href = '/';
  });
});

const reg = $('[data-page=register]');
if (reg) {
  const meter = [...document.querySelectorAll('#meter i')];
  $('#password').addEventListener('input', (e) => {
    const v = e.target.value;
    const score = [v.length >= 8, /[A-Z]/.test(v), /[a-z]/.test(v), /[0-9]/.test(v), /[@$!%*?&]/.test(v)].filter(Boolean).length;
    const color = score < 3 ? '#d6293e' : score < 5 ? '#d97706' : '#0f8a5f';
    meter.forEach((m, i) => { m.classList.toggle('on', i < score); m.style.setProperty('--c', color); });
  });
  reg.addEventListener('submit', (e) => {
    e.preventDefault();
    submit(reg, async () => {
      const data = await api.post('/auth/register', { username: $('#username').value.trim(), email: $('#email').value.trim(), password: $('#password').value });
      setToken(data.token);
      location.href = '/';
    });
  });
}

const forgot = $('[data-page=forgot]');
const reset = $('[data-page=reset]');
const token = params.get('token');
if (token && reset) {
  forgot.classList.add('hide'); reset.classList.remove('hide');
  $('#rTitle').textContent = 'Choose a new password'; $('#rLead').textContent = 'Pick something you haven’t used before.';
  reset.addEventListener('submit', (e) => {
    e.preventDefault();
    submit(reset, async () => {
      const r = await api.post('/auth/reset-password', { token, password: $('#newpw').value });
      show(`${esc(r.message)} <a href="/login.html">Sign in</a>`, 'ok');
      reset.classList.add('hide');
    });
  });
}
if (forgot) forgot.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(forgot, async () => {
    const r = await api.post('/auth/forgot-password', { email: $('#email').value.trim() });
    const link = r.resetLink ? `<br><a href="${esc(r.resetLink)}">Open your reset link</a> <span class="muted">(shown because no email service is set up)</span>` : '';
    show(esc(r.message) + link, 'ok');
  });
});
