// Utmärkelser (F-43) som stegar (v0.6.0). Räknas fram ur serierna – lagras inte. Allt är per skytt och gren.
// Varje stege har upp till fyra steg: 1 Brons, 2 Silver, 3 Guld, 4 Platina. Nivån är steget i stegen,
// inte en jämförelse mellan stegar (Henrik 2026-12-01). Gränserna står i matrisen i projektdokumentet.
import { esc, fmt, maxSkott } from './lib.js?v=0.6.0';

export const NIVAER = { 1: 'Brons', 2: 'Silver', 3: 'Guld', 4: 'Platina' };

// Seriegränser för grenar som inte har guldnivåer i databasen (Henrik 2026-12-01)
const SERIENIVAER = { sg50: [43, 45, 47, 49] };
// Formtopp: snitt över tio serier i följd (bara luftgevär)
const FORMTOPP = { lg10: [95, 97, 100, 103] };

const ordning = (a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.nr - b.nr);

// De fyra resultatnivåerna för grenen: guldnivåerna om de finns, annars grenens egna seriegränser
export function resultatNivaer(gren, guld = []) {
  const g = [...guld].sort((a, b) => Number(a.grans) - Number(b.grans)).slice(0, 4).map((x) => ({ grans: Number(x.grans), namn: x.namn, guld: true }));
  if (g.length) return g;
  return (SERIENIVAER[gren.kod] ?? []).map((v) => ({ grans: v, namn: `${v}+`, guld: false }));
}

// Datum då en svit första gången nådde 1, 2, 3 … (index k-1 = datum då sviten blev k lång)
function svitDatum(sekvens) {
  const forsta = []; let i = 0;
  for (const x of sekvens) {
    if (x.nollstall) i = 0;
    i = x.ok ? i + 1 : 0;
    if (i > forsta.length) forsta.push(x.datum);
  }
  return forsta;
}

// Veckonummer räknat från 1970 (måndag–söndag)
const vecka = (datum) => Math.floor((Date.UTC(+datum.slice(0, 4), +datum.slice(5, 7) - 1, +datum.slice(8, 10)) / 864e5 + 3) / 7);

