// Förstasidan (v0.6.0): Senaste nytt – senaste skjutdagen, nya utmärkelser, form, personbästa, nära nästa steg och säsongsmål.
import { api, esc, fmt } from './lib.js?v=0.6.0';
import { form, formPil, kvallensLista, sasongFor, sasongNamn, aktuellSasong } from './statistikA.js?v=0.6.0';
import { beraknaUtmarkelser, stegar, tagna, malNattFor, kopplaForklaring, NIVAER, IKON } from './utmarkelser.js?v=0.6.0';

const ordning = (a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.nr - b.nr);
const kort = (gren) => gren.namn.split(' ')[0];
const pt = (v, gren) => fmt(v, gren.decimaler || Number(v) % 1 ? 1 : 0);   // 50,5 på salongsgevär ska inte bli 51
const dagarSedan = (datum) => Math.round((Date.now() - Date.parse(`${datum}T12:00`)) / 864e5);
const nar = (datum) => { const d = dagarSedan(datum); return d <= 0 ? 'i dag' : d === 1 ? 'i går' : d < 7 ? `${d} dagar sedan` : datum; };

export async function renderHem(app, g) {
  const [serier, dagar, mal] = await Promise.all([
    api('v_serie?select=id,datum,nr,skytt_id,gren_id,poang,stjarnor,inmatning,skott,ofullstandig&order=datum,nr'),
    api('v_dag?select=datum,skytt_id,gren_id,serier,snitt,basta,samsta,stjarnor,kommentar&order=datum'),
    api('mal?select=*'),
  ]);
  const namn = (id) => g.skyttar.find((s) => s.id === id)?.namn ?? '?';
  const lank = (id) => `<a href="#/skytt/${id}" class="skyttlank">${esc(namn(id))}</a>`;

  if (!serier.length) {
    app.innerHTML = `<h1>Senaste nytt</h1><section class="card"><p>Inga serier än.</p><a class="btn primar" href="#/mata">Mata in första serien</a></section>`;
    return;
  }

  // Utmärkelser per skytt och gren (samma som på skyttsidan)
  const perPar = [];
  for (const gren of g.grenar) {
    const allaGren = serier.filter((s) => s.gren_id === gren.id);
    if (!allaGren.length) continue;
    const kv = kvallensLista(allaGren, dagar.filter((x) => x.gren_id === gren.id));
    for (const sk of g.skyttar) {
      const egna = allaGren.filter((s) => s.skytt_id === sk.id);
      if (!egna.length) continue;
      const u = beraknaUtmarkelser(egna, gren, { guld: g.guld.filter((x) => x.gren_id === gren.id), kvallens: kv.filter((x) => x.skytt_id === sk.id), malNatt: malNattFor(egna, mal, sk.id, gren.id, sasongFor) });
      perPar.push({ sk, gren, egna, dagE: dagar.filter((x) => x.gren_id === gren.id && x.skytt_id === sk.id), u, st: stegar(u), kv });
    }
  }
  const uppslag = new Map();   // data-utm → stege (för förklaringsrutan)
  const nyckel = (p, stegeId) => { const k = `${p.sk.id}|${p.gren.id}|${stegeId}`; uppslag.set(k, { ...p.st.find((x) => x.id === stegeId), vem: `${p.sk.namn}, ${p.gren.namn}` }); return k; };
  kopplaForklaring(app, (b) => uppslag.get(b.dataset.utm));

  // ---------- senaste skjutdagen ----------
  const sistaDatum = dagar[dagar.length - 1].datum;
  const sistaDag = g.grenar.map((gren) => {
    const dd = dagar.filter((x) => x.datum === sistaDatum && x.gren_id === gren.id).sort((a, b) => Number(b.snitt) - Number(a.snitt));
    if (!dd.length) return '';
    const kvall = perPar.find((p) => p.gren.id === gren.id)?.kv.find((x) => x.datum === sistaDatum);
    return `<div class="hemgren"><h3>${esc(gren.namn)}</h3>
      ${dd.map((x) => `<div class="skyttrad">
        <div class="skyttnamn"><b>${lank(x.skytt_id)}</b><span class="muted">${x.serier} serier · snitt <b class="vit">${fmt(x.snitt, 2)}</b> · ★ ${x.stjarnor}</span></div>
        <div class="seriechips">${serier.filter((s) => s.datum === sistaDatum && s.gren_id === gren.id && s.skytt_id === x.skytt_id).sort(ordning)
          .map((s) => `<a href="#/serie/${s.id}" class="seriechip${s.inmatning === 'skott' ? ' harskott' : ''}"><small>${s.nr}</small>${pt(s.poang, gren)}<span class="stj">★${s.stjarnor ?? '–'}</span></a>`).join('')}</div>
        ${x.kommentar ? `<p class="kommentartext">${esc(x.kommentar)}</p>` : ''}
      </div>`).join('')}
      ${kvall ? `<p class="kvallensrad">♥ Kvällens skytt: <b>${lank(kvall.skytt_id)}</b> – ${fmt(kvall.diff, 2)} över sitt snitt</p>` : ''}
    </div>`;
  }).join('');

  // ---------- nya utmärkelser (senaste 10 stegen i familjen) ----------
  // Samma skytt och stege samma dag visas en gång, med det högsta steget
  const sedda = new Set();
  const nya = perPar.flatMap((p) => tagna(p.u).map((u) => ({ p, u }))).sort((a, b) => (a.u.datum < b.u.datum ? 1 : a.u.datum > b.u.datum ? -1 : b.u.niva - a.u.niva))
    .filter(({ p, u }) => { const k = `${p.sk.id}|${p.gren.id}|${u.stege}|${u.datum}`; if (sedda.has(k)) return false; sedda.add(k); return true; }).slice(0, 10);

  // ---------- form per skytt och gren (skjutit senaste 120 dagarna) ----------
  const formRader = perPar.filter((p) => p.dagE.length >= 2 && dagarSedan(p.dagE[p.dagE.length - 1].datum) <= 120).map((p) => {
    const snitt = p.egna.reduce((a, s) => a + Number(s.poang), 0) / p.egna.length;
    return { p, snitt, f: form(p.dagE, snitt), sist: p.dagE[p.dagE.length - 1] };
  }).sort((a, b) => (b.f?.diff ?? -99) - (a.f?.diff ?? -99));

  // ---------- personbästa senaste 90 dagarna ----------
  const rekord = perPar.flatMap((p) => {
    const ser = [...p.egna].sort(ordning); let max = -Infinity; const ut = [];
    for (const s of ser) { if (Number(s.poang) > max) { if (max > -Infinity) ut.push({ p, s, forra: max }); max = Number(s.poang); } }
    return ut;
  }).filter((x) => dagarSedan(x.s.datum) <= 90).sort((a, b) => (a.s.datum < b.s.datum ? 1 : -1)).slice(0, 6);

  // ---------- nära nästa steg ----------
  const nara = g.skyttar.map((sk) => {
    const kand = perPar.filter((p) => p.sk.id === sk.id).flatMap((p) => p.st.filter((st) => st.nasta?.framsteg && st.nasta.framsteg[0] > 0).map((st) => ({ p, st, kvot: st.nasta.framsteg[0] / st.nasta.framsteg[1] })));
    return kand.sort((a, b) => b.kvot - a.kvot)[0];
  }).filter(Boolean).sort((a, b) => b.kvot - a.kvot);

  // ---------- säsongsmål ----------
  const sasong = aktuellSasong();
  const malRader = mal.filter((m) => m.sasong === sasong).map((m) => {
    const gren = g.grenar.find((x) => x.id === m.gren_id);
    const p = serier.filter((s) => s.skytt_id === m.skytt_id && s.gren_id === m.gren_id && sasongFor(s.datum) === sasong).map((s) => Number(s.poang));
    return gren ? { m, gren, snitt: p.length ? p.reduce((a, v) => a + v, 0) / p.length : null, n: p.length } : null;
  }).filter(Boolean);

  app.innerHTML = `
    <div class="hemtopp"><h1>Senaste nytt</h1><a class="btn primar" href="#/mata">+ Mata in serie</a></div>

    <section class="card">
      <div class="rubrikrad"><h2>Senaste skjutdagen</h2><span class="muted">${esc(sistaDatum)} · ${esc(nar(sistaDatum))}</span></div>
      ${sistaDag}
    </section>

    ${nya.length ? `<section class="card">
      <h2>Nya utmärkelser</h2>
      <ul class="nyheter">${nya.map(({ p, u }) => `<li><button type="button" class="nyhet niva${u.niva}" data-utm="${esc(nyckel(p, u.stege))}">
        <span class="markeikon" aria-hidden="true">${IKON[u.grupp] ?? '•'}</span>
        <span class="nyhettext"><b>${esc(u.namn)} – ${esc(NIVAER[u.niva])}</b><small>${esc(p.sk.namn)} · ${esc(kort(p.gren))} · ${esc(u.krav)}</small></span>
        <small class="nyhetdatum">${esc(nar(u.datum))}</small></button></li>`).join('')}</ul>
      <p class="hjalp">Tryck för att se hela stegen.</p>
    </section>` : ''}

    ${formRader.length ? `<section class="card">
      <h2>Form</h2>
      <div class="tabellwrap"><table class="tabell">
        <thead><tr><th>Skytt</th><th class="tal">Form</th><th class="tal">Senaste dag</th><th class="tal">Snitt</th></tr></thead>
        <tbody>${formRader.map((r) => `<tr><td><b>${lank(r.p.sk.id)}</b><small class="datum">${esc(kort(r.p.gren))}</small></td><td class="tal">${formPil(r.f)}</td>
          <td class="tal">${fmt(r.sist.snitt, 2)}<small class="datum">${esc(r.sist.datum)}</small></td><td class="tal">${fmt(r.snitt, 2)}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="hjalp">Form = snitt av de senaste tre dagarna mot eget snitt per serie. Skyttar som skjutit de senaste 120 dagarna.</p>
    </section>` : ''}

    ${rekord.length ? `<section class="card">
      <h2>Nya personbästa</h2>
      <ul class="nyheter">${rekord.map((x) => `<li class="rekordnyhet"><span class="markeikon" aria-hidden="true">▲</span>
        <span class="nyhettext"><b>${lank(x.p.sk.id)} ${pt(x.s.poang, x.p.gren)}</b><small>${esc(kort(x.p.gren))} · förra ${pt(x.forra, x.p.gren)}</small></span>
        <small class="nyhetdatum">${esc(nar(x.s.datum))}</small></li>`).join('')}</ul>
      <p class="hjalp">Serier som slog personbästa de senaste 90 dagarna.</p>
    </section>` : ''}

    ${nara.length ? `<section class="card">
      <h2>Nära nästa steg</h2>
      <ul class="nyheter">${nara.map(({ p, st }) => `<li><button type="button" class="nyhet niva${st.nasta.niva}" data-utm="${esc(nyckel(p, st.id))}">
        <span class="markeikon" aria-hidden="true">${IKON[st.grupp] ?? '•'}</span>
        <span class="nyhettext"><b>${esc(p.sk.namn)}: ${esc(st.namn)} – ${esc(NIVAER[st.nasta.niva])}</b>
          <small>${esc(kort(p.gren))} · ${st.nasta.framsteg[0]} av ${st.nasta.framsteg[1]}</small>
          <span class="markestapel"><span style="width:${Math.round((100 * st.nasta.framsteg[0]) / st.nasta.framsteg[1])}%"></span></span></span></button></li>`).join('')}</ul>
      <p class="hjalp">Den utmärkelse varje skytt har närmast till nästa steg.</p>
    </section>` : ''}

    ${malRader.length ? `<section class="card">
      <h2>Säsongsmål ${esc(sasongNamn(sasong))}</h2>
      ${malRader.map((r) => { const d = r.gren.decimaler ? 1 : 0, mv = Number(r.m.snitt); return `<div class="malrad"><div class="malhuvud"><b>${lank(r.m.skytt_id)}</b><span class="muted liten">${esc(kort(r.gren))} · ${r.n} serier</span></div>
        ${r.snitt === null ? `<p class="muted liten">Mål ${fmt(mv, d)} – inga serier än</p>` : `<div class="matare${r.snitt >= mv ? ' klar' : ''}"><div class="fyllning" style="width:${Math.round(Math.max(0, Math.min(1, (r.snitt - (mv - 5)) / 5)) * 100)}%"></div></div>
        <span class="liten">${fmt(r.snitt, 2)} av ${fmt(mv, d)} · ${r.snitt >= mv ? '<b class="form upp">mål nått!</b>' : `${fmt(mv - r.snitt, 2)} kvar`}</span>`}</div>`; }).join('')}
    </section>` : ''}`;
}
