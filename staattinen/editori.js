// Superedit: käyttöliittymä. Logiikka, joka vastaa supermodin kääntäjää, on tiedostossa ydin.js.
import * as Y from "./ydin.js";
import * as ROM from "./rom.js";
import * as SAPI from "./staattinen_api.js";

const $ = (id) => document.getElementById(id);
const L = 16;                                         // laatan koko pikseleinä
const TEHOSTEET = ["ei", "itiot", "tarina", "valot", "hiekka", "kipinat", "uija", "kaytava"];
const FX = ["", "Happo"];
const HUD_RIVIT = 2, KAMERA_LEVEYS = 16, KAMERA_KORKEUS = 14;

// --- tila ------------------------------------------------------------------------------------------------------------
const S = {
  huone: null, pohja: "", asetukset: [], kartta: [], tausta: null, leimaukset: [], uudet: {},
  merkit: {}, leveys: 16, korkeus: 16, ratkaistu: null, historia: [], tulevat: [], muutettu: false,
};
const V = {
  zoom: 2, x: 20, y: 20, kerros: "kartta", tyokalu: "kyna", sivellin: { laji: "merkki", merkki: "." },
  peiliH: false, peiliV: false, tyyppi: "kiintea", bts: 0,
  valittuPalikka: "ammuttava_pys", ulkonakoSana: null, poimitaanUlkonakoa: false,
  nayta: { tausta: true, etuala: true, fysiikka: false, piilotetut: true, ruudukko: true, kamera: true, mitat: true, kohteet: true, leimat: false },
  hiiri: null, veto: null, valittuLeimaus: -1, leimaNimi: null, leimaKerros: "kartta", leimaH: false,
  aloitus: null, asetetaanAloitusta: false, valilyonti: false, laatastoZoom: 2, valilehti: "merkit",
};
let laatasto = null;            // laataston kuva (512x512, 32 laattaa rivillä)
let eiTyhjatLaatat = null;      // Set<number> laataston laatoista, joissa on näkyviä pikseleitä
let staattinenTila = false;     // true = GitHub Pages / staattinen selaintila ilman Python-palvelinta
let romData = null;             // käyttäjän valitsema Super Metroid -ROM (Uint8Array)
let romNimi = "";
let selainHakija = null;
let tiedostoKahva = null;       // File System Access API -kahva käyttäjän avaamalle .txt-tiedostolle
let omaTiedostoNimi = null;
let fysiikkaAuto = false;
const laatastoValimuisti = new Map();
const eiTyhjatValimuisti = new WeakMap();
const kerrosKuva = document.createElement("canvas");
const kangas = $("kangas"), ctx = kangas.getContext("2d");

// --- apufunktiot -----------------------------------------------------------------------------------------------------
async function api(polku, runko) {
  const vastaus = await fetch(polku, runko === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(runko),
  });
  const data = await vastaus.json();
  data._koodi = vastaus.status;
  return data;
}

function tila(teksti, laji = "") {
  const t = $("tila");
  t.textContent = teksti;
  t.className = "tila " + laji;
  t.title = teksti;
}

function ilmoita(teksti, laji = "", napit = [["Sulje", null]]) {
  return new Promise((valmis) => {
    const ikkuna = $("ilmoitus");
    ikkuna.className = "ilmoitus " + laji;
    ikkuna.textContent = teksti;
    const rivi = document.createElement("div");
    for (const [nimi, arvo] of napit) {
      const b = document.createElement("button");
      b.textContent = nimi;
      b.style.marginRight = "6px";
      b.onclick = () => { ikkuna.hidden = true; valmis(arvo); };
      rivi.appendChild(b);
    }
    ikkuna.appendChild(rivi);
    ikkuna.hidden = false;
  });
}

function hex(n, pituus = 2) { return n.toString(16).toUpperCase().padStart(pituus, "0"); }
function tyyppiNimi(sana) { return Y.TYYPPIVARIT[Y.tyyppi(sana)][1]; }

function piirraLaatta(c, sana, px, py, koko = L) {
  if (sana === null || sana === undefined) {
    c.fillStyle = "#f0f"; c.fillRect(px, py, koko, koko);
    c.strokeStyle = "#000"; c.beginPath(); c.moveTo(px, py); c.lineTo(px + koko, py + koko); c.moveTo(px + koko, py); c.lineTo(px, py + koko); c.stroke();
    return;
  }
  if (!laatasto) return;
  const n = sana & 0x3FF, h = sana & Y.PEILI_X, v = sana & Y.PEILI_Y;
  const sx = (n % 32) * L, sy = Math.floor(n / 32) * L;
  if (!h && !v) { c.drawImage(laatasto, sx, sy, L, L, px, py, koko, koko); return; }
  c.save();
  c.translate(px + (h ? koko : 0), py + (v ? koko : 0));
  c.scale(h ? -1 : 1, v ? -1 : 1);
  c.drawImage(laatasto, sx, sy, L, L, 0, 0, koko, koko);
  c.restore();
}

function pikkukuva(ruudut, koko = 32) {
  const c = document.createElement("canvas");
  c.width = c.height = koko;
  const k = c.getContext("2d");
  k.imageSmoothingEnabled = false;
  if (ruudut.length === 1) piirraLaatta(k, ruudut[0][0], 0, 0, koko);
  else ruudut.slice(0, 4).forEach(([s], i) => piirraLaatta(k, s, (i % 2) * koko / 2, Math.floor(i / 2) * koko / 2, koko / 2));
  return c;
}

// --- huoneen tila ----------------------------------------------------------------------------------------------------
function ratkaisuTila() {
  return {
    leveys: S.leveys, korkeus: S.korkeus, merkit: S.merkit, kartta: S.kartta, tausta: S.tausta,
    leimaukset: S.leimaukset, leimat: S.huone.leimat, ovet: Y.ovet(S.asetukset), umpinainen: Object.keys(S.huone.kopiot).length > 0,
  };
}

function paivitaMerkit() {
  S.merkit = { ...S.huone.merkit };
  for (const [m, maar] of Object.entries(S.uudet)) S.merkit[m] = maar;
}

function paivitaKoko() {
  const [w, h] = Y.koko(S.asetukset);
  S.leveys = w * Y.RUUTU; S.korkeus = h * Y.RUUTU;
}

function tilannekuva() {
  return JSON.stringify({ a: S.asetukset, k: S.kartta, t: S.tausta, l: S.leimaukset, u: S.uudet });
}

function palauta(kuva) {
  const d = JSON.parse(kuva);
  const vanhaLaatasto = laatastoNumero();
  S.asetukset = d.a; S.kartta = d.k; S.tausta = d.t; S.leimaukset = d.l; S.uudet = d.u;
  paivitaMerkit(); paivitaKoko();
  if (laatastoNumero() !== vanhaLaatasto) lataaLaatasto(); else paivitaKaikki(true);
}

function muistaHistoria() {
  S.historia.push(tilannekuva());
  if (S.historia.length > 300) S.historia.shift();
  S.tulevat = [];
  merkitseMuutos();
}

function merkitseMuutos() {
  S.muutettu = true;
  $("muuttunut").hidden = false;
}

function kumoa() {
  if (!S.historia.length) return;
  S.tulevat.push(tilannekuva());
  palauta(S.historia.pop());
  merkitseMuutos();
  tila("Kumottu");
}

function teeUudelleen() {
  if (!S.tulevat.length) return;
  S.historia.push(tilannekuva());
  palauta(S.tulevat.pop());
  merkitseMuutos();
  tila("Tehty uudelleen");
}

function laatastoNumero() {
  const r = Y.hae1(S.asetukset, "laatasto");
  return r ? parseInt(r[1], 16) : 0;
}

function onLaatastoMerkisto(lahde) {
  return /(^|\/)_laatasto_[^/]+\.txt$/.test(lahde || "");
}

function etsiPrioriteetti(lahde) {
  if (lahde === "oma") return 0;
  if (lahde === "uusi") return 3;
  return onLaatastoMerkisto(lahde) ? 2 : 1;
}

function skannaaEiTyhjatLaatat(kuva) {
  if (!kuva) return null;
  if (eiTyhjatValimuisti.has(kuva)) return eiTyhjatValimuisti.get(kuva);
  try {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const k = c.getContext("2d");
    k.drawImage(kuva, 0, 0);
    const data = k.getImageData(0, 0, 512, 512).data;
    const eiTyhjat = new Set();
    for (let n = 0; n < 0x400; n++) {
      const tx = (n % 32) * 16, ty = Math.floor(n / 32) * 16;
      let loytyi = false;
      for (let y = 0; y < 16 && !loytyi; y++) {
        let i = ((ty + y) * 512 + tx) * 4 + 3;
        for (let x = 0; x < 16; x++, i += 4) {
          if (data[i] > 0) { loytyi = true; break; }
        }
      }
      if (loytyi) eiTyhjat.add(n);
    }
    eiTyhjatValimuisti.set(kuva, eiTyhjat);
    return eiTyhjat;
  } catch {
    return null;
  }
}

// --- merkit ----------------------------------------------------------------------------------------------------------
function etsiTaiLuoMerkki(ruudut, vainLaatta) {
  const ehdokkaat = Object.entries(S.merkit).filter(([, m]) => Y.samatRuudut(m.ruudut, ruudut, vainLaatta));
  // Huoneen omat -> kuratoitu merkistö -> täysi laatastomerkistö -> uusi; taustalle ilma ennen kiinteää
  ehdokkaat.sort(([, a], [, b]) => {
    const p = etsiPrioriteetti(a.lahde) - etsiPrioriteetti(b.lahde);
    if (p) return p;
    if (vainLaatta) return (Y.tyyppi(a.ruudut[0][0]) !== 0) - (Y.tyyppi(b.ruudut[0][0]) !== 0);
    return 0;
  });
  if (ehdokkaat.length) return ehdokkaat[0][0];
  const kaytossa = new Set([...Object.keys(S.merkit), "#", " "]);
  const merkki = Y.vapaaMerkki(kaytossa);
  const omat = vainLaatta ? ruudut.map(([s]) => [s & 0xFFF, 0]) : ruudut;
  S.uudet[merkki] = { ruudut: omat, teksti: Y.muotoileMerkki(omat), lahde: "uusi" };
  paivitaMerkit();
  paivitaMerkkilista();
  tila(`Uusi merkki '${merkki}' = ${S.uudet[merkki].teksti}`, "ok");
  return merkki;
}

function sivellinMerkki(kerros) {
  const tausta = kerros === "tausta";
  const s = V.sivellin;
  if (s.laji === "merkki") {
    const m = S.merkit[s.merkki];
    if (!m) return s.merkki;
    if (!V.peiliH && !V.peiliV) return s.merkki;
    return etsiTaiLuoMerkki(m.ruudut.map((r) => Y.peilaaRuutu(r, V.peiliH, V.peiliV)), tausta);
  }
  if (s.laji === "palikka") {
    const palikka = Y.ERIKOISPALIKKA[s.id] || Y.ERIKOISPALIKAT[0];
    let ruutu = Y.erikoispalikkaRuutu(palikka, tausta ? null : V.ulkonakoSana);
    ruutu = Y.peilaaRuutu(ruutu, V.peiliH, V.peiliV);
    return etsiTaiLuoMerkki([tausta ? [ruutu[0] & 0xFFF, 0] : ruutu], tausta);
  }
  const sana = Y.teeSana(s.laatta, V.peiliH, V.peiliV, tausta ? 0 : Y.TYYPIT[V.tyyppi]);
  return etsiTaiLuoMerkki([[sana, tausta ? 0 : V.bts]], tausta);
}

function piilotaKohta(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= S.leveys || ty >= S.korkeus) return false;
  const palikka = Y.ERIKOISPALIKKA[V.valittuPalikka] || Y.ERIKOISPALIKAT[0];
  const ruutu = S.ratkaistu.etu[ty * S.leveys + tx];
  const uusi = Y.piilotaRuutuun(ruutu, palikka);
  if (!uusi) return false;
  const m = etsiTaiLuoMerkki([uusi], false);
  return Y.asetaMerkki(S.kartta, tx, ty, m);
}

function kumiMerkki(kerros) {
  if (kerros === "tausta") return S.merkit[","] ? "," : etsiTaiLuoMerkki([[0x80, 0]], true);
  const piste = S.merkit["."];
  if (piste && Y.tyyppi(piste.ruudut[0][0]) === 0) return ".";
  return etsiTaiLuoMerkki([[0xFF, 0]], false);
}

function kaytetytMerkit() {
  const maarat = {};
  for (const rivi of [...S.kartta, ...(S.tausta || [])]) for (const m of rivi) maarat[m] = (maarat[m] || 0) + 1;
  return maarat;
}

// --- piirto ----------------------------------------------------------------------------------------------------------
let piirtoPyydetty = false;
function pyydaPiirto() {
  if (piirtoPyydetty) return;
  piirtoPyydetty = true;
  requestAnimationFrame(() => { piirtoPyydetty = false; piirra(); });
}