// egna: skyttens serier i grenen (v_serie-rader med poang, stjarnor, skott, datum, nr)
// extra: { guld: guldnivåer för grenen, kvallens: [{datum}], malNatt: [{sasong, datum}] }
// Returnerar ett steg per rad: { id, stege, grupp, namn, niva, krav, forklaring, datum, framsteg }
export function beraknaUtmarkelser(egna, gren, extra = {}) {
  const ser = [...egna].sort(ordning);
  const ut = [];
  const poang = (s) => Number(s.poang);
  const n = gren.antal_skott;
  const stege = (id, grupp, namn, forklaring, steg) => steg.forEach((s) => ut.push({
    id: `${id}-${s.niva}`, stege: id, grupp, namn, niva: s.niva, krav: s.krav, forklaring, datum: s.datum ?? null, framsteg: s.framsteg ?? null,
  }));
  // Stege där steg k tas vid den k:te händelsen (händelser = datum i tidsordning)
  const antal = (id, grupp, namn, forklaring, handelser, ks, krav) => stege(id, grupp, namn, forklaring, ks.map((k, i) => ({
    niva: i + 1, krav: krav(k), datum: handelser[k - 1], framsteg: [Math.min(handelser.length, k), k],
  })));

  // ---------- Milstolpar ----------
  const dagar = [...new Set(ser.map((s) => s.datum))].sort();
  antal('serier', 'Milstolpar', 'Serier skjutna', `Alla serier i ${gren.namn} räknas, oavsett resultat – det är träningen som belönas.`,
    ser.map((s) => s.datum), [25, 50, 100, 250], (k) => `${k} serier`);
  antal('dagar', 'Milstolpar', 'Skjutdagar', 'Antal olika dagar du har skjutit. Visar att du kommer tillbaka och tränar regelbundet.',
    dagar, [10, 25, 50, 100], (k) => `${k} dagar`);
  const veckor = [...new Set(dagar.map(vecka))].sort((a, b) => a - b);
  const veckoSvit = svitDatum(veckor.map((w, i) => ({ ok: true, nollstall: i > 0 && w !== veckor[i - 1] + 1, datum: dagar.find((d) => vecka(d) === w) })));
  antal('veckosvit', 'Milstolpar', 'Veckosvit', 'Veckor i följd (måndag–söndag) där du har skjutit minst en gång. En vecka utan skytte bryter sviten.',
    veckoSvit, [3, 6, 10, 20], (k) => `${k} veckor i rad`);

  // ---------- Resultat ----------
  const niv = resultatNivaer(gren, extra.guld);
  if (niv.length) {
    const ar = niv[0].guld;
    const nivText = (g) => (ar ? `${g.namn} (minst ${fmt(g.grans, 0)})` : `minst ${fmt(g.grans, 0)} poäng`);
    stege('serieniva', 'Resultat', ar ? 'Guldnivå' : 'Serieresultat',
      ar ? 'Första gången du skjuter en serie på varje guldnivå.' : `Första gången du skjuter en serie på minst ${niv.map((g) => g.grans).join(', ')} poäng.`,
      niv.map((g, i) => ({ niva: i + 1, krav: `En serie på ${nivText(g)}`, datum: ser.find((s) => poang(s) >= g.grans)?.datum })));
    if (ar) {
      const topp = niv[niv.length - 1].grans + 2;
      stege('mastarserie', 'Resultat', 'Mästarserie', `En serie på minst ${fmt(topp, 0)} poäng – två poäng över den högsta guldnivån. En riktigt stor serie.`,
        [{ niva: 4, krav: `En serie på minst ${fmt(topp, 0)}`, datum: ser.find((s) => poang(s) >= topp)?.datum }]);
    }
    // Serier i följd (i skjutordning, även över flera dagar) på minst en nivå
    niv.slice(0, 2).forEach((g, j) => {
      const forsta = svitDatum(ser.map((s) => ({ ok: poang(s) >= g.grans, datum: s.datum })));
      antal(`svit${j + 1}`, 'Resultat', `${g.namn} i rad`,
        `Serier i följd som alla är minst ${fmt(g.grans, 0)} poäng, i den ordning de skjutits och även över flera dagar. En enda serie under bryter sviten.`,
        forsta, [3, 5, 10, 20], (k) => `${k} serier i rad`);
    });
    const dagMed = (grans) => dagar.find((d) => { const p = ser.filter((s) => s.datum === d); return p.length >= 3 && p.every((s) => poang(s) >= grans); });
    stege('jamndag', 'Resultat', 'Jämn dag', 'En dag med minst tre serier där alla serier når nivån. Jämnhet slår enstaka toppserier.',
      niv.map((g, i) => ({ niva: i + 1, krav: `Alla serier en dag på ${nivText(g)}`, datum: dagMed(g.grans) })));
  }
  const ft = FORMTOPP[gren.kod];
  if (ft) {
    const glid = [];
    for (let i = 9; i < ser.length; i++) glid.push({ v: ser.slice(i - 9, i + 1).reduce((a, s) => a + poang(s), 0) / 10, datum: ser[i].datum });
    stege('formtopp', 'Resultat', 'Formtopp', 'Snittet över tio serier i följd (i skjutordning). Belönar att hålla en hög nivå länge.',
      ft.map((t, i) => ({ niva: i + 1, krav: `Snitt ${fmt(t, 0)} över 10 serier i följd`, datum: glid.find((x) => x.v >= t)?.datum })));
  }

  // ---------- Stjärnor ----------
  const stjKs = n === 10 ? [6, 8, 9, 10] : n === 5 ? [2, 3, 4, 5] : [Math.ceil(n * 0.6), Math.ceil(n * 0.8), n - 1, n];
  const bastaStj = Math.max(0, ...ser.map((s) => s.stjarnor ?? 0));
  stege('stj-serie', 'Stjärnor', 'Stjärnor i en serie',
    `Flest stjärnor i en och samma serie. En stjärna är ett skott på ${fmt(gren.stjarna_fran, 1)} eller mer${gren.decimaler ? ' (inre delen av tian)' : ' (fullträff)'}. Platina = Stjärnregn, alla ${n} skotten.`,
    stjKs.map((k, i) => ({ niva: i + 1, krav: k === n ? `Stjärnregn – alla ${n} skott` : `${k} ★ i en serie`, datum: ser.find((s) => (s.stjarnor ?? 0) >= k)?.datum, framsteg: [Math.min(bastaStj, k), k] })));
  antal('stj-tot', 'Stjärnor', 'Stjärnor totalt', `Alla stjärnor du samlat i ${gren.namn}. Alla serier räknas.`,
    ser.flatMap((s) => Array(s.stjarnor ?? 0).fill(s.datum)), [100, 250, 500, 1000], (k) => `${k} stjärnor`);

  // ---------- Skott (bara serier inmatade skott för skott) ----------
  const medSkott = ser.filter((s) => s.skott?.length);
  if (medSkott.length) {
    const vals = (s) => s.skott.map(Number);
    const hela = medSkott.filter((s) => s.skott.length === n);
    if (gren.decimaler) {
      const max = maxSkott(gren);
      antal('mitt-i-prick', 'Skott', 'Mitt i prick', `Skott på ${fmt(max, 1)} – det högsta som går, mitt i prick.`,
        medSkott.flatMap((s) => vals(s).filter((v) => v >= max - 1e-9).map(() => s.datum)), [1, 5, 15, 30], (k) => (k === 1 ? `Ett skott på ${fmt(max, 1)}` : `${k} skott på ${fmt(max, 1)}`));
    }
    const golv = gren.decimaler ? 9.8 : 9;
    const golvTxt = fmt(golv, gren.decimaler ? 1 : 0);
    antal('inga-misstag', 'Skott', 'Inga misstag', `Hela serier där inget skott är under ${golvTxt}. Det handlar om att undvika de dåliga skotten.`,
      hela.filter((s) => vals(s).every((v) => v >= golv)).map((s) => s.datum), [1, 5, 15, 30], (k) => (k === 1 ? 'En serie' : `${k} serier`));
    antal('perfekt-serie', 'Skott', 'Perfekt serie', `Serier där alla ${n} skotten är 10 eller mer.`,
      hela.filter((s) => vals(s).every((v) => v >= 10)).map((s) => s.datum), [1, 3, 10, 25], (k) => (k === 1 ? 'En perfekt serie' : `${k} perfekta serier`));
    let dag = null;
    const tior = svitDatum(medSkott.flatMap((s) => { const ny = s.datum !== dag; dag = s.datum; return vals(s).map((v, i) => ({ ok: v >= 10, nollstall: ny && i === 0, datum: s.datum })); }));
    antal('tiosvit', 'Skott', 'Tior i rad', 'Skott i följd samma dag som är 10 eller mer – sviten får fortsätta in i nästa serie.',
      tior, [5, 10, 20, 30], (k) => `${k} tior i rad`);
    antal('tior-tot', 'Skott', 'Tior totalt', 'Alla skott på 10 eller mer, i serier inmatade skott för skott.',
      medSkott.flatMap((s) => vals(s).filter((v) => v >= 10).map(() => s.datum)), [100, 500, 1000, 2500], (k) => `${k.toLocaleString('sv-SE')} tior`);
  }

  // ---------- Rekord ----------
  let max = -Infinity; const rek = [];
  for (const s of ser) { if (poang(s) > max) { if (max > -Infinity) rek.push(s.datum); max = poang(s); } }
  antal('rekord', 'Rekord', 'Rekordjägare', 'Gånger du har slagit ditt personbästa för en serie. Den allra första serien räknas inte som rekord.',
    rek, [3, 5, 10, 15], (k) => `${k} personbästa`);

  // ---------- Familjen (kräver data om de andra) ----------
  if (extra.kvallens) {
    antal('kvallens', 'Familjen', 'Kvällens skytt',
      'Kvällens skytt är den som skjuter mest över sitt eget tidigare snitt en kväll när minst två i familjen skjuter. Alla kan vinna, oavsett nivå.',
      extra.kvallens.map((x) => x.datum).sort(), [1, 5, 10, 25], (k) => (k === 1 ? 'En gång' : `${k} gånger`));
  }
  if (extra.malNatt) {
    antal('mal-natt', 'Familjen', 'Målet nått',
      'Säsonger där ditt snitt (efter minst fem serier) når målet du satt under Statistik → Säsongsmål.',
      extra.malNatt.map((x) => x.datum).sort(), [1, 2, 3, 5], (k) => (k === 1 ? 'En säsong' : `${k} säsonger`));
  }
  return ut;
}

