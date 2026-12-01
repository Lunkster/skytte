// v0.6.0: förstasidan Senaste nytt, Mata in i egen flik, radbrytning på inmatningen,
// utmärkelser som stegar med platina (även salongsgevär 43/45/47/49) och skottnummerdiagrammet med punkter och 10 senaste.
import { createRequire } from 'module';
import { skapaDb, koppla } from './attrapp.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const URL = process.env.APP ?? 'http://localhost:8766/';
const db = skapaDb();
const idag = new Date().toISOString().slice(0, 10);
// Anna: skott i serierna 2026-10-20 och tolv serier med skott i dag (så att "10 senaste" skiljer sig från alla)
const lg = [10.9, 10.4, 10.2, 10.0, 10.1, 9.9, 9.5, 9.8, 10.3, 9.6];
for (const s of db.serie.filter((x) => x.skytt_id === 1 && x.datum === '2026-10-20')) {
  s.total = null; s.stjarnor = null; lg.forEach((x, i) => db.skott.push({ serie_id: s.id, nr: i + 1, varde: x }));
}
for (let nr = 1; nr <= 12; nr++) {
  const id = db.nextId++; db.serie.push({ id, skytt_id: 1, gren_id: 1, datum: idag, nr, total: null, stjarnor: null, skapad: idag });
  lg.forEach((x, i) => db.skott.push({ serie_id: id, nr: i + 1, varde: Math.min(10.9, Math.round((x + (nr % 3) * 0.1 - 0.1) * 10) / 10) }));
}
// Bo skjuter salongsgevär: 44, 46, 48 och en serie med 5 fullträffar
[[44, 1], [46, 2], [48, 3]].forEach(([t, nr]) => db.serie.push({ id: db.nextId++, skytt_id: 2, gren_id: 2, datum: idag, nr, total: t, stjarnor: 1, skapad: idag }));
const sg = db.nextId++; db.serie.push({ id: sg, skytt_id: 2, gren_id: 2, datum: idag, nr: 4, total: null, stjarnor: null, skapad: idag });
[10.1, 10.1, 10.1, 10.1, 10.1].forEach((v, i) => db.skott.push({ serie_id: sg, nr: i + 1, varde: v }));

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
let fel = 0;
p.on('pageerror', (e) => { fel++; console.log('SIDFEL', e.message); });
await koppla(p, db, []);
const kolla = (namn, ok, extra = '') => { if (!ok) fel++; console.log(ok ? 'OK  ' : 'FEL ', namn, extra); };
const v = (ms = 300) => p.waitForTimeout(ms);
const bredd = () => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

await p.goto(URL); await v();
await p.fill('#kod', 'kod123'); await p.click('button[type=submit]'); await v(700);

// ---------- förstasidan ----------
kolla('förstasidan är Senaste nytt', (await p.textContent('h1')) === 'Senaste nytt');
kolla('Hem-fliken aktiv', await p.$eval('.tabs a[data-route=hem]', (e) => e.classList.contains('active')));
const hem = (await p.textContent('main')).replace(/\s+/g, ' ');
for (const rubrik of ['Senaste skjutdagen', 'Nya utmärkelser', 'Form', 'Nya personbästa', 'Nära nästa steg']) kolla(`hem: ${rubrik}`, hem.includes(rubrik));
kolla('hem: senaste dagen är i dag', hem.includes(idag) && hem.includes('i dag'));
kolla('hem: båda grenarna samma dag', hem.includes('Luftgevär 10 m') && hem.includes('Salongsgevär 50 m'));
kolla('hem: platina för Stjärnregn på SG', hem.includes('Stjärnor i en serie – Platina'), hem.slice(0, 0));
kolla('hem: ingen sidled-skroll', await bredd());
await p.screenshot({ path: 'v1-hem.png', fullPage: true });
await p.click('.nyhet >> nth=0'); await v(200);
const ruta = (await p.textContent('#utmruta')).replace(/\s+/g, ' ');
kolla('hem: förklaring med hela stegen', ruta.includes('Brons') && ruta.includes('Silver') && ruta.includes('Guld') && (await p.$$('#utmruta .stegelista li')).length >= 1, ruta.slice(0, 160));
await p.screenshot({ path: 'v2-ruta.png' });
await p.click('#utmruta .stang'); await v(100);

// ---------- Mata in i egen flik, långa texter bryts ----------
await p.click('a.btn:has-text("Mata in serie")'); await v(500);
kolla('Mata in-fliken', (await p.textContent('h1')) === 'Mata in' && await p.$eval('.tabs a[data-route=mata]', (e) => e.classList.contains('active')));
kolla('inmatningskortet bryter rader', (await p.$eval('.card.form', (e) => getComputedStyle(e).whiteSpace)) === 'normal');
await p.click('#gren button:has-text("Salongsgevär")'); await v(300);
await p.click('#skytt button:has-text("Bo")'); await v(300);
await p.click('#satt button[data-satt=skott]'); await v(200);
for (let i = 0; i < 5; i++) await p.click('#knappsats button[data-v="10"]');
await p.click('#spara'); await v(800);
const msg = await p.textContent('#msg');
kolla('SG-serie sparad med ny utmärkelse', msg.includes('sparad') && msg.includes('Ny utmärkelse'), msg);
kolla('meddelandet ryms i bredd', await p.$eval('#msg', (e) => e.scrollWidth <= e.clientWidth + 1) && await bredd());
await p.screenshot({ path: 'v3-mata.png', fullPage: true });