// Ratkaisee huoneen ja piirtää muuttuneet laatat kerroskuvaan. kaikki = piirrä koko kuva uudestaan.
function paivitaKaikki(kaikki = false) {
  const vanha = S.ratkaistu;
  S.ratkaistu = Y.ratkaise(ratkaisuTila());
  const { etu, tau } = S.ratkaistu;
  if (kerrosKuva.width !== S.leveys * L || kerrosKuva.height !== S.korkeus * L) {
    kerrosKuva.width = S.leveys * L; kerrosKuva.height = S.korkeus * L; kaikki = true;
  }
  if (!vanha || !vanha.tau !== !tau || vanha.etu.length !== etu.length) kaikki = true;
  const k = kerrosKuva.getContext("2d");
  k.imageSmoothingEnabled = false;
  const sama = (a, b) => a === b || (a && b && a[0] === b[0] && a[1] === b[1]);
  for (let i = 0; i < etu.length; i++) {
    if (!kaikki && sama(vanha.etu[i], etu[i]) && (!tau || sama(vanha.tau[i], tau[i]))) continue;
    const px = (i % S.leveys) * L, py = Math.floor(i / S.leveys) * L;
    k.fillStyle = "#000"; k.fillRect(px, py, L, L);
    if (tau && V.nayta.tausta) piirraLaatta(k, tau[i] && tau[i][0], px, py);
    if (V.nayta.etuala) piirraLaatta(k, etu[i] && etu[i][0], px, py);
  }
  paivitaVaroitukset();
  pyydaPiirto();
}

function nakyvaAlue() {
  const s = L * V.zoom;
  return {
    x0: Math.max(0, Math.floor(-V.x / s)), y0: Math.max(0, Math.floor(-V.y / s)),
    x1: Math.min(S.leveys - 1, Math.ceil((kangas.width - V.x) / s)), y1: Math.min(S.korkeus - 1, Math.ceil((kangas.height - V.y) / s)),
  };
}

function piirra() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.floor(kangas.clientWidth * dpr), h = Math.floor(kangas.clientHeight * dpr);
  if (kangas.width !== w || kangas.height !== h) { kangas.width = w; kangas.height = h; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#0b0c0f"; ctx.fillRect(0, 0, w, h);
  if (!S.huone) return;
  const s = L * V.zoom;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(kerrosKuva, V.x, V.y, S.leveys * s, S.korkeus * s);
  const alue = nakyvaAlue();
  const ruutu = (x, y) => [V.x + x * s, V.y + y * s];

  if (V.nayta.fysiikka) piirraFysiikka(alue, s);
  else if (V.nayta.piilotetut) piirraPiilotetut(alue, s);
  if (V.nayta.ruudukko && V.zoom >= 1) {
    ctx.strokeStyle = "rgba(255,255,255,0.07)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = alue.x0; x <= alue.x1 + 1; x++) { const [px] = ruutu(x, 0); ctx.moveTo(px + .5, V.y); ctx.lineTo(px + .5, V.y + S.korkeus * s); }
    for (let y = alue.y0; y <= alue.y1 + 1; y++) { const [, py] = ruutu(0, y); ctx.moveTo(V.x, py + .5); ctx.lineTo(V.x + S.leveys * s, py + .5); }
    ctx.stroke();
  }
  // Ruutujen (256x256) rajat aina
  ctx.strokeStyle = "rgba(232,163,61,0.55)"; ctx.lineWidth = 1; ctx.setLineDash([6, 4]); ctx.beginPath();
  for (let x = 0; x <= S.leveys; x += Y.RUUTU) { const [px] = ruutu(x, 0); ctx.moveTo(px + .5, V.y); ctx.lineTo(px + .5, V.y + S.korkeus * s); }
  for (let y = 0; y <= S.korkeus; y += Y.RUUTU) { const [, py] = ruutu(0, y); ctx.moveTo(V.x, py + .5); ctx.lineTo(V.x + S.leveys * s, py + .5); }
  ctx.stroke(); ctx.setLineDash([]);

  if (V.nayta.leimat || V.kerros === "leimat") piirraLeimaukset(s);
  if (V.nayta.kohteet || V.kerros === "kohteet") piirraKohteet(s);
  const hiiri = V.hiiri;
  if (hiiri && hiiri.sisalla) {
    if (V.nayta.kamera) piirraKamera(hiiri, s);
    if (V.nayta.mitat) piirraMitat(hiiri, s);
    piirraSivellinKohta(hiiri, s);
  }
}

function piirraRinnePolygoni(c, bts, px, py, s) {
  const pisteet = Y.rinnePolygoni(bts);
  c.beginPath();
  pisteet.forEach(([x, y], i) => { if (i === 0) c.moveTo(px + x * s, py + y * s); else c.lineTo(px + x * s, py + y * s); });
  c.closePath();
  c.fill();
}

function piirraFysiikka(alue, s) {
  const { etu } = S.ratkaistu;
  const isoFontti = Math.max(8, Math.floor(s * 0.36));
  const pieniFontti = Math.max(7, Math.floor(s * 0.28));
  for (let y = alue.y0; y <= alue.y1; y++) for (let x = alue.x0; x <= alue.x1; x++) {
    const r = etu[y * S.leveys + x];
    if (!r) continue;
    const t = Y.tyyppi(r[0]);
    if (t === 0) continue;
    const ep = Y.tunnistaErikoispalikka(r[0], r[1]);
    const px = V.x + x * s, py = V.y + y * s;
    ctx.globalAlpha = 0.58;
    ctx.fillStyle = ep ? ep.vari : Y.TYYPPIVARIT[t][0];
    if (t === Y.TYYPIT.rinne) piirraRinnePolygoni(ctx, r[1], px, py, s);
    else ctx.fillRect(px, py, s, s);
    ctx.globalAlpha = 1;
    if (ep && ep.piilotettu) {
      ctx.save();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(1, Math.min(2, s / 16));
      ctx.setLineDash([3, 2]);
      ctx.strokeRect(px + 1, py + 1, s - 2, s - 2);
      ctx.restore();
    }
    if (ep && s >= 14) {
      ctx.font = `bold ${isoFontti}px monospace`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const cx = px + s / 2, cy = py + s / 2;
      ctx.fillStyle = "#000"; ctx.fillText(ep.lyhyt, cx + 1, cy + 1);
      ctx.fillStyle = "#fff"; ctx.fillText(ep.lyhyt, cx, cy);
      ctx.textAlign = "left"; ctx.textBaseline = "top";
    }
    if (s >= 28 && (t === Y.TYYPIT.rinne || (!ep && r[1]))) {
      ctx.font = `${pieniFontti}px monospace`;
      ctx.textBaseline = "top";
      ctx.fillStyle = "#000"; ctx.fillText(hex(r[1] & 0xFF), px + 2, py + 2);
      ctx.fillStyle = "#fff"; ctx.fillText(hex(r[1] & 0xFF), px + 1, py + 1);
    }
  }
}

function piirraPiilotetut(alue, s) {
  const { etu } = S.ratkaistu;
  const fontti = Math.max(9, Math.min(14, Math.floor(s * 0.44)));
  ctx.font = `bold ${fontti}px sans-serif`;
  ctx.textBaseline = "top";
  for (let y = alue.y0; y <= alue.y1; y++) for (let x = alue.x0; x <= alue.x1; x++) {
    const r = etu[y * S.leveys + x];
    if (!r) continue;
    const ep = Y.tunnistaErikoispalikka(r[0], r[1]);
    if (!ep || !ep.piilotettu) continue;
    const px = V.x + x * s, py = V.y + y * s;
    ctx.fillStyle = ep.vari + "55";
    ctx.fillRect(px, py, s, s);
    ctx.strokeStyle = ep.vari; ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, s - 2, s - 2);
    if (s >= 14) {
      ctx.fillStyle = "#000a"; ctx.fillText(ep.lyhyt, px + 4, py + 4);
      ctx.fillStyle = "#fff"; ctx.fillText(ep.lyhyt, px + 3, py + 3);
    }
  }
}

function piirraKamera(hiiri, s) {
  // SNESin kuva 256x224: 16x14 laattaa. HUD peittää kaksi ylintä riviä. Kamera ei mene huoneen ulkopuolelle.
  const kx = Math.max(0, Math.min(S.leveys - KAMERA_LEVEYS, hiiri.tx - KAMERA_LEVEYS / 2));
  const ky = Math.max(0, Math.min(S.korkeus - Y.RUUTU, hiiri.ty - KAMERA_KORKEUS / 2));
  const px = V.x + kx * s, py = V.y + ky * s;
  ctx.fillStyle = "rgba(20,30,60,0.45)";
  ctx.fillRect(px, py, KAMERA_LEVEYS * s, HUD_RIVIT * s);
  ctx.strokeStyle = "rgba(120,200,255,0.9)"; ctx.lineWidth = 2;
  ctx.strokeRect(px, py, KAMERA_LEVEYS * s, KAMERA_KORKEUS * s);
  ctx.fillStyle = "rgba(120,200,255,0.9)"; ctx.font = "11px sans-serif"; ctx.textBaseline = "top";
  ctx.fillText("HUD", px + 4, py + 3);
  ctx.fillText(`kamera 256×224 (rivit ${ky + HUD_RIVIT}–${ky + KAMERA_KORKEUS - 1} näkyvät)`, px + 4, py + KAMERA_KORKEUS * s + 3);
}

function piirraMitat(hiiri, s) {
  // Kursorin laatta on lattia: sen yläpuolella näytetään 1, 2 ja 3 laatan korkeudet ja hypyn 4 laattaa.
  const x = hiiri.tx, y = hiiri.ty;
  const px = V.x + x * s, lattia = V.y + y * s;
  ctx.lineWidth = 2; ctx.font = "11px sans-serif"; ctx.textBaseline = "middle";
  const merkinnat = [[1, "1: pallo", "#ffd36b"], [2, "2: kyykky", "#ffa94d"], [3, "3: seisoo", "#7ee0a0"]];
  ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.moveTo(px - 6, lattia); ctx.lineTo(px + s + 6, lattia); ctx.stroke();
  for (const [k, teksti, vari] of merkinnat) {
    const py = lattia - k * s;
    ctx.strokeStyle = vari; ctx.beginPath(); ctx.moveTo(px + s, py); ctx.lineTo(px + s + 10, py); ctx.stroke();
    ctx.fillStyle = vari; ctx.fillText(teksti, px + s + 13, py);
  }
  ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.moveTo(px + s + 5, lattia); ctx.lineTo(px + s + 5, lattia - 3 * s); ctx.stroke();
  const hyppy = lattia - 4 * s;
  ctx.strokeStyle = "#ff5aa0"; ctx.setLineDash([5, 3]); ctx.beginPath();
  ctx.moveTo(px - 4 * s, hyppy); ctx.lineTo(px + 5 * s, hyppy); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = "#ff5aa0"; ctx.fillText("hyppy 4 (ei Hi-Jumpia)", px - 4 * s, hyppy - 8);
}

function piirraSivellinKohta(hiiri, s) {
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 1;
  if (V.veto && V.veto.laji === "suorakulmio") {
    const xa = Math.min(V.veto.x0, hiiri.tx), ya = Math.min(V.veto.y0, hiiri.ty);
    const w = Math.abs(V.veto.x0 - hiiri.tx) + 1, h = Math.abs(V.veto.y0 - hiiri.ty) + 1;
    ctx.fillStyle = "rgba(61,123,232,0.3)"; ctx.fillRect(V.x + xa * s, V.y + ya * s, w * s, h * s);
    ctx.strokeRect(V.x + xa * s + .5, V.y + ya * s + .5, w * s, h * s);
    return;
  }
  if (V.kerros === "leimat" && V.leimaNimi && !V.veto) {
    const leima = S.huone.leimat[V.leimaNimi];
    if (leima) {
      ctx.globalAlpha = 0.6;
      leima.rivit.forEach((lr, dy) => {
        const rivi = V.leimaH ? lr.slice().reverse().map((r) => r && Y.peilaaRuutu(r, true, false)) : lr;
        rivi.forEach((r, dx) => { if (r) piirraLaatta(ctx, r[0], V.x + (hiiri.tx + dx) * s, V.y + (hiiri.ty + dy) * s, s); });
      });
      ctx.globalAlpha = 1;
    }
  }
  ctx.strokeRect(V.x + hiiri.tx * s + .5, V.y + hiiri.ty * s + .5, s, s);
}

// --- leimaukset ------------------------------------------------------------------------------------------------------
function leimauksenAlue(l) {
  const leima = S.huone.leimat[l.nimi];
  const [w, h] = leima ? Y.leimanKoko(leima) : [1, 1];
  return { x: l.x, y: l.y, w, h };
}

function piirraLeimaukset(s) {
  S.leimaukset.forEach((l, i) => {
    const a = leimauksenAlue(l);
    const valittu = i === V.valittuLeimaus;
    ctx.strokeStyle = valittu ? "#ffe23a" : l.kerros === "tausta" ? "rgba(120,180,255,0.8)" : "rgba(255,140,60,0.8)";
    ctx.lineWidth = valittu ? 2 : 1;
    ctx.strokeRect(V.x + a.x * s + .5, V.y + a.y * s + .5, a.w * s, a.h * s);
    if (s >= 16) {
      ctx.fillStyle = ctx.strokeStyle; ctx.font = "10px sans-serif"; ctx.textBaseline = "bottom";
      ctx.fillText(`${l.nimi}${l.h ? " h" : ""}${l.kerros === "tausta" ? " (tausta)" : ""}`, V.x + a.x * s + 2, V.y + a.y * s - 1);
    }
  });
}

function leimausKohdassa(tx, ty) {
  for (let i = S.leimaukset.length - 1; i >= 0; i--) {
    const a = leimauksenAlue(S.leimaukset[i]);
    if (tx >= a.x && ty >= a.y && tx < a.x + a.w && ty < a.y + a.h) return i;
  }
  return -1;
}

