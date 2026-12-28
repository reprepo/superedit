// Superedit: editorin puhdas logiikka ilman käyttöliittymää. Sama kuin supermodin tyokalut/huoneet.py:n kääntäjässä,
// jotta editorin kuva vastaa pelin huonetta. Testit ajavat tämän Nodella (testit/test_ydin.mjs).

export const RUUTU = 16;                      // ruudun sivu laattoina
export const PEILI_X = 0x400, PEILI_Y = 0x800;
export const TYYPIT = {
  ilma: 0x0, rinne: 0x1, ovi: 0x9, piikki: 0xA, kiintea: 0x8, ammuttava: 0xC,
  ilmapiikki: 0x2, jatkeV: 0x5, jatkeP: 0xD, pommitettava: 0xF, murtuva: 0xB, tartunta: 0xE,
};
export const TYYPPINIMET = Object.fromEntries(Object.entries(TYYPIT).map(([k, v]) => [v, k]));
// Fysiikkanäkymän värit ja selitteet tyypin numeron mukaan
export const TYYPPIVARIT = {
  0x0: ["rgba(0,0,0,0)", "ilma"], 0x1: ["#3fa7ff", "rinne"], 0x2: ["#ff7ad9", "ilmapiikki"], 0x3: ["#888", "tyyppi 3"],
  0x4: ["#888", "tyyppi 4"], 0x5: ["#9b8cff", "jatke pysty"], 0x6: ["#888", "tyyppi 6"], 0x7: ["#888", "tyyppi 7"],
  0x8: ["#d8d8d8", "kiinteä"], 0x9: ["#2a6cff", "ovi"], 0xA: ["#ff2020", "piikki"], 0xB: ["#ffb02e", "murtuva"],
  0xC: ["#36e05a", "ammuttava"], 0xD: ["#6f5cff", "jatke vaaka"], 0xE: ["#c46cff", "tartunta"], 0xF: ["#ffe23a", "pommitettava"],
};
// Merkit, joita editori antaa uusille laatoille. '#' aloittaa kommentin eikä käy merkiksi, välilyönti erottaa sanat.
export const MERKKIVARASTO = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
  ..."!\"$%&'()*+-/:;<=>?@\\^_`{|}~",
  ..."ÄÖÅäöåÀÁÂÃÈÉÊËÌÍÎÏÑÒÓÔÕØÙÚÛÜÝàáâãèéêëìíîïñòóôõøùúûüýÿÆæÇçÐðÞþß¡¿£¥§µ¶¤¢©®°±²³¹¼½¾×÷"];

export function tyyppi(sana) { return (sana >> 12) & 0xF; }
export function laattaNumero(sana) { return sana & 0x3FF; }

export function muotoileLaatta(sana) {
  return (sana & 0x3FF).toString(16).toUpperCase() + (sana & PEILI_X ? "h" : "") + (sana & PEILI_Y ? "v" : "");
}

// ruudut = [[sana, bts], ...] (samaa tyyppiä ja BTS:ää) -> merkin määritelmä tiedostoon, esim. "13C|13Ch kiintea 02"
export function muotoileMerkki(ruudut) {
  const [sana, bts] = ruudut[0];
  const t = tyyppi(sana);
  let teksti = ruudut.map(([s]) => muotoileLaatta(s)).join("|");
  if (t !== 0 || bts) teksti += " " + (TYYPPINIMET[t] ?? "ilma");
  if (bts) teksti += " " + bts.toString(16).toUpperCase().padStart(2, "0");
  return teksti;
}

export function teeSana(laatta, h, v, tyyppiNro) {
  return (laatta & 0x3FF) | (h ? PEILI_X : 0) | (v ? PEILI_Y : 0) | ((tyyppiNro & 0xF) << 12);
}

// Peilaus kuten huoneet._peilaa: rinteen BTS kääntyy mukana (bitti 40 vaaka, 80 pysty).
export function peilaaRuutu([sana, bts], h, v) {
  if (h) { sana ^= PEILI_X; if (tyyppi(sana) === TYYPIT.rinne) bts ^= 0x40; }
  if (v) { sana ^= PEILI_Y; if (tyyppi(sana) === TYYPIT.rinne) bts ^= 0x80; }
  return [sana, bts];
}

export function vuoro(ruudut, x, y) { return ruudut[(x + 2 * y) % ruudut.length]; }

