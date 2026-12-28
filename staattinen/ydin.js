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

// Super Metroidin erikois- ja hajoavat palikat: CRE-laatat bank_84.asm:stä ja BTS-arvot bank_94.asm:stä.
export const ERIKOISPALIKAT = [
  // Hajoavat palikat
  { id: "ammuttava_pal", ryhma: "Hajoavat", nimi: "Ammuttava (palautuva)", lyhyt: "S", laatta: 0x052, tyyppi: "ammuttava", bts: 0x00, vari: "#36e05a", hajoava: true },
  { id: "ammuttava_pys", ryhma: "Hajoavat", nimi: "Ammuttava (pysyvä)", lyhyt: "S!", laatta: 0x052, tyyppi: "ammuttava", bts: 0x04, vari: "#1cb842", hajoava: true },
  { id: "pommi_pal", ryhma: "Hajoavat", nimi: "Pommitettava (palautuva)", lyhyt: "B", laatta: 0x058, tyyppi: "pommitettava", bts: 0x00, vari: "#ffe23a", hajoava: true },
  { id: "pommi_pys", ryhma: "Hajoavat", nimi: "Pommitettava (pysyvä)", lyhyt: "B!", laatta: 0x058, tyyppi: "pommitettava", bts: 0x04, vari: "#d4b106", hajoava: true },
  { id: "super_pal", ryhma: "Hajoavat", nimi: "Super Missile (palautuva)", lyhyt: "SM", laatta: 0x09F, tyyppi: "ammuttava", bts: 0x0A, vari: "#00e5a8", hajoava: true },
  { id: "super_pys", ryhma: "Hajoavat", nimi: "Super Missile (pysyvä)", lyhyt: "SM!", laatta: 0x09F, tyyppi: "ammuttava", bts: 0x0B, vari: "#00b383", hajoava: true },
  { id: "powerbomb_pal", ryhma: "Hajoavat", nimi: "Power Bomb (palautuva)", lyhyt: "PB", laatta: 0x057, tyyppi: "ammuttava", bts: 0x08, vari: "#ff9f1c", hajoava: true },
  { id: "powerbomb_pys", ryhma: "Hajoavat", nimi: "Power Bomb (pysyvä)", lyhyt: "PB!", laatta: 0x057, tyyppi: "ammuttava", bts: 0x09, vari: "#d97706", hajoava: true },
  { id: "speed_pal", ryhma: "Hajoavat", nimi: "Speed Booster (palautuva)", lyhyt: "SB", laatta: 0x0B6, tyyppi: "murtuva", bts: 0x0E, vari: "#ff5992", hajoava: true },
  { id: "speed_pys", ryhma: "Hajoavat", nimi: "Speed Booster (pysyvä)", lyhyt: "SB!", laatta: 0x0B6, tyyppi: "murtuva", bts: 0x0F, vari: "#d6336c", hajoava: true },
  { id: "murtuva_pal", ryhma: "Hajoavat", nimi: "Murtuva / crumble (palautuva)", lyhyt: "C", laatta: 0x0BC, tyyppi: "murtuva", bts: 0x00, vari: "#ffb02e", hajoava: true },
  { id: "murtuva_pys", ryhma: "Hajoavat", nimi: "Murtuva / crumble (pysyvä)", lyhyt: "C!", laatta: 0x0BC, tyyppi: "murtuva", bts: 0x04, vari: "#c97a16", hajoava: true },
  // Tartunta (Grapple)
  { id: "grapple_kiintea", ryhma: "Tartunta (Grapple)", nimi: "Grapple (kiinteä)", lyhyt: "G", laatta: 0x09B, tyyppi: "tartunta", bts: 0x00, vari: "#c46cff", hajoava: true },
  { id: "grapple_pal", ryhma: "Tartunta (Grapple)", nimi: "Grapple (hajoava, palautuva)", lyhyt: "G~", laatta: 0x0B7, tyyppi: "tartunta", bts: 0x01, vari: "#d896ff", hajoava: true },
  { id: "grapple_pys", ryhma: "Tartunta (Grapple)", nimi: "Grapple (hajoava, pysyvä)", lyhyt: "G!", laatta: 0x0B7, tyyppi: "tartunta", bts: 0x02, vari: "#9d4edd", hajoava: true },
  // Vaarat
  { id: "piikki_ylos", ryhma: "Vaarat", nimi: "Piikki (ylös)", lyhyt: "^", laatta: 0x056, tyyppi: "piikki", bts: 0x00, vari: "#ff2020", hajoava: false },
  { id: "piikki_alas", ryhma: "Vaarat", nimi: "Piikki (alas)", lyhyt: "v", laatta: 0x056, v: true, tyyppi: "piikki", bts: 0x00, vari: "#ff2020", hajoava: false },
  { id: "piikki_vasen", ryhma: "Vaarat", nimi: "Piikki (vasen)", lyhyt: "<", laatta: 0x09C, tyyppi: "piikki", bts: 0x00, vari: "#ff2020", hajoava: false },
  { id: "piikki_oikea", ryhma: "Vaarat", nimi: "Piikki (oikea)", lyhyt: ">", laatta: 0x09C, h: true, tyyppi: "piikki", bts: 0x00, vari: "#ff2020", hajoava: false },
  // Yleisimmät rinteet (bank_94.asm: SlopeDefinitions_SlopeTopXOffsetByYPixel)
  { id: "rinne_45_nouseva", ryhma: "Rinteet", nimi: "Rinne 45° nouseva /", lyhyt: "/", laatta: 0x0FF, tyyppi: "rinne", bts: 0x12, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_45_laskeva", ryhma: "Rinteet", nimi: "Rinne 45° laskeva \\", lyhyt: "\\", laatta: 0x0FF, h: true, tyyppi: "rinne", bts: 0x52, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_katto_oikea", ryhma: "Rinteet", nimi: "Kattorinne 45° \\", lyhyt: "k\\", laatta: 0x0FF, v: true, tyyppi: "rinne", bts: 0x92, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_katto_vasen", ryhma: "Rinteet", nimi: "Kattorinne 45° /", lyhyt: "k/", laatta: 0x0FF, h: true, v: true, tyyppi: "rinne", bts: 0xD2, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_loiva_ala", ryhma: "Rinteet", nimi: "Loiva 2:1 nouseva (ala)", lyhyt: "/1", laatta: 0x0FF, tyyppi: "rinne", bts: 0x16, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_loiva_yla", ryhma: "Rinteet", nimi: "Loiva 2:1 nouseva (ylä)", lyhyt: "/2", laatta: 0x0FF, tyyppi: "rinne", bts: 0x17, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_loiva_lask_yla", ryhma: "Rinteet", nimi: "Loiva 2:1 laskeva (ylä)", lyhyt: "\\2", laatta: 0x0FF, h: true, tyyppi: "rinne", bts: 0x57, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_loiva_lask_ala", ryhma: "Rinteet", nimi: "Loiva 2:1 laskeva (ala)", lyhyt: "\\1", laatta: 0x0FF, h: true, tyyppi: "rinne", bts: 0x56, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_puoli_ala", ryhma: "Rinteet", nimi: "Puolikorkea taso (ala)", lyhyt: "_", laatta: 0x0FF, tyyppi: "rinne", bts: 0x07, vari: "#3fa7ff", hajoava: false },
  { id: "rinne_puoli_yla", ryhma: "Rinteet", nimi: "Puolikorkea katto (ylä)", lyhyt: "¯", laatta: 0x0FF, v: true, tyyppi: "rinne", bts: 0x87, vari: "#3fa7ff", hajoava: false },
];