// --- kohteet: ovet, jalustat, vihjeet, varjo, viesti, kokeilun aloituspaikka ------------------------------------------------
function kohteet() {
  const a = S.asetukset, tulos = [];
  const ovet = Y.hae(a, "ovi");
  ovet.forEach((o, i) => {
    if (o.length !== 4) return;
    const rivi = parseInt(o[2], 10);
    tulos.push({ laji: "ovi", i, x: o[1] === "vasen" ? 0 : S.leveys - 2, y: rivi, w: 2, h: 4, nimi: `Ovi ${o[3]} (${o[1]})`, vari: "#5aa0ff" });
  });
  const j = Y.hae1(a, "jalustat");
  if (j) {
    const rivi = parseInt(j[1], 10);
    ["energia", "ammukset", "kyky"].forEach((nimi, k) => {
      const x = parseInt(j[k + 2], 10);
      const lattia = S.ratkaistu.etu[(rivi + 5) * S.leveys + x];
      const ok = lattia && Y.tyyppi(lattia[0]) === Y.TYYPIT.kiintea;
      tulos.push({ laji: "jalusta", k, x, y: rivi, w: 1, h: 5, nimi: `Jalusta: ${nimi}`, vari: "#e8a33d", virhe: ok ? null : "jalustan alla ei ole lattiaa viisi riviä alempana" });
    });
  }
  for (const v of Y.hae(a, "vihje")) {
    const [p, x, y] = v.slice(1).map((n) => parseInt(n, 10));
    const ok = x >= 0 && y >= 0 && x < S.leveys && y < S.korkeus && Y.onIlmaa(S.ratkaistu.etu, S.leveys, x, y);
    tulos.push({ laji: "vihje", paikka: p, x, y, w: 1, h: 1, nimi: `Vihje ${p} (${["", "helppo", "perustekniikka", "vaikea"][p] || "?"})`, vari: "#c46cff", virhe: ok ? null : "vihje on seinän sisällä" });
  }
  const varjo = Y.hae1(a, "varjo");
  if (varjo) {
    const [x, rivi] = varjo.slice(1).map((n) => parseInt(n, 10));
    if (x || rivi) {
      const ok = Y.varjoKelpaa(S.ratkaistu.etu, S.leveys, S.korkeus, x, rivi);
      tulos.push({ laji: "varjo", x, y: rivi - 3, w: 1, h: 3, nimi: "Varjo", vari: "#30303a", virhe: ok ? null : "varjon alla pitää olla lattia ja yllä kolme laattaa tilaa" });
    }
  }
  const viesti = Y.hae1(a, "viesti");
  if (viesti) tulos.push({ laji: "viesti", x: parseInt(viesti[1], 10), y: 0, w: 1, h: S.korkeus, nimi: "Viesti (uudet kyvyt kerrotaan tämän jälkeen)", vari: "#36e05a", viiva: true });
  if (V.aloitus) tulos.push({ laji: "aloitus", x: V.aloitus.x, y: V.aloitus.y - 3, w: 1, h: 3, nimi: "Kokeilun aloituspaikka", vari: "#ffffff" });
  return tulos;
}

function piirraKohteet(s) {
  const aktiivinen = V.kerros === "kohteet";
  for (const k of kohteet()) {
    const px = V.x + k.x * s, py = V.y + k.y * s;
    ctx.globalAlpha = aktiivinen ? 1 : 0.7;
    if (k.viiva) {
      ctx.strokeStyle = k.vari; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(px + .5, py); ctx.lineTo(px + .5, py + k.h * s); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = k.vari; ctx.font = "11px sans-serif"; ctx.textBaseline = "top";
      ctx.fillText("▶ viesti", px + 3, V.y + 2 * s + 2);
      ctx.globalAlpha = 1;
      continue;
    }
    ctx.fillStyle = k.vari + "55";
    ctx.fillRect(px, py, k.w * s, k.h * s);
    ctx.strokeStyle = k.virhe ? "#ff3030" : k.vari; ctx.lineWidth = k.virhe ? 3 : 2;
    ctx.strokeRect(px + 1, py + 1, k.w * s - 2, k.h * s - 2);
    ctx.fillStyle = "#fff"; ctx.font = `bold ${Math.max(9, Math.min(14, s * 0.5))}px sans-serif`; ctx.textBaseline = "top";
    const lyhyt = { ovi: "OVI", jalusta: ["E", "A", "K"][k.k], vihje: "V" + k.paikka, varjo: "VARJO", aloitus: "S" }[k.laji];
    ctx.fillText(lyhyt, px + 3, py + 3);
    if (k.laji === "jalusta") {
      // esine, kansi ja kolme pylvään laattaa
      ctx.strokeStyle = "#fff8"; ctx.lineWidth = 1;
      for (let r = 1; r < 5; r++) { ctx.beginPath(); ctx.moveTo(px, py + r * s); ctx.lineTo(px + s, py + r * s); ctx.stroke(); }
    }
    if (k.laji === "varjo" || k.laji === "aloitus") {
      ctx.fillStyle = k.laji === "varjo" ? "#000c" : "#fffc";
      ctx.beginPath(); ctx.ellipse(px + s / 2, py + s * 0.6, s * 0.3, s * 0.35, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(px + s * 0.25, py + s, s * 0.5, s * 1.9);
    }
    ctx.globalAlpha = 1;
  }
}

function kohdeKohdassa(tx, ty) {
  const lista = kohteet();
  for (let i = lista.length - 1; i >= 0; i--) {
    const k = lista[i];
    if (tx >= k.x && ty >= k.y && tx < k.x + k.w && ty < k.y + k.h) return k;
  }
  return null;
}

function siirraKohde(k, tx, ty) {
  const a = S.asetukset;
  const rajaa = (n, min, max) => Math.max(min, Math.min(max, n));
  if (k.laji === "ovi") {
    let n = -1;
    S.asetukset = a.map((s) => {
      if (s[0] !== "ovi") return s;
      n++;
      if (n !== k.i) return s;
      const puoli = tx < S.leveys / 2 ? "vasen" : "oikea";
      return ["ovi", puoli, String(rajaa(ty, 0, S.korkeus - 4)), s[3]];
    });
  } else if (k.laji === "jalusta") {
    const j = Y.hae1(a, "jalustat").slice(1);
    j[0] = String(rajaa(ty, 0, S.korkeus - 6));
    j[k.k + 1] = String(rajaa(tx, 0, S.leveys - 1));
    S.asetukset = Y.aseta(a, "jalustat", j);
  } else if (k.laji === "vihje") {
    S.asetukset = Y.aseta(a, "vihje", [k.paikka, rajaa(tx, 0, S.leveys - 1), rajaa(ty, 0, S.korkeus - 1)], (s) => parseInt(s[1], 10) === k.paikka);
  } else if (k.laji === "varjo") {
    S.asetukset = Y.aseta(a, "varjo", [rajaa(tx, 1, S.leveys - 2), rajaa(ty + 3, 3, S.korkeus - 1)]);
  } else if (k.laji === "viesti") {
    S.asetukset = Y.aseta(a, "viesti", [rajaa(tx, 0, S.leveys - 1)]);
  } else if (k.laji === "aloitus") {
    V.aloitus = { x: rajaa(tx, 0, S.leveys - 1), y: rajaa(ty + 3, 3, S.korkeus - 1) };
  }
}

// --- hiiri -----------------------------------------------------------------------------------------------------------
function laattaKohdassa(e) {
  const r = kangas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const mx = (e.clientX - r.left) * dpr, my = (e.clientY - r.top) * dpr;
  const s = L * V.zoom;
  const tx = Math.floor((mx - V.x) / s), ty = Math.floor((my - V.y) / s);
  return { mx, my, tx, ty, sisalla: tx >= 0 && ty >= 0 && tx < S.leveys && ty < S.korkeus };
}

function aktiivisetRivit(luo = false) {
  if (V.kerros === "tausta") {
    if (!S.tausta && luo) {
      const tyhja = kumiMerkki("tausta");
      S.tausta = S.kartta.map((r) => tyhja.repeat([...r].length));
    }
    return S.tausta;
  }
  return S.kartta;
}

function viiva(x0, y0, x1, y1, f) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    f(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

function pipetti(p) {
  if (!p.sisalla) return;
  if (V.kerros === "leimat") {
    const i = leimausKohdassa(p.tx, p.ty);
    if (i >= 0) { valitseLeima(S.leimaukset[i].nimi); }
    return;
  }
  const rivit = V.kerros === "tausta" ? S.tausta : S.kartta;
  if (!rivit) return;
  const m = Y.merkkiKohdassa(rivit, p.tx, p.ty);
  if (m !== undefined) {
    V.sivellin = { laji: "merkki", merkki: m };
    V.peiliH = V.peiliV = false;
    paivitaTyokalut();
    if (V.tyokalu === "pipetti" || V.tyokalu === "kumi") valitseTyokalu("kyna");
    tila(`Pipetti: merkki '${m}'`);
  }
}

kangas.addEventListener("contextmenu", (e) => e.preventDefault());
kangas.addEventListener("mousedown", (e) => {
  if (!S.huone) return;
  const p = laattaKohdassa(e);
  if (e.button === 1 || (e.button === 0 && V.valilyonti)) {
    V.veto = { laji: "panorointi", mx: p.mx, my: p.my, x: V.x, y: V.y };
    e.preventDefault();
    return;
  }
  if (e.button === 2) { pipetti(p); return; }
  if (e.button !== 0) return;
  if (V.poimitaanUlkonakoa) {
    if (p.sisalla) {
      const r = S.ratkaistu.etu[p.ty * S.leveys + p.tx];
      if (r && Y.laattaNumero(r[0]) !== 0xFF) asetaUlkonako(r[0] & 0xFFF);
      else tila("Valitse näkyvä seinä- tai lattialaatta (ei tyhjää ilmaa)", "virhe");
    }
    return;
  }
  if (V.asetetaanAloitusta) {
    if (p.sisalla) {
      V.aloitus = { x: p.tx, y: p.ty };
      $("kAloitus").value = "oma";
      tila(`Kokeilun aloituspaikka: sarake ${p.tx}, lattian rivi ${p.ty}`, "ok");
    }
    V.asetetaanAloitusta = false;
    $("asetaAloitus").classList.remove("paalla");
    pyydaPiirto();
    return;
  }
  if (V.kerros === "kohteet") {
    const k = kohdeKohdassa(p.tx, p.ty);
    if (k) V.veto = { laji: "kohde", kohde: k, dx: p.tx - k.x, dy: p.ty - k.y, historia: false };
    return;
  }
  if (V.kerros === "leimat") {
    const i = leimausKohdassa(p.tx, p.ty);
    if (i >= 0) {
      V.valittuLeimaus = i;
      const l = S.leimaukset[i];
      V.veto = { laji: "leimaus", i, dx: p.tx - l.x, dy: p.ty - l.y, historia: false };
      paivitaLeimauslista();
    } else if (V.leimaNimi && p.sisalla) {
      muistaHistoria();
      S.leimaukset.push({ kerros: V.leimaKerros, x: p.tx, y: p.ty, nimi: V.leimaNimi, h: V.leimaH });
      V.valittuLeimaus = S.leimaukset.length - 1;
      paivitaKaikki(); paivitaLeimauslista();
    } else {
      V.valittuLeimaus = -1; paivitaLeimauslista(); pyydaPiirto();
    }
    return;
  }
  if (!p.sisalla) return;
  if (V.tyokalu === "pipetti") { pipetti(p); return; }
  if (V.tyokalu === "piilota") {
    if (V.kerros !== "kartta") valitseKerros("kartta");
    muistaHistoria();
    const tehdyt = new Set([`${p.tx},${p.ty}`]);
    const muuttui = piilotaKohta(p.tx, p.ty);
    V.veto = { laji: "piilota", x: p.tx, y: p.ty, tehdyt, muutoksia: muuttui ? 1 : 0 };
    if (muuttui) paivitaKaikki();
    return;
  }
  muistaHistoria();
  const rivit = aktiivisetRivit(true);
  if (V.tyokalu === "tayta") {
    const m = sivellinMerkki(V.kerros);
    const n = Y.tayta(rivit, p.tx, p.ty, m);
    if (!n) S.historia.pop();
    paivitaKaikki();
    return;
  }
  if (V.tyokalu === "suorakulmio") { V.veto = { laji: "suorakulmio", x0: p.tx, y0: p.ty }; return; }
  const m = V.tyokalu === "kumi" ? kumiMerkki(V.kerros) : sivellinMerkki(V.kerros);
  Y.asetaMerkki(rivit, p.tx, p.ty, m);
  V.veto = { laji: "kyna", merkki: m, x: p.tx, y: p.ty };
  paivitaKaikki();
});

window.addEventListener("mousemove", (e) => {
  if (!S.huone) return;
  const p = laattaKohdassa(e);
  const kankaalla = e.target === kangas;
  V.hiiri = kankaalla || V.veto ? p : null;
  const d = V.veto;
  if (d) {
    if (d.laji === "panorointi") { V.x = d.x + p.mx - d.mx; V.y = d.y + p.my - d.my; }
    else if (d.laji === "kyna" && (p.tx !== d.x || p.ty !== d.y)) {
      const rivit = aktiivisetRivit();
      viiva(d.x, d.y, p.tx, p.ty, (x, y) => { if (x >= 0 && y >= 0 && x < S.leveys && y < S.korkeus) Y.asetaMerkki(rivit, x, y, d.merkki); });
      d.x = p.tx; d.y = p.ty;
      paivitaKaikki();
    } else if (d.laji === "piilota" && (p.tx !== d.x || p.ty !== d.y)) {
      let n = 0;
      viiva(d.x, d.y, p.tx, p.ty, (x, y) => {
        const avain = `${x},${y}`;
        if (!d.tehdyt.has(avain)) { d.tehdyt.add(avain); if (piilotaKohta(x, y)) n++; }
      });
      d.x = p.tx; d.y = p.ty;
      if (n) { d.muutoksia += n; paivitaKaikki(); }
    } else if (d.laji === "leimaus") {
      const l = S.leimaukset[d.i];
      const nx = p.tx - d.dx, ny = p.ty - d.dy;
      if (nx !== l.x || ny !== l.y) {
        if (!d.historia) { muistaHistoria(); d.historia = true; }
        l.x = nx; l.y = ny;
        paivitaKaikki(); paivitaLeimauslista();
      }
    } else if (d.laji === "kohde") {
      const k = d.kohde;
      const nx = p.tx - d.dx, ny = p.ty - d.dy;
      if (nx !== k.x || ny !== k.y || (k.laji === "ovi" && (p.tx < S.leveys / 2) !== (k.x === 0))) {
        if (!d.historia && k.laji !== "aloitus") { muistaHistoria(); d.historia = true; }
        siirraKohde(k, k.laji === "ovi" ? p.tx : nx, ny);
        d.kohde = kohteet().find((u) => u.laji === k.laji && u.i === k.i && u.k === k.k && u.paikka === k.paikka) || k;
        paivitaKaikki(); paivitaAsetuslomake();
      }
    }
  }
  paivitaKursori(p);
  pyydaPiirto();
});

window.addEventListener("mouseup", () => {
  const d = V.veto;
  V.veto = null;
  if (d && d.laji === "piilota" && d.muutoksia === 0) {
    S.historia.pop();
    tila("Piilota-työkalu toimii seinä- ja lattialaattojen päällä (ei tyhjän ilman tai oven päällä)");
  }
  if (d && d.laji === "suorakulmio" && V.hiiri) {
    const rivit = aktiivisetRivit(true);
    const m = sivellinMerkki(V.kerros);
    Y.suorakulmio(rivit, d.x0, d.y0, V.hiiri.tx, V.hiiri.ty, m);
    paivitaKaikki();
  }
  pyydaPiirto();
});

kangas.addEventListener("mouseleave", () => { if (!V.veto) { V.hiiri = null; pyydaPiirto(); } });
kangas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const p = laattaKohdassa(e);
  zoomaa(e.deltaY < 0 ? 1.25 : 0.8, p.mx, p.my);
}, { passive: false });