// ---------- stegarna, direkt i modulen ----------
const steg = await p.evaluate(async () => {
  const m = await import('./utmarkelser.js?v=0.6.0');
  const gren = { kod: 'sg50', namn: 'Salongsgevär 50 m', antal_skott: 5, decimaler: false, fulltraff: '10.1', stjarna_fran: '10.1' };
  const ser = [44, 46, 47, 45, 45, 45].map((p, i) => ({ id: i + 1, datum: `2026-11-0${i + 1}`, nr: 1, poang: String(p), stjarnor: 0, skott: [] }));
  const st = m.stegar(m.beraknaUtmarkelser(ser, gren, {}));
  const lg = { kod: 'lg10', namn: 'Luftgevär 10 m', antal_skott: 10, decimaler: true, fulltraff: null, stjarna_fran: '10.2' };
  const guld = [97, 101, 103, 105].map((g, i) => ({ grans: String(g), namn: ['GULD', 'GULD ☆', 'GULD ☆☆', 'GULD ☆☆☆'][i] }));
  const st2 = m.stegar(m.beraknaUtmarkelser([{ id: 1, datum: '2026-11-01', nr: 1, poang: '107.5', stjarnor: 10, skott: [] }], lg, { guld }));
  const f = (l, id) => { const x = l.find((y) => y.id === id); return x && { niva: x.niva, steg: x.steg.map((s) => s.krav), nasta: x.nasta?.framsteg }; };
  return { serie: f(st, 'serieniva'), svit: f(st, 'svit1'), dag: f(st, 'jamndag'), stj: f(st, 'stj-serie'), mast: f(st2, 'mastarserie'), guld: f(st2, 'serieniva'), regn: f(st2, 'stj-serie'), ids: st.map((x) => x.id) };
});
console.log(JSON.stringify(steg));
kolla('SG serieresultat 43/45/47/49, guld nådd', steg.serie.niva === 3 && steg.serie.steg[0].includes('43') && steg.serie.steg[3].includes('49'));
kolla('SG 43+ i rad: 6 i rad ger silver', steg.svit.niva === 2 && steg.svit.nasta[0] === 6 && steg.svit.nasta[1] === 10);
kolla('SG ingen mästarserie, ingen formtopp, ingen mitt i prick', !steg.ids.includes('mastarserie') && !steg.ids.includes('formtopp') && !steg.ids.includes('mitt-i-prick'));
kolla('SG stjärnor i serie 2/3/4/5', steg.stj.steg.join('|').startsWith('2 ★') && steg.stj.steg[3].includes('Stjärnregn'));
kolla('LG guldnivå platina och mästarserie', steg.guld.niva === 4 && steg.mast.niva === 4 && steg.regn.niva === 4);

// ---------- skottnummerdiagrammet ----------
await p.goto(URL + '#/statistik'); await v(800);
await p.click('#fgren button:has-text("Luftgevär")'); await v(400);
const sek = '.card.skottnr';
kolla('skottnr: punkter för enskilda skott', (await p.$$(`${sek} .skott-a`)).length > 0 && (await p.$$(`${sek} .skott-c`)).length > 0);
kolla('skottnr: 10 senaste i egen linje', (await p.$$(`${sek} .linje-c`)).length > 0);
await p.locator(`${sek} >> nth=0`).scrollIntoViewIfNeeded();
await p.screenshot({ path: 'v4-skottnr.png', clip: await p.locator(`${sek} >> nth=0`).boundingBox() });
await p.uncheck(`${sek} input[data-skottnr=alla]`); await v(150);
kolla('skottnr: släck alla', !(await p.isVisible(`${sek} .lager-alla .linje-a`)) && await p.isVisible(`${sek} .lager-senaste .linje-c`));
await p.uncheck(`${sek} input[data-skottnr=senaste]`); await v(150);
kolla('skottnr: släck 10 senaste', !(await p.isVisible(`${sek} .lager-senaste .linje-c`)));
await p.check(`${sek} input[data-skottnr=alla]`); await p.check(`${sek} input[data-skottnr=senaste]`); await v(150);
kolla('skottnr: tänd igen', await p.isVisible(`${sek} .lager-alla .linje-a`) && await p.isVisible(`${sek} .lager-senaste .linje-c`));
await p.uncheck(`${sek} input[data-skottnr=senaste]`); await v(100);
await p.goto(URL + '#/skytt/1'); await v(700);
kolla('skottnr: valet minns på skyttsidan', !(await p.isChecked(`${sek} input[data-skottnr=senaste]`)) && !(await p.isVisible(`${sek} .lager-senaste .linje-c`)));
await p.check(`${sek} input[data-skottnr=senaste]`);
kolla('skyttsidan: stegar med pips', (await p.$$('#utmarkelser .pips')).length > 3);
await p.screenshot({ path: 'v5-skytt.png', fullPage: true });
kolla('ingen sidled-skroll', await bredd());
console.log('fel:', fel); await b.close(); process.exit(fel ? 1 : 0);