export const ERIKOISPALIKKA = Object.fromEntries(ERIKOISPALIKAT.map((p) => [p.id, p]));
// CRE-laatat, jotka kertovat pelaajalle jo ulkonäöltään palikan olevan hajoava / tartunta.
const CRE_ERIKOISLAATAT = new Set([0x52, 0x57, 0x58, 0x96, 0x97, 0x98, 0x99, 0x9A, 0x9B, 0x9F, 0xB6, 0xB7, 0xB8, 0xB9, 0xBA, 0xBC]);

// Tunnistaa ruudun (sana, bts) erikoispalikan: { lyhyt, nimi, vari, hajoava, piilotettu } tai null.
export function tunnistaErikoispalikka(sana, bts = 0) {
  if (sana === null || sana === undefined) return null;
  const t = tyyppi(sana), b = bts & 0xFF, n = laattaNumero(sana);
  const piilotettu = (onHajoava) => onHajoava && !CRE_ERIKOISLAATAT.has(n);
  if (t === TYYPIT.ammuttava) {
    if (b >= 0x40 && b <= 0x43) return null; // oven sininen luukku
    if (b <= 0x03) return { lyhyt: "S", nimi: "Ammuttava (palautuva)", vari: "#36e05a", hajoava: true, piilotettu: piilotettu(true) };
    if (b <= 0x07) return { lyhyt: "S!", nimi: "Ammuttava (pysyvä)", vari: "#1cb842", hajoava: true, piilotettu: piilotettu(true) };
    if (b === 0x08) return { lyhyt: "PB", nimi: "Power Bomb (palautuva)", vari: "#ff9f1c", hajoava: true, piilotettu: piilotettu(true) };
    if (b === 0x09) return { lyhyt: "PB!", nimi: "Power Bomb (pysyvä)", vari: "#d97706", hajoava: true, piilotettu: piilotettu(true) };
    if (b === 0x0A) return { lyhyt: "SM", nimi: "Super Missile (palautuva)", vari: "#00e5a8", hajoava: true, piilotettu: piilotettu(true) };
    if (b === 0x0B) return { lyhyt: "SM!", nimi: "Super Missile (pysyvä)", vari: "#00b383", hajoava: true, piilotettu: piilotettu(true) };
    return { lyhyt: "S?", nimi: `Ammuttava (BTS ${b.toString(16).toUpperCase().padStart(2, "0")})`, vari: "#36e05a", hajoava: true, piilotettu: piilotettu(true) };
  }
  if (t === TYYPIT.pommitettava) {
    if (b <= 0x03) return { lyhyt: "B", nimi: "Pommitettava (palautuva)", vari: "#ffe23a", hajoava: true, piilotettu: piilotettu(true) };
    if (b <= 0x07) return { lyhyt: "B!", nimi: "Pommitettava (pysyvä)", vari: "#d4b106", hajoava: true, piilotettu: piilotettu(true) };
    return { lyhyt: "B?", nimi: `Pommitettava (BTS ${b.toString(16).toUpperCase().padStart(2, "0")})`, vari: "#ffe23a", hajoava: true, piilotettu: piilotettu(true) };
  }
  if (t === TYYPIT.murtuva) {
    if (b <= 0x03) return { lyhyt: "C", nimi: "Murtuva / crumble (palautuva)", vari: "#ffb02e", hajoava: true, piilotettu: piilotettu(true) };
    if (b <= 0x07) return { lyhyt: "C!", nimi: "Murtuva / crumble (pysyvä)", vari: "#c97a16", hajoava: true, piilotettu: piilotettu(true) };
    if (b === 0x0E || b === 0x82 || b === 0x84) return { lyhyt: "SB", nimi: "Speed Booster (palautuva)", vari: "#ff5992", hajoava: true, piilotettu: piilotettu(true) };
    if (b === 0x0F || b === 0x83 || b === 0x85) return { lyhyt: "SB!", nimi: "Speed Booster (pysyvä)", vari: "#d6336c", hajoava: true, piilotettu: piilotettu(true) };
    return { lyhyt: "M?", nimi: `Erikoispalikka (BTS ${b.toString(16).toUpperCase().padStart(2, "0")})`, vari: "#ffb02e", hajoava: true, piilotettu: piilotettu(true) };
  }
  if (t === TYYPIT.tartunta) {
    if (b === 0x00 || b === 0x03) return { lyhyt: "G", nimi: "Grapple (kiinteä)", vari: "#c46cff", hajoava: true, piilotettu: piilotettu(true) };
    if (b === 0x01) return { lyhyt: "G~", nimi: "Grapple (hajoava, palautuva)", vari: "#d896ff", hajoava: true, piilotettu: piilotettu(true) };
    if (b === 0x02) return { lyhyt: "G!", nimi: "Grapple (hajoava, pysyvä)", vari: "#9d4edd", hajoava: true, piilotettu: piilotettu(true) };
    return { lyhyt: "G?", nimi: `Grapple (BTS ${b.toString(16).toUpperCase().padStart(2, "0")})`, vari: "#c46cff", hajoava: true, piilotettu: piilotettu(true) };
  }
  if (t === TYYPIT.piikki) {
    let lyhyt = "^";
    if (n === 0x56 && (sana & PEILI_Y)) lyhyt = "v";
    else if (n === 0x9C) lyhyt = (sana & PEILI_X) ? ">" : "<";
    return { lyhyt, nimi: "Piikki", vari: "#ff2020", hajoava: false, piilotettu: false };
  }
  if (t === TYYPIT.rinne) {
    const osuma = ERIKOISPALIKAT.find((p) => p.tyyppi === "rinne" && p.bts === b);
    return { lyhyt: osuma ? osuma.lyhyt : "/", nimi: osuma ? osuma.nimi : `Rinne (BTS ${b.toString(16).toUpperCase().padStart(2, "0")})`, vari: "#3fa7ff", hajoava: false, piilotettu: false };
  }
  return null;
}