function zoomaa(kerroin, mx, my) {
  const uusi = Math.max(0.25, Math.min(10, V.zoom * kerroin));
  if (mx === undefined) { mx = kangas.width / 2; my = kangas.height / 2; }
  V.x = mx - (mx - V.x) * uusi / V.zoom;
  V.y = my - (my - V.y) * uusi / V.zoom;
  V.zoom = uusi;
  pyydaPiirto();
}

function sovitaNakyma() {
  const dpr = window.devicePixelRatio || 1;
  const w = kangas.clientWidth * dpr, h = kangas.clientHeight * dpr;
  V.zoom = Math.max(0.25, Math.min(4, Math.min((w - 40) / (S.leveys * L), (h - 40) / (S.korkeus * L))));
  V.x = (w - S.leveys * L * V.zoom) / 2;
  V.y = (h - S.korkeus * L * V.zoom) / 2;
  pyydaPiirto();
}

function paivitaKursori(p) {
  if (!p || !p.sisalla) { $("kursori").textContent = ""; return; }
  const i = p.ty * S.leveys + p.tx;
  const etu = S.ratkaistu.etu[i], tau = S.ratkaistu.tau ? S.ratkaistu.tau[i] : null;
  const km = Y.merkkiKohdassa(S.kartta, p.tx, p.ty), tm = S.tausta ? Y.merkkiKohdassa(S.tausta, p.tx, p.ty) : null;
  let teksti = `x ${p.tx}, y ${p.ty}  (ruutu ${Math.floor(p.tx / 16)},${Math.floor(p.ty / 16)})  ·  etuala '${km}'`;
  if (etu) {
    const ep = Y.tunnistaErikoispalikka(etu[0], etu[1]);
    teksti += ` = ${Y.muotoileLaatta(etu[0])} ${tyyppiNimi(etu[0])}${etu[1] ? " BTS " + hex(etu[1] & 0xFF) : ""}`;
    if (ep) teksti += ` [${ep.lyhyt}: ${ep.nimi}${ep.piilotettu ? ", piilotettu" : ""}]`;
  } else teksti += " = ? (merkki puuttuu)";
  if (tm !== null) teksti += `  ·  tausta '${tm}'${tau ? " = " + Y.muotoileLaatta(tau[0]) : ""}`;
  const k = V.kerros === "kohteet" ? kohdeKohdassa(p.tx, p.ty) : null;
  if (k) teksti += `  ·  ${k.nimi}${k.virhe ? " ⚠ " + k.virhe : ""}`;
  $("kursori").textContent = teksti;
}

function paivitaVaroitukset() {
  const virheet = [...S.ratkaistu.virheet];
  if (S.ratkaistu.etu.some((r) => r === null)) virheet.push("kartalla on määrittelemättömiä merkkejä");
  for (const k of kohteet()) if (k.virhe) virheet.push(`${k.nimi}: ${k.virhe}`);
  $("varoitukset").textContent = virheet.length ? "⚠ " + [...new Set(virheet)].slice(0, 3).join(" · ") : "";
}

// --- näppäimet -------------------------------------------------------------------------------------------------------
window.addEventListener("keydown", (e) => {
  const kentassa = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName);
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.key.toLowerCase() === "s") { e.preventDefault(); tallenna(); return; }
  if (kentassa) return;
  if (ctrl && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? teeUudelleen() : kumoa(); return; }
  if (ctrl && e.key.toLowerCase() === "y") { e.preventDefault(); teeUudelleen(); return; }
  if (ctrl) return;
  if (e.key === " ") { V.valilyonti = true; kangas.style.cursor = "grab"; e.preventDefault(); return; }
  const k = e.key.toLowerCase();
  const tyokalut = { b: "kyna", g: "tayta", r: "suorakulmio", i: "pipetti", e: "kumi", p: "piilota" };
  if (tyokalut[k]) { valitseTyokalu(tyokalut[k]); return; }
  const kerrokset = { 1: "kartta", 2: "tausta", 3: "leimat", 4: "kohteet" };
  if (kerrokset[k]) { valitseKerros(kerrokset[k]); return; }
  if (k === "h") {
    if (V.kerros === "leimat" && V.valittuLeimaus >= 0) {
      muistaHistoria(); S.leimaukset[V.valittuLeimaus].h = !S.leimaukset[V.valittuLeimaus].h; paivitaKaikki(); paivitaLeimauslista();
    } else if (V.kerros === "leimat") { V.leimaH = !V.leimaH; $("leimaH").checked = V.leimaH; pyydaPiirto(); }
    else { V.peiliH = !V.peiliH; paivitaTyokalut(); }
    return;
  }
  if (k === "v") { V.peiliV = !V.peiliV; paivitaTyokalut(); return; }
  if (k === "f") { fysiikkaAuto = false; V.nayta.fysiikka = !V.nayta.fysiikka; $("nFysiikka").checked = V.nayta.fysiikka; pyydaPiirto(); return; }
  if (k === "0") { sovitaNakyma(); return; }
  if (k === "+" || k === "=") { zoomaa(1.25); return; }
  if (k === "-") { zoomaa(0.8); return; }
  if ((k === "delete" || k === "backspace") && V.kerros === "leimat" && V.valittuLeimaus >= 0) {
    muistaHistoria(); S.leimaukset.splice(V.valittuLeimaus, 1); V.valittuLeimaus = -1; paivitaKaikki(); paivitaLeimauslista();
  }
  if (k === "escape") {
    V.asetetaanAloitusta = false; $("asetaAloitus").classList.remove("paalla");
    V.poimitaanUlkonakoa = false; $("poimiUlkonako").classList.remove("paalla");
    V.leimaNimi = null; paivitaLeimalista(); pyydaPiirto();
  }
});
window.addEventListener("keyup", (e) => { if (e.key === " ") { V.valilyonti = false; kangas.style.cursor = "crosshair"; } });
window.addEventListener("resize", pyydaPiirto);
window.addEventListener("beforeunload", (e) => { if (S.muutettu) { e.preventDefault(); e.returnValue = ""; } });

// --- vasen paneeli ---------------------------------------------------------------------------------------------------
function valitseKerros(k) {
  V.kerros = k;
  if (k !== "leimat") V.valittuLeimaus = -1;
  document.querySelectorAll("#kerrokset button").forEach((b) => b.classList.toggle("paalla", b.dataset.kerros === k));
  $("tyokaluosa").style.opacity = k === "kartta" || k === "tausta" ? 1 : 0.4;
  if (k === "leimat") valitseValilehti("leimat");
  if (k === "kohteet" && S.huone && S.huone.tyyppi === "vali") valitseValilehti("asetukset");
  pyydaPiirto();
}

function valitseTyokalu(t) {
  V.tyokalu = t;
  if (t === "piilota") {
    if (V.kerros !== "kartta") valitseKerros("kartta");
    valitseValilehti("palikat");
  } else if (V.kerros !== "kartta" && V.kerros !== "tausta") valitseKerros("kartta");
  paivitaTyokalut();
}

function palikkaPikkukuva(palikka, ulkonako = null, koko = 32) {
  const c = document.createElement("canvas");
  c.width = c.height = koko;
  const k = c.getContext("2d");
  k.imageSmoothingEnabled = false;
  if (ulkonako !== null && ulkonako !== undefined) {
    piirraLaatta(k, ulkonako, 0, 0, koko);
  } else if (palikka.tyyppi === "rinne") {
    k.fillStyle = "#111620"; k.fillRect(0, 0, koko, koko);
    k.fillStyle = palikka.vari;
    piirraRinnePolygoni(k, palikka.bts, 2, 2, koko - 4);
    return c;
  } else {
    const [sana] = Y.erikoispalikkaRuutu(palikka);
    piirraLaatta(k, sana, 0, 0, koko);
  }
  if (ulkonako !== null && ulkonako !== undefined) {
    k.strokeStyle = palikka.vari; k.lineWidth = 2; k.setLineDash([3, 2]);
    k.strokeRect(1, 1, koko - 2, koko - 2);
  }
  return c;
}

function paivitaTyokalut() {
  document.querySelectorAll("#tyokalut button").forEach((b) => b.classList.toggle("paalla", b.dataset.tyokalu === V.tyokalu));
  $("palikkaPiilotaMaalaa")?.classList.toggle("paalla", V.tyokalu === "piilota");
  $("peiliH").classList.toggle("paalla", V.peiliH);
  $("peiliV").classList.toggle("paalla", V.peiliV);
  const s = $("sivellin");
  s.innerHTML = "";
  if (!S.huone) return;
  let ruudut, teksti, kuva = null;
  if (V.tyokalu === "piilota") {
    const p = Y.ERIKOISPALIKKA[V.valittuPalikka] || Y.ERIKOISPALIKAT[0];
    kuva = palikkaPikkukuva(p, null, 40);
    teksti = `Piilota: ${p.nimi}<br><small>Maalaa seinän päälle → ${p.tyyppi}${p.bts ? " " + hex(p.bts) : ""}</small>`;
  } else if (V.sivellin.laji === "merkki") {
    const m = S.merkit[V.sivellin.merkki];
    ruudut = m ? m.ruudut : [[null, 0]];
    teksti = `Merkki '${V.sivellin.merkki}'<br><small>${m ? m.teksti : "ei määritelty"}</small>`;
  } else if (V.sivellin.laji === "palikka") {
    const p = Y.ERIKOISPALIKKA[V.sivellin.id] || Y.ERIKOISPALIKAT[0];
    let r = Y.erikoispalikkaRuutu(p, V.ulkonakoSana);
    r = Y.peilaaRuutu(r, V.peiliH, V.peiliV);
    kuva = palikkaPikkukuva(p, V.ulkonakoSana !== null ? (r[0] & 0xFFF) : null, 40);
    teksti = `${p.nimi}<br><small>${Y.muotoileMerkki([r])}${V.ulkonakoSana !== null ? " (piilotettu)" : ""}</small>`;
  } else {
    const sana = Y.teeSana(V.sivellin.laatta, false, false, Y.TYYPIT[V.tyyppi]);
    ruudut = [[sana, V.bts]];
    teksti = `Laatta ${hex(V.sivellin.laatta, 3)}<br><small>${V.tyyppi}${V.bts ? " BTS " + hex(V.bts) : ""} (uusi merkki)</small>`;
  }
  if (kuva) {
    s.appendChild(kuva);
  } else {
    ruudut = ruudut.map((r) => r[0] === null ? r : Y.peilaaRuutu(r, V.peiliH, V.peiliV));
    if (ruudut[0][0] !== null) s.appendChild(pikkukuva(ruudut, 40));
  }
  const t = document.createElement("div");
  t.innerHTML = teksti + (V.tyokalu !== "piilota" && (V.peiliH || V.peiliV) ? `<br><small>peilaus ${V.peiliH ? "h" : ""}${V.peiliV ? "v" : ""}</small>` : "");
  s.appendChild(t);
  document.querySelectorAll("#merkkilista .kohta").forEach((k) => k.classList.toggle("valittu", V.sivellin.laji === "merkki" && k.dataset.merkki === V.sivellin.merkki));
  document.querySelectorAll("#palikkalista .kohta").forEach((k) => k.classList.toggle("valittu",
    (V.tyokalu === "piilota" && k.dataset.palikka === V.valittuPalikka) ||
    (V.sivellin.laji === "palikka" && k.dataset.palikka === V.sivellin.id)));
  piirraLaatastoKangas();
}