export function samatRuudut(a, b, vainLaatta = false) {
  if (a.length !== b.length) return false;
  return a.every(([s, t], k) => vainLaatta ? (s & 0xFFF) === (b[k][0] & 0xFFF) : s === b[k][0] && t === b[k][1]);
}

export function vapaaMerkki(kaytossa) {
  for (const m of MERKKIVARASTO) if (!kaytossa.has(m)) return m;
  for (let k = 0x100; k < 0x2000; k++) {
    const m = String.fromCodePoint(k);
    if (!kaytossa.has(m) && /\p{L}/u.test(m)) return m;
  }
  throw new Error("Vapaita merkkejä ei ole");
}

// --- asetukset: lista sanalistoja tiedoston järjestyksessä ---------------------------------------------------------
export function hae(asetukset, avain) { return asetukset.filter((s) => s[0] === avain); }
export function hae1(asetukset, avain) { return asetukset.find((s) => s[0] === avain) || null; }

// Korvaa avaimen ensimmäisen rivin (tai lisää loppuun). sanat = null poistaa sen.
export function aseta(asetukset, avain, sanat, ehto = null) {
  const k = asetukset.findIndex((s) => s[0] === avain && (!ehto || ehto(s)));
  const uusi = sanat ? [avain, ...sanat.map(String)] : null;
  const tulos = asetukset.slice();
  if (k >= 0) { if (uusi) tulos[k] = uusi; else tulos.splice(k, 1); }
  else if (uusi) {
    // Uusi rivi samanlaisten perään, muuten loppuun
    let viim = -1;
    tulos.forEach((s, i) => { if (s[0] === avain) viim = i; });
    if (viim >= 0) tulos.splice(viim + 1, 0, uusi); else tulos.push(uusi);
  }
  return tulos;
}

export function koko(asetukset) {
  const k = hae1(asetukset, "koko");
  return k ? [parseInt(k[1], 10), parseInt(k[2], 10)] : [1, 1];
}

export function ovet(asetukset) {
  return hae(asetukset, "ovi").filter((s) => s.length === 4).map((s) => ({ puoli: s[1], rivi: parseInt(s[2], 10), numero: parseInt(s[3], 10) }));
}

// --- huoneen ratkaisu: jokaisen laatan sana ja BTS kuten pelissä ------------------------------------------------------
// Ovi kuten huoneet._piirra_ovi
export function piirraOvi(etu, leveys, puoli, rivi, numero) {
  const vasen = puoli === "vasen";
  const peili = vasen ? PEILI_X : 0;
  const reuna = vasen ? 0 : leveys - 1, luukku = vasen ? 1 : leveys - 2;
  const karmit = [0x040, 0x060, 0x060 | PEILI_Y, 0x040 | PEILI_Y];
  const luukut = [0x00C, 0x02C, 0x02C | PEILI_Y, 0x00C | PEILI_Y];
  for (let k = 0; k < 4; k++) {
    const y = rivi + k;
    etu[y * leveys + reuna] = [karmit[k] | peili | (TYYPIT.ovi << 12), numero];
    const [t, bts] = k === 0 ? [TYYPIT.ammuttava, vasen ? 0x41 : 0x40] : [TYYPIT.jatkeP, 0x100 - k];
    etu[y * leveys + luukku] = [luukut[k] | peili | (t << 12), bts];
  }
}