// Tagna steg, nyaste först
export const tagna = (lista) => lista.filter((u) => u.datum).sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : b.niva - a.niva));

// Slå ihop stegen till en rad per stege: högsta tagna nivån och nästa steg att ta
export function stegar(lista) {
  const m = new Map();
  for (const u of lista) {
    if (!m.has(u.stege)) m.set(u.stege, { id: u.stege, grupp: u.grupp, namn: u.namn, forklaring: u.forklaring, steg: [] });
    m.get(u.stege).steg.push(u);
  }
  return [...m.values()].map((s) => {
    s.steg.sort((a, b) => a.niva - b.niva);
    const hogsta = s.steg.filter((x) => x.datum).pop() ?? null;
    return { ...s, niva: hogsta?.niva ?? 0, datum: hogsta?.datum ?? null, krav: hogsta?.krav ?? null,
      nasta: s.steg.find((x) => !x.datum && x.niva > (hogsta?.niva ?? 0)) ?? null, antalTagna: s.steg.filter((x) => x.datum).length };
  });
}
const kvot = (st) => (st.nasta?.framsteg ? st.nasta.framsteg[0] / st.nasta.framsteg[1] : 0);
// Tagna först (högst nivå, sedan nyast), därefter de som är närmast nästa steg
export const sorteraStegar = (lista) => [...lista].sort((a, b) => (b.niva - a.niva) || (a.datum && b.datum ? (a.datum < b.datum ? 1 : -1) : 0) || (kvot(b) - kvot(a)));