document.querySelectorAll("#kerrokset button").forEach((b) => b.onclick = () => valitseKerros(b.dataset.kerros));
document.querySelectorAll("#tyokalut button").forEach((b) => b.onclick = () => valitseTyokalu(b.dataset.tyokalu));
$("peiliH").onclick = () => { V.peiliH = !V.peiliH; paivitaTyokalut(); };
$("peiliV").onclick = () => { V.peiliV = !V.peiliV; paivitaTyokalut(); };
for (const [id, avain] of [["nTausta", "tausta"], ["nEtuala", "etuala"], ["nFysiikka", "fysiikka"], ["nPiilotetut", "piilotetut"], ["nRuudukko", "ruudukko"],
  ["nKamera", "kamera"], ["nMitat", "mitat"], ["nKohteet", "kohteet"], ["nLeimat", "leimat"]]) {
  $(id).onchange = () => {
    if (avain === "fysiikka") fysiikkaAuto = false;
    V.nayta[avain] = $(id).checked;
    if (avain === "tausta" || avain === "etuala") paivitaKaikki(true); else pyydaPiirto();
  };
}
$("selite").innerHTML = [
  ["#d8d8d8", "kiinteä"], ["#3fa7ff", "rinne /"], ["#ff2020", "piikki ^"], ["#2a6cff", "ovi"],
  ["#36e05a", "S ammuttava"], ["#ffe23a", "B pommi"], ["#00e5a8", "SM super"], ["#ff9f1c", "PB powerb."],
  ["#ff5992", "SB speed"], ["#ffb02e", "C murtuva"], ["#c46cff", "G tartunta"],
].map(([vari, nimi]) => `<span style="--v:${vari}">${nimi}</span>`).join("");
$("asetaAloitus").onclick = () => {
  V.asetetaanAloitusta = !V.asetetaanAloitusta;
  $("asetaAloitus").classList.toggle("paalla", V.asetetaanAloitusta);
  tila(V.asetetaanAloitusta ? "Napsauta lattialaattaa, jonka päällä Samus aloittaa" : "");
};

// --- välilehdet ------------------------------------------------------------------------------------------------------
function valitseValilehti(v) {
  V.valilehti = v;
  document.querySelectorAll("#valilehdet button").forEach((b) => b.classList.toggle("paalla", b.dataset.vali === v));
  document.querySelectorAll(".vali").forEach((d) => d.classList.toggle("paalla", d.id === "v-" + v));
  if (v === "teksti") paivitaTeksti();
  if (v === "laatasto") piirraLaatastoKangas();
  if (v === "palikat") paivitaPalikkalista();
}
document.querySelectorAll("#valilehdet button").forEach((b) => b.onclick = () => valitseValilehti(b.dataset.vali));

// Erikoispalikat ja piilotus tavalliseksi palikaksi
function asetaUlkonako(sana) {
  V.ulkonakoSana = sana === null || sana === undefined ? null : (sana & 0xFFF);
  V.poimitaanUlkonakoa = false;
  $("poimiUlkonako").classList.remove("paalla");
  if (V.ulkonakoSana !== null) {
    V.sivellin = { laji: "palikka", id: V.valittuPalikka };
    if (V.tyokalu === "piilota" || V.tyokalu === "pipetti" || V.tyokalu === "kumi") V.tyokalu = "kyna";
    tila(`Piilotuslaatta asetettu: ${Y.muotoileLaatta(V.ulkonakoSana)} — piirrä nyt valitulla erikoispalikalla`, "ok");
  } else {
    tila("Erikoispalikat käyttävät omia CRE-grafiikoitaan");
  }
  paivitaPalikkalista();
  paivitaTyokalut();
}

function valitsePalikka(id) {
  const p = Y.ERIKOISPALIKKA[id];
  if (!p) return;
  V.valittuPalikka = p.id;
  if (V.kerros !== "kartta") valitseKerros("kartta");
  if (V.tyokalu !== "piilota") {
    V.sivellin = { laji: "palikka", id: p.id };
    V.peiliH = V.peiliV = false;
    if (V.tyokalu === "pipetti" || V.tyokalu === "kumi") V.tyokalu = "kyna";
  }
  paivitaTyokalut();
}

function paivitaPalikkalista() {
  const esik = $("ulkonakoEsikatselu");
  esik.innerHTML = "";
  if (V.ulkonakoSana !== null) {
    esik.appendChild(pikkukuva([[V.ulkonakoSana, 0]], 24));
    const span = document.createElement("span");
    span.textContent = `Ulkonäkö: ${Y.muotoileLaatta(V.ulkonakoSana)}`;
    esik.appendChild(span);
    $("tyhjennaUlkonako").hidden = false;
    $("ulkonakoOhje").textContent = `Piirtää valitun erikoispalikan piilotettuna laatan ${Y.muotoileLaatta(V.ulkonakoSana)} alle (luo automaattisesti merkin).`;
  } else {
    esik.textContent = "Ulkonäkö: oma CRE";
    $("tyhjennaUlkonako").hidden = true;
    $("ulkonakoOhje").textContent = "CRE-tilassa palikka näkyy omana kuvakkeenaan. 'Maalaa seinän alle' (P) vaihtaa olemassa olevien seinien fysiikan säilyttäen grafiikan.";
  }
  const lista = $("palikkalista");
  lista.innerHTML = "";
  if (!S.huone) return;
  let ryhma = null;
  for (const p of Y.ERIKOISPALIKAT) {
    if (p.ryhma !== ryhma) {
      ryhma = p.ryhma;
      const ots = document.createElement("div");
      ots.className = "ryhma-otsikko";
      ots.textContent = ryhma;
      lista.appendChild(ots);
    }
    const k = document.createElement("div");
    k.className = "kohta";
    k.dataset.palikka = p.id;
    const r = Y.erikoispalikkaRuutu(p, V.ulkonakoSana);
    k.appendChild(palikkaPikkukuva(p, V.ulkonakoSana, 32));
    const tunnus = document.createElement("span");
    tunnus.className = "tunnus";
    tunnus.style.setProperty("--v", p.vari);
    tunnus.textContent = p.lyhyt;
    const kuvaus = document.createElement("div");
    kuvaus.className = "kuvaus";
    kuvaus.innerHTML = `<div>${p.nimi}</div><div class="lahde">${Y.muotoileMerkki([r])}</div>`;
    k.append(tunnus, kuvaus);
    k.onclick = () => valitsePalikka(p.id);
    lista.appendChild(k);
  }
  paivitaTyokalut();
}
$("palikkaPiilotaMaalaa").onclick = () => valitseTyokalu(V.tyokalu === "piilota" ? "kyna" : "piilota");
$("poimiUlkonako").onclick = () => {
  V.poimitaanUlkonakoa = !V.poimitaanUlkonakoa;
  $("poimiUlkonako").classList.toggle("paalla", V.poimitaanUlkonakoa);
  tila(V.poimitaanUlkonakoa ? "Napsauta kartalta, Merkit-listasta tai Laatastosta seinä-/lattialaatta ulkonäöksi" : "");
};
$("tyhjennaUlkonako").onclick = () => asetaUlkonako(null);

// Merkit
let merkkiTarkkailija = null;
const AINA_NAKYVAT_LAATAT = new Set([0x44, 0x80, 0x81, 0xFF]);

function piirraMerkkiKuva(c, ruudut) {
  const k = c.getContext("2d");
  k.imageSmoothingEnabled = false;
  if (ruudut.length === 1) piirraLaatta(k, ruudut[0][0], 0, 0, 32);
  else ruudut.slice(0, 4).forEach(([s], i) => piirraLaatta(k, s, (i % 2) * 16, Math.floor(i / 2) * 16, 16));
}

function paivitaMerkkilista() {
  const lista = $("merkkilista");
  const haku = $("merkkihaku").value.trim().toLowerCase();
  const suodatin = $("merkkisuodatin")?.value || "kaikki";
  const piilotaTyhjat = $("merkitPiilotaTyhjat")?.checked ?? true;
  const maarat = kaytetytMerkit();
  if (merkkiTarkkailija) { merkkiTarkkailija.disconnect(); merkkiTarkkailija = null; }
  lista.innerHTML = "";

  const omat = [];
  const laatastoMerkit = [];
  for (const [m, maar] of Object.entries(S.merkit)) {
    const onLaatasto = onLaatastoMerkisto(maar.lahde);
    if (suodatin === "omat" && onLaatasto) continue;
    if (suodatin === "laatasto" && !onLaatasto) continue;
    const laattaNro = maar.ruudut[0][0] & 0x3FF;
    if (onLaatasto && piilotaTyhjat && eiTyhjatLaatat && !eiTyhjatLaatat.has(laattaNro) && !AINA_NAKYVAT_LAATAT.has(laattaNro) && !maarat[m]) {
      continue;
    }
    if (haku) {
      const creTag = laattaNro < 0x100 ? "cre" : "";
      if (!(m.toLowerCase() === haku || maar.teksti.toLowerCase().includes(haku) || (creTag && creTag.includes(haku)))) continue;
    }
    (onLaatasto ? laatastoMerkit : omat).push([m, maar]);
  }

  const jarjestys = { oma: 0, uusi: 2 };
  omat.sort(([a, x], [b, y]) => ((jarjestys[x.lahde] ?? 1) - (jarjestys[y.lahde] ?? 1)) || a.localeCompare(b));
  laatastoMerkit.sort(([, x], [, y]) => (x.ruudut[0][0] & 0x3FF) - (y.ruudut[0][0] & 0x3FF));

  const kuvaRuudut = new WeakMap();
  if (typeof IntersectionObserver !== "undefined") {
    merkkiTarkkailija = new IntersectionObserver((osumat) => {
      for (const o of osumat) {
        if (!o.isIntersecting) continue;
        const ruudut = kuvaRuudut.get(o.target);
        if (ruudut) {
          piirraMerkkiKuva(o.target, ruudut);
          kuvaRuudut.delete(o.target);
          merkkiTarkkailija.unobserve(o.target);
        }
      }
    }, { root: $("v-merkit"), rootMargin: "240px 0px" });
  }

  const frag = document.createDocumentFragment();
  let piirrettyHeti = 0;

  const lisaaRyhma = (otsikko, rivit) => {
    if (!rivit.length) return;
    if (omat.length && laatastoMerkit.length) {
      const h = document.createElement("div");
      h.className = "ryhma-otsikko";
      h.textContent = `${otsikko} (${rivit.length})`;
      frag.appendChild(h);
    }
    for (const [m, maar] of rivit) {
      const k = document.createElement("div");
      k.className = "kohta";
      k.dataset.merkki = m;
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      if (!merkkiTarkkailija || piirrettyHeti < 36) {
        piirraMerkkiKuva(c, maar.ruudut);
        piirrettyHeti++;
      } else {
        kuvaRuudut.set(c, maar.ruudut);
        merkkiTarkkailija.observe(c);
      }
      k.appendChild(c);
      const merkki = document.createElement("span"); merkki.className = "merkki"; merkki.textContent = m;
      const kuvaus = document.createElement("div"); kuvaus.className = "kuvaus";
      const ep = Y.tunnistaErikoispalikka(maar.ruudut[0][0], maar.ruudut[0][1]);
      const lahde = maar.lahde === "oma" ? "huoneen oma" : maar.lahde === "uusi" ? "uusi (tallentamatta)" : maar.lahde;
      kuvaus.innerHTML = `<div>${maar.teksti}</div><div class="lahde">${lahde} · ${maarat[m] || 0} kpl${ep && ep.piilotettu ? " · piilotettu" : ""}</div>`;
      k.append(merkki, kuvaus);
      if (ep) {
        const tunnus = document.createElement("span");
        tunnus.className = "tunnus";
        tunnus.style.setProperty("--v", ep.vari);
        tunnus.textContent = ep.lyhyt;
        tunnus.title = ep.nimi + (ep.piilotettu ? " (piilotettu)" : "");
        k.appendChild(tunnus);
      }
      k.onclick = () => {
        if (V.poimitaanUlkonakoa) {
          asetaUlkonako(maar.ruudut[0][0] & 0xFFF);
          valitseValilehti("palikat");
          return;
        }
        V.sivellin = { laji: "merkki", merkki: m };
        V.peiliH = V.peiliV = false;
        if (V.kerros !== "kartta" && V.kerros !== "tausta") valitseKerros("kartta");
        if (V.tyokalu === "pipetti" || V.tyokalu === "kumi" || V.tyokalu === "piilota") V.tyokalu = "kyna";
        paivitaTyokalut();
      };
      frag.appendChild(k);
    }
  };

  lisaaRyhma("Huoneen ja merkistön merkit", omat);
  lisaaRyhma("Laataston tekstuurit (000–3FF)", laatastoMerkit);
  lista.appendChild(frag);
  paivitaTyokalut();
}
$("merkkihaku").oninput = paivitaMerkkilista;
if ($("merkkisuodatin")) $("merkkisuodatin").onchange = paivitaMerkkilista;
if ($("merkitPiilotaTyhjat")) $("merkitPiilotaTyhjat").onchange = paivitaMerkkilista;

