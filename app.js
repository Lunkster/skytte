// Router, inloggning och grunddata (skyttar, grenar, guldnivåer).
import { api, login, logout, isLoggedIn, esc, reserv, reservAdress, sattReservAdress } from './lib.js?v=0.6.1';
import { renderMata, tomFlash } from './mata.js?v=0.6.1';
import { renderSerier } from './serier.js?v=0.6.1';
import { renderStatistik } from './statistik.js?v=0.6.1';
import { renderSkytt } from './skytt.js?v=0.6.1';
import { renderHem } from './hem.js?v=0.6.1';

const app = document.getElementById('app');
let grund = null;

export async function grunddata(fresh = false) {
  if (grund && !fresh) return grund;
  const [skyttar, grenar, guld] = await Promise.all([
    api('skytt?select=*&order=ordning,namn'),
    api('gren?select=*&order=ordning,namn'),
    api('guldniva?select=*&order=grans'),
  ]);
  guld.sort((a, b) => a.gren_id - b.gren_id || Number(a.grans) - Number(b.grans));   // numeriskt, lägst först
  grund = { skyttar, grenar, guld };
  return grund;
}

async function route() {
  const [vy, ...arg] = location.hash.replace(/^#\/?/, '').split('/');
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.route === ({ skytt: 'statistik', serie: 'serier' }[vy] ?? (vy || 'hem'))));
  document.getElementById('loggaut').hidden = !isLoggedIn();
  if (vy === 'loggaut') { logout(); location.hash = '#/'; return; }
  if (reserv && !reservAdress()) return renderAdress();
  if (!isLoggedIn()) return renderLogin();
  try {
    const g = await grunddata();
    if (vy === 'serier') return await renderSerier(app, g, tomFlash());
    if (vy === 'statistik') return await renderStatistik(app, g);
    if (vy === 'skytt' && arg[0]) return await renderSkytt(app, g, Number(arg[0]));
    if (vy === 'serie' && arg[0]) return await renderMata(app, g, Number(arg[0]), arg[1] ?? '');
    if (vy === 'mata') return await renderMata(app, g);
    return await renderHem(app, g);
  } catch (e) {
    if (e.status === 401) return renderLogin('Logga in igen.');
    app.innerHTML = `<div class="card fel"><h2>Något gick fel</h2><p>${esc(e.message)}</p>
      <p><button class="btn" onclick="location.reload()">Ladda om</button></p></div>`;
  }
}

// Reservens adress finns inte i koden – frågas en gång per enhet.
function renderAdress() {
  app.innerHTML = `
    <form class="card login" id="adressform">
      <h1>Reservens adress</h1>
      <p class="muted">Adressen sparas bara på den här enheten.</p>
      <label for="adress">Adress</label>
      <input id="adress" type="text" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="https://….ts.net:port" required>
      <button class="btn primar" type="submit">Spara</button>
      <p id="adressmsg" class="msg"></p>
    </form>`;
  const f = document.getElementById('adressform');
  f.adress.value = reservAdress() ?? '';
  f.adress.focus();
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    if (sattReservAdress(f.adress.value)) location.reload();
    else document.getElementById('adressmsg').textContent = 'Adressen ska börja med https:// och sluta på .ts.net, eventuellt med port.';
  });
}

function renderLogin(msg = '') {
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.remove('active'));
  app.innerHTML = `
    <form class="card login" id="loginform">
      <h1>Logga in</h1>
      <p class="muted">Familjens kod för skytteloggen.</p>
      <label for="kod">Kod</label>
      <input id="kod" type="password" autocomplete="current-password" required>
      <button class="btn primar" type="submit">Logga in</button>
      <p id="loginmsg" class="msg">${esc(msg)}</p>
      ${reserv ? '<p><button class="btn" type="button" id="bytadress">Byt reservens adress</button></p>' : ''}
    </form>`;
  document.getElementById('bytadress')?.addEventListener('click', renderAdress);
  const f = document.getElementById('loginform');
  f.kod.focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const m = document.getElementById('loginmsg');
    m.textContent = 'Loggar in …';
    // Webbläsaren räknar Tailscale som lokalt nätverk och frågar om lov. Firefox väntar tills man svarat.
    const hjalp = 'Tillåt åtkomst till lokalt nätverk om webbläsaren frågar, och kontrollera att Tailscale är på.';
    const tips = reserv ? setTimeout(() => { m.textContent = `Väntar på reserven. ${hjalp}`; }, 4000) : null;
    try {
      if (await login(f.kod.value)) { grund = null; route(); } else m.textContent = 'Fel kod – försök igen.';
    } catch {
      m.textContent = reserv ? `Når inte reserven. ${hjalp}` : 'Når inte databasen – försök igen om en stund.';
    } finally { clearTimeout(tips); }
  });
}

document.getElementById('reserv').hidden = !reserv;
window.addEventListener('hashchange', route);
route();