export function onPiilotettuPalikka(sana, bts = 0) {
  return !!tunnistaErikoispalikka(sana, bts)?.piilotettu;
}

// Luo [sana, bts]-parin erikoispalikasta. Jos ulkonakoSana on annettu (numero), käytetään sen 12-bittistä grafiikkaa + peilausta.
export function erikoispalikkaRuutu(palikka, ulkonakoSana = null) {
  const t = TYYPIT[palikka.tyyppi];
  if (ulkonakoSana !== null && ulkonakoSana !== undefined) {
    return [(ulkonakoSana & 0xFFF) | (t << 12), palikka.bts & 0xFF];
  }
  return [teeSana(palikka.laatta, !!palikka.h, !!palikka.v, t), palikka.bts & 0xFF];
}

// Piilottaa erikoispalikan olemassa olevan ruudun grafiikan alle (säilyttäen laatan ja H/V-peilauksen).
// Palauttaa null, jos ruutu on tyhjä ilma (FF) tai ovi, jotta seinien maalaaminen ei muuta ilmaa näkymättömiksi seiniksi.
export function piilotaRuutuun(nykyinenRuutu, palikka) {
  if (!nykyinenRuutu) return null;
  const [sana, bts] = nykyinenRuutu;
  const t = tyyppi(sana);
  if (t === TYYPIT.ovi) return null;
  if (t === TYYPIT.ammuttava && (bts & 0xFF) >= 0x40 && (bts & 0xFF) <= 0x43) return null;
  if (t === TYYPIT.ilma && laattaNumero(sana) === 0xFF) return null;
  return erikoispalikkaRuutu(palikka, sana);
}

// Rinteen kulmapisteet yksikköneliössä [0..1]×[0..1] fysiikkanäkymän ja palikkakuvakkeen piirtoon.
export function rinnePolygoni(bts) {
  const muoto = bts & 0x1F, h = !!(bts & 0x40), v = !!(bts & 0x80);
  let pisteet;
  if (muoto === 0x07) pisteet = [[0, 0.5], [1, 0.5], [1, 1], [0, 1]];
  else if (muoto === 0x16) pisteet = [[0, 1], [1, 0.5], [1, 1]];
  else if (muoto === 0x17) pisteet = [[0, 0.5], [1, 0], [1, 1], [0, 1]];
  else if (muoto === 0x14) pisteet = [[0.5, 1], [1, 0.5], [1, 1]];
  else if (muoto === 0x15) pisteet = [[0, 0.5], [0.5, 0], [1, 0], [1, 1], [0, 1]];
  else pisteet = [[0, 1], [1, 0], [1, 1]];
  return pisteet.map(([x, y]) => [h ? 1 - x : x, v ? 1 - y : y]);
}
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