// Laatasto
function piirraLaatastoKangas() {
  const c = $("laatastokangas");
  if (V.valilehti !== "laatasto") return;
  if (!laatasto) {
    c.width = 512; c.height = 120;
    const k = c.getContext("2d");
    k.fillStyle = "#181a20"; k.fillRect(0, 0, c.width, c.height);
    if (staattinenTila) $("laattainfo").textContent = "Valitse tai pudota Super Metroid (.sfc) -ROM nähdäksesi laataston grafiikat.";
    return;
  }
  const z = V.laatastoZoom;
  c.width = 512 * z; c.height = 512 * z;
  const k = c.getContext("2d");
  k.imageSmoothingEnabled = false;
  k.fillStyle = "#200820"; k.fillRect(0, 0, c.width, c.height);
  k.drawImage(laatasto, 0, 0, 512 * z, 512 * z);
  k.strokeStyle = "rgba(255,255,255,0.08)"; k.beginPath();
  for (let i = 0; i <= 32; i++) { k.moveTo(i * 16 * z + .5, 0); k.lineTo(i * 16 * z + .5, c.height); k.moveTo(0, i * 16 * z + .5); k.lineTo(c.width, i * 16 * z + .5); }
  k.stroke();
  k.strokeStyle = "rgba(232,163,61,0.6)"; k.beginPath();
  k.moveTo(0, 8 * 16 * z + .5); k.lineTo(c.width, 8 * 16 * z + .5); k.stroke();       // CRE (00-FF) ja laataston omat (100-)
  const valittu = V.sivellin.laji === "laatta" ? V.sivellin.laatta
    : V.sivellin.laji === "palikka" ? (V.ulkonakoSana !== null ? (V.ulkonakoSana & 0x3FF) : (Y.ERIKOISPALIKKA[V.sivellin.id]?.laatta ?? -1))
    : (S.merkit[V.sivellin.merkki] ? (S.merkit[V.sivellin.merkki].ruudut[0][0] & 0x3FF) : -1);
  if (valittu >= 0) {
    k.strokeStyle = "#ffe23a"; k.lineWidth = 2;
    k.strokeRect((valittu % 32) * 16 * z + 1, Math.floor(valittu / 32) * 16 * z + 1, 16 * z - 2, 16 * z - 2);
    k.lineWidth = 1;
  }
}
$("laatastokangas").addEventListener("mousemove", (e) => {
  if (!laatasto) return;
  const r = e.target.getBoundingClientRect(), z = V.laatastoZoom;
  const n = Math.floor((e.clientY - r.top) / (16 * z)) * 32 + Math.floor((e.clientX - r.left) / (16 * z));
  if (n < 0 || n >= 0x400) return;
  const kaytossa = Object.entries(S.merkit)
    .filter(([, m]) => m.ruudut.some(([s]) => (s & 0x3FF) === n))
    .sort(([, a], [, b]) => etsiPrioriteetti(a.lahde) - etsiPrioriteetti(b.lahde))
    .map(([m]) => `'${m}'`);
  $("laattainfo").textContent = `Laatta ${hex(n, 3)}${n < 0x100 ? " (CRE, yhteinen kaikille)" : ""}` +
    (kaytossa.length ? ` · merkit ${kaytossa.slice(0, 8).join(" ")}` : " · ei vielä merkkiä");
});
$("laatastokangas").addEventListener("click", (e) => {
  if (!laatasto) return;
  const r = e.target.getBoundingClientRect(), z = V.laatastoZoom;
  const n = Math.floor((e.clientY - r.top) / (16 * z)) * 32 + Math.floor((e.clientX - r.left) / (16 * z));
  if (n < 0 || n >= 0x400) return;
  if (V.poimitaanUlkonakoa) {
    asetaUlkonako(n);
    valitseValilehti("palikat");
    return;
  }
  V.sivellin = { laji: "laatta", laatta: n };
  if (V.kerros !== "kartta" && V.kerros !== "tausta") valitseKerros("kartta");
  if (V.tyokalu === "pipetti" || V.tyokalu === "kumi" || V.tyokalu === "piilota") V.tyokalu = "kyna";
  paivitaTyokalut();
});
$("laattaTyyppi").innerHTML = Object.keys(Y.TYYPIT).map((t) => `<option>${t}</option>`).join("");
$("laattaTyyppi").value = V.tyyppi;
$("laattaTyyppi").onchange = () => { V.tyyppi = $("laattaTyyppi").value; paivitaTyokalut(); };
$("laattaBts").oninput = () => { const n = parseInt($("laattaBts").value || "0", 16); V.bts = Number.isFinite(n) ? n & 0xFF : 0; paivitaTyokalut(); };
$("laatastoZoom").onchange = () => { V.laatastoZoom = +$("laatastoZoom").value; piirraLaatastoKangas(); };

// Leimat
function valitseLeima(nimi) {
  V.leimaNimi = nimi;
  if (V.kerros !== "leimat") valitseKerros("leimat");
  paivitaLeimalista();
}

function paivitaLeimalista() {
  const lista = $("leimalista");
  lista.innerHTML = "";
  for (const [nimi, leima] of Object.entries(S.huone.leimat)) {
    const [w, h] = Y.leimanKoko(leima);
    const koko = Math.min(16, Math.floor(64 / Math.max(w, h)));
    const c = document.createElement("canvas");
    c.width = Math.max(1, w * koko); c.height = Math.max(1, h * koko);
    const k = c.getContext("2d"); k.imageSmoothingEnabled = false;
    leima.rivit.forEach((r, y) => r.forEach((ruutu, x) => { if (ruutu) piirraLaatta(k, ruutu[0], x * koko, y * koko, koko); }));
    const kohta = document.createElement("div");
    kohta.className = "kohta" + (V.leimaNimi === nimi ? " valittu" : "");
    const kuvaus = document.createElement("div"); kuvaus.className = "kuvaus";
    kuvaus.innerHTML = `<div><b>${nimi}</b> ${w}×${h}</div><div class="lahde">${leima.lahde === "oma" ? "huoneen oma" : leima.lahde}</div>`;
    kohta.append(c, kuvaus);
    kohta.onclick = () => valitseLeima(nimi);
    lista.appendChild(kohta);
  }
  if (!Object.keys(S.huone.leimat).length) lista.innerHTML = '<div class="info">Huoneessa tai sen merkistössä ei ole leimoja ([leimat]).</div>';
}

function paivitaLeimauslista() {
  const lista = $("leimauslista");
  lista.innerHTML = "";
  S.leimaukset.forEach((l, i) => {
    const kohta = document.createElement("div");
    kohta.className = "kohta" + (i === V.valittuLeimaus ? " valittu" : "");
    kohta.innerHTML = `<span class="kuvaus">${l.kerros === "tausta" ? "tausta " : ""}${l.x} ${l.y} ${l.nimi}${l.h ? " h" : ""}</span>`;
    const poista = document.createElement("button"); poista.textContent = "✕"; poista.title = "Poista";
    poista.onclick = (e) => { e.stopPropagation(); muistaHistoria(); S.leimaukset.splice(i, 1); V.valittuLeimaus = -1; paivitaKaikki(); paivitaLeimauslista(); };
    kohta.appendChild(poista);
    kohta.onclick = () => { V.valittuLeimaus = i; if (V.kerros !== "leimat") valitseKerros("leimat"); paivitaLeimauslista(); pyydaPiirto(); };
    lista.appendChild(kohta);
  });
}
$("leimaKerros").onchange = () => { V.leimaKerros = $("leimaKerros").value; };
$("leimaH").onchange = () => { V.leimaH = $("leimaH").checked; pyydaPiirto(); };

// --- asetukset -------------------------------------------------------------------------------------------------------
function muutaAsetus(avain, sanat, ehto) {
  muistaHistoria();
  S.asetukset = Y.aseta(S.asetukset, avain, sanat, ehto);
  paivitaKaikki();
  paivitaAsetuslomake();
}

function kentta(nimi, arvo, muutos, tyyppi = "number", lisa = {}) {
  const l = document.createElement("label");
  l.append(nimi + " ");
  const i = document.createElement("input");
  i.type = tyyppi; i.value = arvo;
  Object.assign(i, lisa);
  i.onchange = () => muutos(i.value, i);
  l.appendChild(i);
  return l;
}

// Kentät tulevat riveihin. Lohkot (div, pre) katkaisevat rivin ja tulevat omalle rivilleen.
function osio(otsikko, ...sisalto) {
  const f = document.createElement("fieldset");
  const l = document.createElement("legend"); l.textContent = otsikko;
  f.appendChild(l);
  let rivi = null;
  for (const s of sisalto) {
    if (!s) continue;
    if (s.tagName === "DIV" || s.tagName === "PRE") { f.appendChild(s); rivi = null; continue; }
    if (!rivi) { rivi = document.createElement("div"); rivi.className = "kentat"; f.appendChild(rivi); }
    rivi.appendChild(s);
  }
  return f;
}

function huom(teksti, luokka = "huom") { const d = document.createElement("div"); d.className = luokka; d.textContent = teksti; return d; }

function valinta(nimi, vaihtoehdot, arvo, muutos) {
  const l = document.createElement("label");
  l.append(nimi + " ");
  const s = document.createElement("select");
  for (const [v, teksti] of vaihtoehdot) { const o = document.createElement("option"); o.value = v; o.textContent = teksti; s.appendChild(o); }
  s.value = arvo;
  s.onchange = () => muutos(s.value);
  l.appendChild(s);
  return l;
}

function valintaruutu(nimi, paalla, muutos) {
  const l = document.createElement("label");
  const i = document.createElement("input"); i.type = "checkbox"; i.checked = paalla; i.onchange = () => muutos(i.checked);
  l.append(i, " " + nimi);
  return l;
}

function paivitaAsetuslomake() {
  const lomake = $("asetuslomake");
  lomake.innerHTML = "";
  const a = S.asetukset, vali = S.huone.tyyppi === "vali";
  const luku = (s, k, oletus = 0) => (s && s[k] !== undefined ? parseInt(s[k], 10) : oletus);

  // Laatasto ja koko
  const laatastot = Array.from({ length: 0x1D }, (_, n) => [hex(n, 1), hex(n, 2)]);
  const [rw, rh] = Y.koko(a);
  lomake.appendChild(osio("Laatasto ja koko",
    valinta("Laatasto", laatastot, hex(laatastoNumero(), 1), (v) => { muutaAsetus("laatasto", [v]); lataaLaatasto(); }),
    kentta("Leveys", rw, (v) => muutaKokoa(+v, rh), "number", { min: 1, max: 50 }),
    kentta("Korkeus", rh, (v) => muutaKokoa(rw, +v), "number", { min: 1, max: 50 }),
    huom(`Ruutuina (16×16 laattaa). Nyt ${S.leveys}×${S.korkeus} laattaa, enintään 50 ruutua yhteensä.`)));

  // Ovet
  const ovet = Y.hae(a, "ovi");
  const oviosat = ovet.map((o, i) => {
    const d = document.createElement("div"); d.className = "kentat";
    const muuta = (k, v) => {
      let n = -1;
      muistaHistoria();
      S.asetukset = S.asetukset.map((s) => { if (s[0] !== "ovi") return s; n++; if (n !== i) return s; const u = s.slice(); u[k] = String(v); return u; });
      paivitaKaikki(); paivitaAsetuslomake();
    };
    d.append(valinta("", [["vasen", "vasen"], ["oikea", "oikea"]], o[1], (v) => muuta(1, v)),
      kentta("rivi", o[2], (v) => muuta(2, Math.max(0, Math.min(S.korkeus - 4, +v)))),
      kentta("nro", o[3], (v) => muuta(3, +v), "number", { min: 0, max: 127 }));
    const poista = document.createElement("button"); poista.textContent = "✕"; poista.title = "Poista ovi";
    poista.onclick = () => { let n = -1; muistaHistoria(); S.asetukset = S.asetukset.filter((s) => s[0] !== "ovi" || ++n !== i); paivitaKaikki(); paivitaAsetuslomake(); };
    d.appendChild(poista);
    return d;
  });
  const lisaaOvi = document.createElement("button"); lisaaOvi.textContent = "+ Lisää ovi";
  lisaaOvi.onclick = () => { muistaHistoria(); S.asetukset = Y.aseta(S.asetukset, "ovi", ["oikea", 6, ovet.length], () => false); paivitaKaikki(); paivitaAsetuslomake(); };
  const oviosio = osio("Ovet (ylin rivi, oven numero)", ...oviosat, lisaaOvi, huom("Kohteet-kerroksessa ovea voi vetää: ylös/alas ja toiselle reunalle."));
  lomake.appendChild(oviosio);

  if (vali) {
    const j = Y.hae1(a, "jalustat");
    const jalustaKentat = j ? [
      kentta("rivi", j[1], (v) => muutaAsetus("jalustat", [v, j[2], j[3], j[4]])),
      kentta("energia x", j[2], (v) => muutaAsetus("jalustat", [j[1], v, j[3], j[4]])),
      kentta("ammukset x", j[3], (v) => muutaAsetus("jalustat", [j[1], j[2], v, j[4]])),
      kentta("kyky x", j[4], (v) => muutaAsetus("jalustat", [j[1], j[2], j[3], v])),
    ] : [];
    lomake.appendChild(osio("Jalustat",
      valintaruutu("käytössä", !!j, (p) => muutaAsetus("jalustat", p ? [Math.max(0, S.korkeus - 9), 12, 16, 20] : null)),
      ...jalustaKentat, huom("Esineiden rivi ja sarakkeet. Lattian on oltava viisi riviä alempana.")));

    const p = Y.hae1(a, "pylvas");
    const pylvas = p ? p.slice(1) : ["0", "0", "0"];
    const pylvasKentat = [0, 1, 2].map((k) => {
      const l = kentta(["ylä", "varsi", "jalka"][k], pylvas[k], (v) => { const u = pylvas.slice(); u[k] = v.toUpperCase(); muutaAsetus("pylvas", u); }, "text", { size: 4 });
      l.prepend(pikkukuva([[parseInt(pylvas[k], 16) || 0, 0]], 24));
      return l;
    });
    lomake.appendChild(osio("Jalustan pylväs (laatat heksana)", ...pylvasKentat));

    const viesti = Y.hae1(a, "viesti"), valo = Y.hae1(a, "valo"), mus = Y.hae1(a, "musiikki");
    const valoKentta = kentta("Valo", luku(valo, 1, 16), (v) => muutaAsetus("valo", [Math.max(0, Math.min(16, +v))]), "range", { min: 0, max: 16 });
    valoKentta.append(` ${luku(valo, 1, 16)}${valo ? "" : " (oletus)"}`);
    lomake.appendChild(osio("Tunnelma",
      kentta("Viesti x", luku(viesti, 1, 10), (v) => muutaAsetus("viesti", [v])),
      valoKentta,
      valintaruutu("musiikki", !!mus, (on) => muutaAsetus("musiikki", on ? ["F", "5"] : null)),
      mus && kentta("data (hex)", mus[1], (v) => muutaAsetus("musiikki", [v.toUpperCase(), mus[2]]), "text", { size: 3 }),
      mus && kentta("kappale", mus[2], (v) => muutaAsetus("musiikki", [mus[1], v])),
      valinta("Tehoste", TEHOSTEET.map((t) => [t, t]), (Y.hae1(a, "tehoste") || [0, "ei"])[1], (v) => muutaAsetus("tehoste", v === "ei" && !Y.hae1(a, "tehoste") ? null : [v])),
      valinta("FX", FX.map((f) => [f, f || "ei"]), (Y.hae1(a, "fx") || [0, ""])[1], (v) => muutaAsetus("fx", v ? [v] : null)),
      huom("Tehoste: src/vali/tehosteet.asm. FX: vain huone 3 voi käyttää (jalustojen nimet käyttävät samaa taustaa).")));

    const vr = Y.hae1(a, "varjo");
    lomake.appendChild(osio("Varjo",
      valintaruutu("käytössä", !!vr && (luku(vr, 1) || luku(vr, 2)), (on) => muutaAsetus("varjo", on ? [Math.floor(S.leveys / 2), S.korkeus - 6] : null)),
      vr && kentta("x", vr[1], (v) => muutaAsetus("varjo", [v, vr[2]])),
      vr && kentta("lattian rivi", vr[2], (v) => muutaAsetus("varjo", [vr[1], v]))));

    const vihjeet = [1, 2, 3].map((p) => {
      const v = Y.hae(a, "vihje").find((s) => +s[1] === p);
      const ehto = (s) => +s[1] === p;
      const d = document.createElement("div"); d.className = "kentat";
      d.append(valintaruutu(`${p} ${["", "helppo", "perustekniikka", "vaikea"][p]}`, !!v,
        (on) => muutaAsetus("vihje", on ? [p, 2 + p, Math.max(0, S.korkeus - 4)] : null, ehto)));
      if (v) d.append(kentta("x", v[2], (x) => muutaAsetus("vihje", [p, x, v[3]], ehto)), kentta("y", v[3], (y) => muutaAsetus("vihje", [p, v[2], y], ehto)));
      return d;
    });
    lomake.appendChild(osio("Vihjeet (paikan on oltava ilmaa)", ...vihjeet, huom("Kaikki kolme tarvitaan huoneissa 1–8.")));
  }
  const tunnetut = new Set(["koko", "laatasto", "ovi", ...(vali ? ["jalustat", "pylvas", "viesti", "valo", "musiikki", "tehoste", "fx", "varjo", "vihje"] : [])]);
  const muut = a.filter((s) => !tunnetut.has(s[0]));
  if (muut.length) {
    const pre = document.createElement("pre");
    pre.textContent = muut.map((s) => s.join(" ")).join("\n");
    lomake.appendChild(osio("Muut asetukset (vain luku, muokkaa tekstinä)", pre));
  }
  if (S.huone.virheet.length) lomake.appendChild(osio("Huomautukset", huom(S.huone.virheet.join("\n"), "virhe")));
}