// tila: { leveys, korkeus (laattoina), merkit: {m: {ruudut}}, kartta: [rivit], tausta: [rivit] | null,
//         leimaukset: [{kerros, x, y, nimi, h}], leimat: {nimi: {rivit}}, ovet: [{puoli, rivi, numero}], umpinainen: bool }
// Palauttaa { etu, tau (taulukot [sana, bts] | null = tuntematon merkki), virheet }.
export function ratkaise(tila) {
  const { leveys, korkeus, merkit } = tila;
  const virheet = [];
  const ruudukko = (rivit) => {
    const tulos = new Array(leveys * korkeus).fill(null);
    for (let y = 0; y < korkeus; y++) {
      const rivi = rivit[y] ? [...rivit[y]] : [];
      for (let x = 0; x < leveys; x++) {
        const m = merkit[rivi[x]];
        tulos[y * leveys + x] = m ? vuoro(m.ruudut, x, y) : null;
      }
    }
    return tulos;
  };
  const etu = ruudukko(tila.kartta);
  const tau = tila.tausta ? ruudukko(tila.tausta) : null;
  const umpinainen = tila.umpinainen && tau && merkit[","] ? merkit[","].ruudut[0] : null;
  for (const l of tila.leimaukset || []) {
    const leima = tila.leimat[l.nimi];
    const kohde = l.kerros === "tausta" ? tau : etu;
    if (!leima || !kohde) { virheet.push(`Leimaa '${l.nimi}' tai taustaa ei ole`); continue; }
    leima.rivit.forEach((lr, dy) => {
      const rivi = l.h ? lr.slice().reverse().map((r) => r && peilaaRuutu(r, true, false)) : lr;
      rivi.forEach((ruutu, dx) => {
        if (!ruutu) return;
        const x = l.x + dx, y = l.y + dy;
        if (x < 0 || y < 0 || x >= leveys || y >= korkeus) { virheet.push(`Leima '${l.nimi}' menee kartan yli`); return; }
        kohde[y * leveys + x] = ruutu;
        if (umpinainen && l.kerros !== "tausta" && tyyppi(ruutu[0]) === TYYPIT.kiintea) tau[y * leveys + x] = umpinainen;
      });
    });
  }
  for (const o of tila.ovet || []) {
    if (o.rivi < 0 || o.rivi > korkeus - 4) { virheet.push(`Ovi rivillä ${o.rivi} ei mahdu huoneeseen`); continue; }
    piirraOvi(etu, leveys, o.puoli, o.rivi, o.numero);
  }
  return { etu, tau, virheet };
}

// --- muokkaus ---------------------------------------------------------------------------------------------------------
export function asetaMerkki(rivit, x, y, merkki) {
  const rivi = [...rivit[y]];
  if (rivi[x] === merkki) return false;
  rivi[x] = merkki;
  rivit[y] = rivi.join("");
  return true;
}

export function merkkiKohdassa(rivit, x, y) { return [...(rivit[y] || "")][x]; }

// Tulvatäyttö neljään suuntaan. Muuttaa rivejä paikallaan, palauttaa muutettujen määrän.
export function tayta(rivit, x0, y0, merkki) {
  const ruudut = rivit.map((r) => [...r]);
  const korkeus = ruudut.length, leveys = ruudut[0]?.length || 0;
  const vanha = ruudut[y0]?.[x0];
  if (vanha === undefined || vanha === merkki) return 0;
  const pino = [[x0, y0]];
  let maara = 0;
  while (pino.length) {
    const [x, y] = pino.pop();
    if (x < 0 || y < 0 || x >= leveys || y >= korkeus || ruudut[y][x] !== vanha) continue;
    ruudut[y][x] = merkki;
    maara++;
    pino.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  ruudut.forEach((r, y) => { rivit[y] = r.join(""); });
  return maara;
}

export function suorakulmio(rivit, x0, y0, x1, y1, merkki) {
  const [xa, xb] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ya, yb] = [Math.min(y0, y1), Math.max(y0, y1)];
  for (let y = Math.max(0, ya); y <= Math.min(rivit.length - 1, yb); y++) {
    const r = [...rivit[y]];
    for (let x = Math.max(0, xa); x <= Math.min(r.length - 1, xb); x++) r[x] = merkki;
    rivit[y] = r.join("");
  }
}

// Ruudukon koon muutos: uudet laatat täytetään merkillä, ylimääräiset leikataan pois.
export function muutaKoko(rivit, leveys, korkeus, taytto) {
  const tulos = [];
  for (let y = 0; y < korkeus; y++) {
    const r = [...(rivit[y] || "")].slice(0, leveys);
    while (r.length < leveys) r.push(taytto);
    tulos.push(r.join(""));
  }
  return tulos;
}

// Leiman koko laattoina
export function leimanKoko(leima) {
  return [Math.max(0, ...leima.rivit.map((r) => r.length)), leima.rivit.length];
}

// --- välihuoneen tarkistukset (samat säännöt kuin huoneet.py:n vali_tiedot ja varjon_paikka) -------------------------
export function onIlmaa(etu, leveys, x, y) {
  const r = etu[y * leveys + x];
  return !!r && tyyppi(r[0]) === TYYPIT.ilma;
}

export function varjoKelpaa(etu, leveys, korkeus, x, y) {
  if (x === 0 && y === 0) return true;
  if (!(x > 0 && x < leveys - 1 && y >= 3 && y < korkeus)) return false;
  const lattia = etu[y * leveys + x];
  if (!lattia || tyyppi(lattia[0]) !== TYYPIT.kiintea) return false;
  return [1, 2, 3].every((k) => { const r = etu[(y - k) * leveys + x]; return r && tyyppi(r[0]) === 0; });
}