// Nya steg som en ny serie gav (för grattis vid inmatning)
export function nyaMed(egna, gren, extra, nyttId) {
  const fore = new Set(tagna(beraknaUtmarkelser(egna.filter((s) => s.id !== nyttId), gren, extra)).map((u) => u.id));
  return tagna(beraknaUtmarkelser(egna, gren, extra)).filter((u) => !fore.has(u.id));
}

// Säsongsmål som nåtts: datumet då säsongens snitt (minst 5 serier) först nådde målet
export function malNattFor(egna, mal, skyttId, grenId, sasongFor) {
  return mal.filter((m) => m.skytt_id === skyttId && m.gren_id === grenId).map((m) => {
    const ss = egna.filter((s) => sasongFor(s.datum) === m.sasong).sort(ordning);
    let sum = 0; let datum = null;
    ss.forEach((s, i) => { sum += Number(s.poang); if (!datum && i >= 4 && sum / (i + 1) >= Number(m.snitt)) datum = s.datum; });
    return datum ? { sasong: m.sasong, datum } : null;
  }).filter(Boolean);
}

export const IKON = { Milstolpar: '◎', Resultat: '✦', Stjärnor: '★', Skott: '◉', Rekord: '▲', Familjen: '♥' };

const pips = (st) => `<span class="pips" aria-hidden="true">${st.steg.map((x) => `<i class="pip niva${x.niva}${x.datum ? ' fylld' : ''}"></i>`).join('')}</span>`;
const stapel = (f, stor = false) => `<span class="markestapel${stor ? ' stor' : ''}"><span style="width:${Math.round((100 * f[0]) / f[1])}%"></span></span>`;

// Ett märke per stege är en knapp – tryck för förklaringen. nyckel = det som står i data-utm (standard stegens id)
export function marke(st, nyckel = st.id) {
  const f = st.nasta?.framsteg;
  const status = st.niva ? `${NIVAER[st.niva]} · ${st.datum}` : f ? `${f[0]} av ${f[1]}` : 'inte än';
  return `<button type="button" class="marke niva${st.niva}${st.niva ? ' tagen' : ''}" data-utm="${esc(nyckel)}" aria-label="${esc(st.namn)} – ${st.niva ? `${esc(NIVAER[st.niva])}, tagen ${esc(st.datum)}` : 'inte tagen än'}. Visa förklaring">
    <span class="markeikon" aria-hidden="true">${IKON[st.grupp] ?? '•'}</span>
    <span class="markenamn">${esc(st.namn)}</span>
    ${pips(st)}
    <small>${esc(status)}${st.niva && f ? ` · nästa ${f[0]} av ${f[1]}` : ''}</small>
    ${f ? stapel(f) : ''}
  </button>`;
}

// Förklaringsruta: kopplas en gång per sida. hamta(knapp) ger stegen (från stegar()) som ska visas
export function kopplaForklaring(el, hamta) {
  el.utmHamta = hamta;                      // senaste sidans uppslag gäller
  if (el.utmKopplad) return;
  el.utmKopplad = true;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-utm]'); if (!b) return;
    const st = el.utmHamta?.(b);
    if (!st) return;
    let ruta = document.getElementById('utmruta');
    if (!ruta) {
      ruta = document.createElement('div'); ruta.id = 'utmruta'; ruta.className = 'utmruta'; ruta.setAttribute('role', 'dialog'); ruta.setAttribute('aria-modal', 'true');
      document.body.appendChild(ruta);
      ruta.addEventListener('click', (ev) => { if (ev.target === ruta || ev.target.closest('.stang')) ruta.hidden = true; });
      document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') ruta.hidden = true; });
    }
    ruta.innerHTML = `<div class="utmkort niva${st.niva}${st.niva ? ' tagen' : ''}">
      <div class="utmtopp"><span class="markeikon" aria-hidden="true">${IKON[st.grupp] ?? '•'}</span>
        <div><h3>${esc(st.namn)}</h3><span class="nivaetikett">${st.niva ? esc(NIVAER[st.niva]) : 'Inte tagen än'} · ${esc(st.grupp)}${st.vem ? ` · ${esc(st.vem)}` : ''}</span></div></div>
      <p>${esc(st.forklaring)}</p>
      <ol class="stegelista">${st.steg.map((x) => `<li class="niva${x.niva}${x.datum ? ' tagen' : ''}">
        <b>${esc(NIVAER[x.niva])}</b><span>${esc(x.krav)}</span>
        <small>${x.datum ? `Tagen ${esc(x.datum)}` : x.framsteg ? `${x.framsteg[0]} av ${x.framsteg[1]}` : 'inte än'}</small>
        ${!x.datum && x.framsteg && x === st.nasta ? stapel(x.framsteg, true) : ''}</li>`).join('')}</ol>
      <button type="button" class="btn stang">Stäng</button>
    </div>`;
    ruta.hidden = false;
    ruta.querySelector('.stang').focus();
  });
}