function muutaKokoa(w, h) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (w * h > 50) { ilmoita("Huone on liian suuri pelille: enintään 50 ruutua (leveys × korkeus).", "virhe"); paivitaAsetuslomake(); return; }
  const [vw, vh] = Y.koko(S.asetukset);
  if ((w < vw || h < vh) && !confirm("Huone pienenee: oikean ja alareunan laatat poistetaan. Jatketaanko?")) { paivitaAsetuslomake(); return; }
  muistaHistoria();
  S.asetukset = Y.aseta(S.asetukset, "koko", [w, h]);
  paivitaKoko();
  S.kartta = Y.muutaKoko(S.kartta, S.leveys, S.korkeus, kumiMerkki("kartta"));
  if (S.tausta) S.tausta = Y.muutaKoko(S.tausta, S.leveys, S.korkeus, kumiMerkki("tausta"));
  paivitaKaikki(true); paivitaAsetuslomake(); sovitaNakyma();
}

// --- tallennus, esikatselu ja kokeilu -----------------------------------------------------------------------------------
function muutos() {
  // Uusista merkeistä tallennetaan vain käytetyt, joita pohjatiedostossa ei vielä ole.
  const maarat = kaytetytMerkit();
  const uudet = Object.entries(S.uudet).filter(([m]) => maarat[m] && !(S.huone.merkit[m] && S.huone.merkit[m].lahde === "oma"))
    .map(([m, maar]) => [m, maar.teksti]);
  return { asetukset: S.asetukset, uudet_merkit: uudet, kartta: S.kartta, tausta: S.tausta, leimaukset: S.leimaukset };
}

async function paivitaTeksti() {
  if (!S.huone) return;
  let d;
  if (staattinenTila) {
    const teksti = SAPI.huoneTekstiksi(S.pohja, muutos());
    const tarkistettu = await SAPI.lueHuone(S.huone.nimi, selainHakija, teksti);
    d = { teksti, tarkistus: tarkistettu.tarkistus };
  } else {
    d = await api("/api/esikatselu", { nimi: S.huone.nimi, pohja: S.pohja, muutos: muutos() });
  }
  $("tekstiesikatselu").textContent = d.teksti ?? d.viesti;
  const t = d.tarkistus || { ok: false, viesti: d.viesti };
  $("tekstitarkistus").textContent = (t.ok ? "✔ " : "✖ ") + t.viesti;
  $("tekstitarkistus").style.color = t.ok ? "var(--ok)" : "var(--virhe)";
}
$("paivitaTeksti").onclick = paivitaTeksti;

async function tallenna(pakota = false) {
  if (!S.huone) return;
  if (staattinenTila) return tallennaStaattinen();
  tila("Tallennetaan…");
  const d = await api("/api/tallenna", { nimi: S.huone.nimi, pohja: S.pohja, muutos: muutos(), pakota });
  if (d._koodi === 409 && d.ristiriita) {
    if (await ilmoita(d.viesti, "virhe", [["Tallenna silti", true], ["Peruuta", false]])) return tallenna(true);
    tila("Tallennus peruttu", "virhe");
    return;
  }
  if (!d.ok) { tila("Tallennus epäonnistui", "virhe"); ilmoita("Huonetta ei tallennettu, koska supermodin kääntäjä ei hyväksy sitä:\n\n" + d.viesti, "virhe"); return; }
  // Tallennettu teksti on uusi pohja. Muokkaustila säilyy, joten kumoaminen toimii yhä.
  S.huone = { ...d.huone };
  S.pohja = d.huone.teksti;
  paivitaMerkit();
  S.muutettu = false;
  $("muuttunut").hidden = true;
  tila(d.viesti + (d.varmuuskopio ? `  Varmuuskopio: ${d.varmuuskopio.split("/").slice(-2).join("/")}` : ""), "ok");
  paivitaMerkkilista();
  if (V.valilehti === "teksti") paivitaTeksti();
}

async function tallennaStaattinen() {
  if (!S.huone) return false;
  const teksti = SAPI.huoneTekstiksi(S.pohja, muutos());
  const h = await SAPI.lueHuone(S.huone.nimi, selainHakija, teksti);
  if (!h.tarkistus.ok) {
    tila("Tallennus epäonnistui", "virhe");
    await ilmoita("Huoneessa on virhe:\n\n" + h.tarkistus.viesti, "virhe");
    return false;
  }
  let viesti = "";
  if (tiedostoKahva) {
    try {
      const kirjoittaja = await tiedostoKahva.createWritable();
      await kirjoittaja.write(teksti);
      await kirjoittaja.close();
      viesti = `Tallennettu tiedostoon ${omaTiedostoNimi || S.huone.nimi + ".txt"}.`;
    } catch (v) {
      tila("Tiedostoon kirjoitus epäonnistui", "virhe");
      await ilmoita("Tiedostoon kirjoitus epäonnistui:\n\n" + v.message, "virhe");
      return false;
    }
  } else {
    const ok = SAPI.tallennaLuonnos(S.huone.nimi, teksti);
    $("palautaHuone").hidden = !!omaTiedostoNimi;
    viesti = ok
      ? "Luonnos tallennettu selaimeen. Voit ladata tiedoston 'Lataa .txt' -napilla."
      : "Selain ei sallinut luonnoksen tallennusta – käytä 'Lataa .txt' -nappia.";
  }
  S.huone = h;
  S.pohja = teksti;
  paivitaMerkit();
  S.muutettu = false;
  $("muuttunut").hidden = true;
  tila(viesti, "ok");
  paivitaMerkkilista();
  if (V.valilehti === "teksti") paivitaTeksti();
  return true;
}

async function lataaTxt() {
  if (!S.huone) return;
  const teksti = SAPI.huoneTekstiksi(S.pohja, muutos());
  const h = await SAPI.lueHuone(S.huone.nimi, selainHakija, teksti);
  if (!h.tarkistus.ok) {
    const jatka = await ilmoita("Huoneessa on virhe:\n\n" + h.tarkistus.viesti + "\n\nLadataanko .txt silti?", "virhe", [["Lataa silti", true], ["Peruuta", false]]);
    if (!jatka) return;
  } else if (!tiedostoKahva) {
    SAPI.tallennaLuonnos(S.huone.nimi, teksti);
    if (!omaTiedostoNimi) $("palautaHuone").hidden = false;
    S.huone = h;
    S.pohja = teksti;
    paivitaMerkit();
    S.muutettu = false;
    $("muuttunut").hidden = true;
    paivitaMerkkilista();
  }
  const tiedostonimi = omaTiedostoNimi || `${S.huone.nimi.split("/").pop()}.txt`;
  if (window.showSaveFilePicker) {
    try {
      const kahva = await window.showSaveFilePicker({
        suggestedName: tiedostonimi,
        types: [{ description: "Huonetiedosto (.txt)", accept: { "text/plain": [".txt"] } }],
      });
      const kirjoittaja = await kahva.createWritable();
      await kirjoittaja.write(teksti);
      await kirjoittaja.close();
      tila(`Tallennettu ${kahva.name || tiedostonimi}.`, "ok");
      return;
    } catch (v) {
      if (v && v.name === "AbortError") return;
    }
  }
  SAPI.lataaTiedostona(tiedostonimi, teksti);
  tila(`Ladattu ${tiedostonimi}.`, "ok");
}

async function palautaAlkuperainen() {
  if (!S.huone || omaTiedostoNimi) return;
  if (!confirm(`Palautetaanko huone '${S.huone.nimi}' alkuperäiseksi? Selaimen tallentama luonnos poistetaan.`)) return;
  SAPI.poistaLuonnos(S.huone.nimi);
  S.muutettu = false;
  $("muuttunut").hidden = true;
  await avaaHuone(S.huone.nimi);
  tila(`${S.huone.nimi} palautettu alkuperäiseksi.`, "ok");
}

async function avaaTxtTiedosto(tiedosto, kahva = null) {
  if (S.muutettu && !confirm("Huoneessa on tallentamattomia muutoksia. Avataanko tiedosto silti?")) return;
  try {
    const teksti = await tiedosto.text();
    const nimi = tiedosto.name.replace(/\.txt$/i, "");
    const h = await SAPI.lueHuone(nimi, selainHakija, teksti);
    tiedostoKahva = kahva;
    omaTiedostoNimi = tiedosto.name;
    $("palautaHuone").hidden = true;
    await asetaHuone(h, `Avattu paikallinen tiedosto: ${tiedosto.name}`);
  } catch (v) {
    tila("Tiedoston avaus epäonnistui", "virhe");
    await ilmoita("Huonetiedostoa ei voitu avata:\n\n" + v.message, "virhe");
  }
}

async function avaaPaikallinenTxt() {
  if (window.showOpenFilePicker) {
    try {
      const [kahva] = await window.showOpenFilePicker({
        types: [{ description: "Huonetiedosto (.txt)", accept: { "text/plain": [".txt"] } }],
        multiple: false,
      });
      await avaaTxtTiedosto(await kahva.getFile(), kahva);
      return;
    } catch (v) {
      if (v && v.name === "AbortError") return;
    }
  }
  $("txtSyote").value = "";
  $("txtSyote").click();
}

$("tallenna").onclick = () => tallenna();
$("lataaTxt").onclick = () => lataaTxt();
$("avaaTxt").onclick = () => avaaPaikallinenTxt();
$("palautaHuone").onclick = () => palautaAlkuperainen();
$("kumoa").onclick = kumoa;
$("uudelleen").onclick = teeUudelleen;

