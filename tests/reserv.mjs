// Reservläget: ?reserv=1 pekar om appen, adressen frågas och sparas på enheten, egen inloggning, inget går att spara, ?reserv=0 går tillbaka.
import { createRequire } from 'module';
import { skapaDb, koppla } from './attrapp.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const URL_ = process.env.APP ?? 'http://localhost:8766/';
const RESERV = 'server.exempel.ts.net';   // påhittad – den riktiga adressen ska inte stå i repot
const db = skapaDb();
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
let fel = 0, nere = false, hanger = false; const varder = [];
p.on('pageerror', (e) => { fel++; console.log('SIDFEL', e.message); });
const kolla = (namn, ok, extra = '') => { if (!ok) fel++; console.log(ok ? 'OK  ' : 'FEL ', namn, extra); };
const vanta = (ms = 400) => p.waitForTimeout(ms);
await koppla(p, db);
// Reserven svarar med samma attrapp: låt den tro att anropet gick till supabase
await p.route((u) => u.hostname === RESERV, async (route) => {
  if (nere) return route.abort();
  while (hanger) await new Promise((r) => setTimeout(r, 100));
  const u = new URL(route.request().url());
  return route.fallback({ url: `https://x.supabase.co${u.pathname}${u.search}` });
});
p.on('request', (r) => { const h = new URL(r.url()).hostname; if (h !== 'localhost') varder.push(`${r.method()} ${h}`); });
const logga = async () => { await p.fill('#kod', 'kod123'); await p.click('button[type=submit]'); await vanta(600); };

await p.goto(URL_); await vanta();
kolla('ordinarie: ingen rad om reserv', await p.isHidden('#reserv'));
await logga();
kolla('ordinarie: bara Supabase', varder.length > 0 && varder.every((v) => v.endsWith('.supabase.co')));

varder.length = 0; await p.goto(`${URL_}?reserv=1`); await vanta();
kolla('reserv: raden syns', await p.isVisible('#reserv'));
kolla('reserv: frågar efter adressen', await p.isVisible('#adress') && varder.length === 0);
for (const fel_ of ['http://server.exempel.ts.net', 'https://exempel.se', 'https://ts.net.exempel.se', 'https://a:b@server.exempel.ts.net']) {
  await p.fill('#adress', fel_); await p.click('button[type=submit]'); await vanta(100);
  kolla(`nekar ${fel_}`, (await p.textContent('#adressmsg')).includes('.ts.net') && await p.evaluate(() => !localStorage.getItem('reserv-adress')));
}
await p.goto(`${URL_}?reserv=1&adress=https://ond.ts.net`); await vanta();
kolla('adress i länk ignoreras', await p.isVisible('#adress') && (await p.inputValue('#adress')) === '');
await p.fill('#adress', `${RESERV}:9999/`); await p.click('#adressform button[type=submit]'); await vanta(600);
kolla('adressen sparas utan sökväg', (await p.evaluate(() => localStorage.getItem('reserv-adress'))) === `https://${RESERV}:9999`);
await p.click('#bytadress'); await vanta(100);
kolla('adressen går att byta', (await p.inputValue('#adress')) === `https://${RESERV}:9999`);
await p.goto(URL_); await vanta();
kolla('reserv: kräver egen inloggning', await p.isVisible('#kod'));
nere = true; await logga();
kolla('reserv nere: tydligt fel', (await p.textContent('#loginmsg')).includes('Tailscale'));
nere = false; hanger = true; await logga(); await vanta(4000);
kolla('reserv hänger: tips visas', (await p.textContent('#loginmsg')).includes('lokalt nätverk'));
hanger = false; await vanta(800);
kolla('reserv: förstasidan visas', (await p.textContent('h1')) === 'Senaste nytt');
kolla('reserv: bara reserven anropas', varder.length > 0 && varder.every((v) => v.endsWith(RESERV)), [...new Set(varder)].join());
await p.screenshot({ path: 'r1-reserv.png' });

await p.goto(`${URL_}#/mata`); await vanta(600);
kolla('valet sparas på enheten', await p.isVisible('#reserv'));
await p.click('#skytt button:has-text("Anna")'); await vanta();
await p.click('#satt button[data-satt=total]'); await p.fill('#total', '101,5');
const antal = db.serie.length; varder.length = 0;
await p.click('#spara'); await vanta(500);
kolla('reserv: inget sparas', db.serie.length === antal && !varder.some((v) => /^(POST|PATCH|DELETE)/.test(v)));
kolla('reserv: tydligt fel vid spara', (await p.textContent('#msg')).includes('bara att läsa'), await p.textContent('#msg'));

await p.click('#reserv a'); await vanta(600);
kolla('tillbaka: raden borta', await p.isHidden('#reserv'));
kolla('tillbaka: fortfarande inloggad', (await p.textContent('h1')) === 'Senaste nytt');
await b.close();
console.log('fel:', fel);