async function kokeile() {
  if (!S.huone) return;
  const nappi = $("kokeile");
  nappi.disabled = true;
  tila("Rakennetaan kokeilu-ROMia (noin 20 sekuntia)…");
  const alku = Date.now();
  const ajastin = setInterval(() => tila(`Rakennetaan kokeilu-ROMia… ${Math.round((Date.now() - alku) / 1000)} s`), 1000);
  try {
    const omaPaikka = $("kAloitus").value === "oma" && V.aloitus;
    const d = await api("/api/kokeile", {
      nimi: S.huone.nimi, pohja: S.pohja, muutos: muutos(),
      paikka: omaPaikka ? [V.aloitus.x, V.aloitus.y] : null,
      jalustat: S.huone.tyyppi === "vali" ? $("kJalustat").checked : null,
      vihje: +$("kVihje").value,
    });
    if (d.ok) tila(`Snes9x avattu: ${S.huone.nimi} (${Math.round((Date.now() - alku) / 1000)} s). ROM: ${d.rom}`, "ok");
    else { tila("Kokeilu-ROMin rakennus epäonnistui", "virhe"); ilmoita("Kokeilu-ROMin rakennus epäonnistui:\n\n" + d.viesti, "virhe"); }
  } finally {
    clearInterval(ajastin);
    nappi.disabled = false;
  }
}
$("kokeile").onclick = kokeile;

$("tarkistaKaikki").onclick = async () => {
  tila("Tarkistetaan kaikki huoneet…");
  const d = await api("/api/tarkista_kaikki", {});
  const virheet = d.tulokset.filter((t) => !t.ok);
  tila(d.ok ? `Kaikki ${d.tulokset.length - 1} huonetta kääntyvät virheettä` : `${virheet.length} huonetta ei käänny`, d.ok ? "ok" : "virhe");
  if (!d.ok) ilmoita(virheet.map((t) => `${t.nimi}: ${t.viesti}`).join("\n"), "virhe");
};

// --- ROM selaimessa (staattinen tila) --------------------------------------------------------------------------------
function paivitaRomNapit() {
  const nappi = $("valitseRom");
  const poista = $("poistaRom");
  const kehote = $("romKehote");
  if (!staattinenTila) return;
  if (romData) {
    const lyhyt = romNimi.length > 24 ? romNimi.slice(0, 21) + "…" : romNimi;
    nappi.textContent = `ROM: ${lyhyt}`;
    nappi.classList.add("ok");
    nappi.title = `Ladattu ROM: ${romNimi}. Napsauta vaihtaaksesi ROMin.`;
    poista.hidden = false;
    kehote.hidden = true;
  } else {
    nappi.textContent = "Valitse ROM (.sfc)";
    nappi.classList.remove("ok");
    nappi.title = "Valitse alkuperäinen Super Metroid (.sfc) -ROM selaimessa (tiedostoa ei lähetetä palvelimelle)";
    poista.hidden = true;
    kehote.hidden = false;
  }
}

async function lataaRomBuffer(buffer, nimi = "Super Metroid.sfc", tallennaMuistiin = true) {
  const tulos = ROM.tarkistaRom(buffer, nimi);
  romData = tulos.data;
  romNimi = tulos.nimi;
  laatastoValimuisti.clear();
  if (tallennaMuistiin) await ROM.tallennaRomMuistiin(romData, romNimi);
  paivitaRomNapit();
  if (S.huone) await lataaLaatasto();
  tila(`ROM ladattu: ${romNimi}`, "ok");
}

async function kasitteleRomTiedosto(tiedosto) {
  try {
    await lataaRomBuffer(await tiedosto.arrayBuffer(), tiedosto.name, true);
  } catch (v) {
    tila("ROMin lataus epäonnistui", "virhe");
    await ilmoita("ROMia ei voitu lukea:\n\n" + v.message, "virhe");
  }
}

async function poistaRom() {
  romData = null;
  romNimi = "";
  laatasto = null;
  eiTyhjatLaatat = null;
  laatastoValimuisti.clear();
  await ROM.poistaRomMuistista();
  paivitaRomNapit();
  if (S.huone) await lataaLaatasto();
  tila("ROM poistettu selaimen muistista.");
}

function asetaPudotusKuuntelijat() {
  let syvyys = 0;
  const peite = $("pudotusPeite");
  window.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    syvyys++;
    peite.hidden = false;
  });
  window.addEventListener("dragover", (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
  });
  window.addEventListener("dragleave", () => {
    syvyys = Math.max(0, syvyys - 1);
    if (syvyys === 0) peite.hidden = true;
  });
  window.addEventListener("drop", async (e) => {
    e.preventDefault();
    syvyys = 0;
    peite.hidden = true;
    const tiedosto = e.dataTransfer?.files?.[0];
    if (!tiedosto) return;
    const nimi = tiedosto.name.toLowerCase();
    if (nimi.endsWith(".sfc") || nimi.endsWith(".smc")) {
      await kasitteleRomTiedosto(tiedosto);
    } else if (nimi.endsWith(".txt")) {
      await avaaTxtTiedosto(tiedosto, null);
    } else {
      tila("Pudota Super Metroid -ROM (.sfc/.smc) tai huonetiedosto (.txt).", "virhe");
    }
  });
}

async function aktivoiStaattinenTila() {
  staattinenTila = true;
  selainHakija = SAPI.luoSelainHakija("./huoneet/");
  $("kokeile").hidden = true;
  $("tarkistaKaikki").hidden = true;
  $("kokeiluOsa").hidden = true;
  $("staattinenInfo").hidden = false;
  $("lataaTxt").hidden = false;
  $("avaaTxt").hidden = false;
  $("romOhjain").hidden = false;
  $("tallenna").title = "Tallenna luonnos selaimeen tai avattuun tiedostoon (Ctrl+S)";

  const avaaRomValitsin = () => { $("romSyote").value = ""; $("romSyote").click(); };
  $("valitseRom").onclick = avaaRomValitsin;
  $("romKehoteNappi").onclick = avaaRomValitsin;
  $("poistaRom").onclick = poistaRom;
  $("romSyote").onchange = (e) => { const f = e.target.files?.[0]; if (f) kasitteleRomTiedosto(f); };
  $("txtSyote").onchange = (e) => { const f = e.target.files?.[0]; if (f) avaaTxtTiedosto(f, null); };
  asetaPudotusKuuntelijat();

  const muistista = await ROM.lataaRomMuistista();
  if (muistista) {
    try {
      const tulos = ROM.tarkistaRom(muistista.data, muistista.nimi);
      romData = tulos.data;
      romNimi = tulos.nimi;
    } catch {
      await ROM.poistaRomMuistista();
    }
  }
  paivitaRomNapit();
}

// --- huoneen lataus --------------------------------------------------------------------------------------------------
function lataaLaatasto() {
  if (staattinenTila) {
    if (!romData) {
      laatasto = null;
      eiTyhjatLaatat = null;
      if (!V.nayta.fysiikka && !fysiikkaAuto) {
        V.nayta.fysiikka = true;
        $("nFysiikka").checked = true;
        fysiikkaAuto = true;
      }
      paivitaRomNapit();
      paivitaKaikki(true); paivitaMerkkilista(); paivitaPalikkalista(); paivitaLeimalista(); paivitaAsetuslomake(); piirraLaatastoKangas();
      return Promise.resolve();
    }
    if (fysiikkaAuto) {
      fysiikkaAuto = false;
      V.nayta.fysiikka = false;
      $("nFysiikka").checked = false;
    }
    const n = laatastoNumero();
    const paletti = S.huone.paletti || {};
    const kopiot = S.huone.kopiot || {};
    const avain = JSON.stringify([n, Object.entries(paletti).sort(), Object.entries(kopiot).sort()]);
    try {
      if (!laatastoValimuisti.has(avain)) {
        laatastoValimuisti.set(avain, ROM.laatastoCanvas(romData, n, paletti, kopiot));
      }
      laatasto = laatastoValimuisti.get(avain);
      eiTyhjatLaatat = skannaaEiTyhjatLaatat(laatasto);
    } catch (v) {
      laatasto = null;
      eiTyhjatLaatat = null;
      tila("Laataston purku epäonnistui: " + v.message, "virhe");
    }
    paivitaKaikki(true); paivitaMerkkilista(); paivitaPalikkalista(); paivitaLeimalista(); paivitaAsetuslomake(); piirraLaatastoKangas();
    return Promise.resolve();
  }
  return new Promise((valmis) => {
    const kuva = new Image();
    kuva.onload = () => { laatasto = kuva; eiTyhjatLaatat = skannaaEiTyhjatLaatat(kuva); paivitaKaikki(true); paivitaMerkkilista(); paivitaPalikkalista(); paivitaLeimalista(); paivitaAsetuslomake(); valmis(); };
    kuva.onerror = () => { eiTyhjatLaatat = null; tila("Laataston kuvaa ei saatu", "virhe"); valmis(); };
    kuva.src = `./api/laatasto?n=${hex(laatastoNumero(), 2)}${S.huone.tyyli ? "&tyyli=" + encodeURIComponent(S.huone.tyyli) : ""}`;
  });
}

async function asetaHuone(h, tilaViesti = null) {
  S.huone = h; S.pohja = h.teksti;
  S.asetukset = h.asetukset.map((s) => s.slice());
  S.kartta = h.kartta.slice(); S.tausta = h.tausta ? h.tausta.slice() : null;
  S.leimaukset = h.leimaukset.map((l) => ({ ...l }));
  S.uudet = {}; S.historia = []; S.tulevat = []; S.muutettu = false; S.ratkaistu = null;
  V.aloitus = null; V.valittuLeimaus = -1; V.leimaNimi = null; V.hiiri = null; V.ulkonakoSana = null; V.poimitaanUlkonakoa = false;
  $("poimiUlkonako")?.classList.remove("paalla");
  $("kursori").textContent = "";
  $("muuttunut").hidden = true;
  paivitaMerkit(); paivitaKoko();
  const oletusMerkki = Object.entries(S.merkit)
    .filter(([m]) => m !== ".")
    .sort(([, a], [, b]) => etsiPrioriteetti(a.lahde) - etsiPrioriteetti(b.lahde))[0]?.[0] || ".";
  V.sivellin = { laji: "merkki", merkki: oletusMerkki };
  $("kJalustat").checked = !!Y.hae1(S.asetukset, "jalustat");
  $("kJalustat").disabled = h.tyyppi !== "vali";
  $("kVihje").disabled = h.tyyppi !== "vali";
  await lataaLaatasto();
  paivitaLeimauslista();
  sovitaNakyma();
  if (V.valilehti === "teksti") paivitaTeksti();
  tila(tilaViesti ?? `${h.nimi}: ${h.tarkistus.viesti}`, h.tarkistus.ok ? "" : "virhe");
}

async function avaaHuone(nimi) {
  if (S.muutettu && !confirm("Huoneessa on tallentamattomia muutoksia. Vaihdetaanko silti?")) {
    $("huonevalinta").value = S.huone.nimi;
    return;
  }
  tila(`Avataan ${nimi}…`);
  tiedostoKahva = null;
  omaTiedostoNimi = null;
  let h, onLuonnos = false;
  if (staattinenTila) {
    try {
      const luonnos = SAPI.haeLuonnos(nimi);
      onLuonnos = luonnos !== null;
      h = await SAPI.lueHuone(nimi, selainHakija, luonnos);
      $("palautaHuone").hidden = !onLuonnos;
    } catch (v) {
      tila(v.message, "virhe");
      return;
    }
  } else {
    h = await api(`./api/huone?nimi=${encodeURIComponent(nimi)}`);
    if (h._koodi !== 200) { tila(h.viesti, "virhe"); return; }
  }
  location.hash = nimi;
  $("huonevalinta").value = nimi;
  await asetaHuone(h, `${nimi}${onLuonnos ? " (selaimen luonnos)" : ""}: ${h.tarkistus.viesti}`);
}

async function tunnistaTilaJaHuoneet() {
  if (!window.SUPEREDIT_STAATTINEN) {
    try {
      const vastaus = await fetch("./api/huoneet");
      const tyyppi = vastaus.headers.get("content-type") || "";
      if (vastaus.ok && tyyppi.includes("application/json")) {
        const data = await vastaus.json();
        if (data && typeof data === "object" && Object.values(data).some(Array.isArray)) {
          return { staattinen: false, ryhmat: data };
        }
      }
    } catch { /* ei paikallista palvelinta -> staattinen tila */ }
  }
  await aktivoiStaattinenTila();
  return { staattinen: true, ryhmat: await SAPI.haeHuoneLista("./huoneet.json") };
}

async function kaynnista() {
  const { ryhmat } = await tunnistaTilaJaHuoneet();
  const valinta = $("huonevalinta");
  for (const [ryhma, nimet] of Object.entries(ryhmat)) {
    if (ryhma.startsWith("_") || !Array.isArray(nimet) || !nimet.length) continue;
    const g = document.createElement("optgroup"); g.label = ryhma;
    for (const n of nimet) { const o = document.createElement("option"); o.value = o.textContent = n; g.appendChild(o); }
    valinta.appendChild(g);
  }
  valinta.onchange = () => avaaHuone(valinta.value);
  const alku = decodeURIComponent(location.hash.slice(1)) || "vali_1";
  valinta.value = alku;
  valitseKerros("kartta"); valitseTyokalu("kyna"); valitseValilehti("merkit");
  await avaaHuone(valinta.value || "vali_1");
}

// Testejä varten: selaimen konsolista tai automaattitestistä
window.superedit = {
  S, V, avaaHuone, tallenna, lataaTxt, palautaAlkuperainen, lataaRomBuffer, poistaRom,
  muutos, kumoa, teeUudelleen, valitseKerros, valitseTyokalu, valitseValilehti, valitsePalikka, asetaUlkonako, piilotaKohta, sovitaNakyma, paivitaKaikki,
  onStaattinen: () => staattinenTila,
};
kaynnista();
