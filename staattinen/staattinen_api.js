// Superedit: staattisen GitHub Pages -tilan huoneluku, perintä, .txt-tallennus, tarkistus ja luonnokset.
// Portattu tiedostoista editori/malli.py ja supermod/tyokalut/huoneet.py.
// Toimii sekä selaimessa että Nodessa (testit).
import * as Y from "./ydin.js";

export const OSIOT = new Set(["merkit", "leimat", "kartta", "tausta", "leimaukset", "paletti", "kopiot"]);
export const LAATASTOJA = 0x1D;
export const OVIA = 0x80;
export const ENIMMAISLAATAT = 0x6400 / 2;     // 50 ruutua
export const VIHJEPAIKKOJA = 3;
const VALI_ASETUKSET = new Set(["jalustat", "pylvas", "vihje", "viesti", "valo", "musiikki", "tehoste", "fx", "varjo"]);
const LISAT = new Set([...VALI_ASETUKSET, "alku", "lahto", "maali", "plm", "energia", "esineet", "paluu", "vesi", "laava", "kuuma", "vihollinen", "pomo"]);
const NIMI_RE = /^[A-Za-z0-9_]+(\/[A-Za-z0-9_]+)?$/;
const LUONNOS_ETULIITE = "superedit:luonnos:";

export class Karttavirhe extends Error {}

// --- apufunktiot -----------------------------------------------------------------------------------------------------
function jaaSanat(rivi) {
  const s = rivi.trim();
  return s ? s.split(/\s+/) : [];
}

function normalisoiRivit(teksti) {
  return teksti.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function luku(teksti, missa) {
  if (!/^[0-9A-Fa-f]+$/.test(teksti)) throw new Karttavirhe(`${missa}: '${teksti}' ei ole heksaluku`);
  return parseInt(teksti, 16);
}

function kymmenluku(teksti, missa) {
  if (!/^-?[0-9]+$/.test(teksti)) throw new Karttavirhe(`${missa}: '${teksti}' ei ole kokonaisluku`);
  return parseInt(teksti, 10);
}

export function lueLaatta(teksti, missa) {
  const ydin = teksti.replace(/[hv]+$/, "");
  const peilit = teksti.slice(ydin.length);
  const numero = luku(ydin, missa);
  if (numero > 0x3FF) throw new Karttavirhe(`${missa}: laatta ${teksti} on yli 3FF`);
  return numero | (peilit.includes("h") ? Y.PEILI_X : 0) | (peilit.includes("v") ? Y.PEILI_Y : 0);
}

export function lueRuutu(sanat, missa) {
  if (!sanat.length || sanat.length > 3) throw new Karttavirhe(`${missa}: odotettiin 'laatta [tyyppi [BTS]]'`);
  const tyyppiNimi = sanat.length > 1 ? sanat[1] : "ilma";
  if (!(tyyppiNimi in Y.TYYPIT)) throw new Karttavirhe(`${missa}: tuntematon tyyppi '${tyyppiNimi}'`);
  const bts = sanat.length > 2 ? luku(sanat[2], missa) : 0;
  if (bts > 0xFF) throw new Karttavirhe(`${missa}: BTS on yli FF`);
  return [lueLaatta(sanat[0], missa) | (Y.TYYPIT[tyyppiNimi] << 12), bts];
}

export function lueMerkki(sanat, missa) {
  if (!sanat.length) throw new Karttavirhe(`${missa}: merkiltä puuttuu laatta`);
  return sanat[0].split("|").map((laatta) => lueRuutu([laatta, ...sanat.slice(1)], missa));
}

export function lueVarit(sanat, missa) {
  if (sanat.length < 3) throw new Karttavirhe(`${missa}: odotettiin 'paletti väri RRGGBB...'`);
  const paletti = kymmenluku(sanat[0], missa);
  const eka = kymmenluku(sanat[1], missa);
  if (!(paletti >= 0 && paletti <= 7 && eka >= 0 && eka + sanat.length - 2 <= 16)) {
    throw new Karttavirhe(`${missa}: paletit ovat 0-7 ja värit 0-15`);
  }
  const varit = {};
  for (let n = 0; n < sanat.length - 2; n++) {
    const teksti = sanat[2 + n];
    if (teksti.length !== 6) throw new Karttavirhe(`${missa}: väri '${teksti}' ei ole muotoa RRGGBB`);
    const rgb = luku(teksti, missa);
    const r = ((rgb >> 16) & 0xFF) >> 3;
    const g = ((rgb >> 8) & 0xFF) >> 3;
    const b = (rgb & 0xFF) >> 3;
    varit[paletti * 16 + eka + n] = r | (g << 5) | (b << 10);
  }
  return varit;
}

export function lueKopio(sanat, missa) {
  if ((sanat.length !== 3 && sanat.length !== 4) || (sanat.length === 4 && sanat[3] !== "takana" && sanat[3] !== "edessa")) {
    throw new Karttavirhe(`${missa}: odotettiin 'laatta lähde paletti [takana|edessa]'`);
  }
  const uusi = luku(sanat[0], missa);
  const lahde = luku(sanat[1], missa);
  if (Math.max(uusi, lahde) > 0x3FF) throw new Karttavirhe(`${missa}: laatta on yli 3FF`);
  let pois = 0, lisaa = 0;
  if (sanat[2] !== "-") {
    const paletti = kymmenluku(sanat[2], missa);
    if (!(paletti >= 0 && paletti <= 7)) throw new Karttavirhe(`${missa}: paletit ovat 0-7`);
    pois = 0x1C00;
    lisaa = paletti << 10;
  }
  if (sanat.length === 4) {
    pois |= 0x2000;
    lisaa |= sanat[3] === "edessa" ? 0x2000 : 0;
  }
  return [uusi, [lahde, pois, lisaa]];
}

// --- tekstin osat (kuten editori/malli.py) ---------------------------------------------------------------------------
function otsikko(rivi) {
  const loppu = rivi.trimEnd();
  return rivi.startsWith("[") && loppu.endsWith("]") ? loppu.slice(1, -1) : null;
}

export function jaa(teksti) {
  const loppurivi = teksti.endsWith("\n");
  const rivit = teksti.split("\n");
  if (loppurivi) rivit.pop();
  const alku = [], osiot = [];
  let osio = "asetukset";
  for (const rivi of rivit) {
    const nimi = otsikko(rivi);
    if (OSIOT.has(nimi) || (nimi !== null && osio !== "kartta" && osio !== "tausta")) {
      osio = nimi;
      osiot.push([nimi, []]);
    } else if (osiot.length) {
      osiot[osiot.length - 1][1].push(rivi);
    } else {
      alku.push(rivi);
    }
  }
  return [alku, osiot, loppurivi];
}

export function yhdista(alku, osiot, loppurivi = true) {
  const rivit = [...alku];
  for (const [nimi, sisalto] of osiot) {
    rivit.push(`[${nimi}]`);
    rivit.push(...sisalto);
  }
  return rivit.join("\n") + (loppurivi ? "\n" : "");
}

function merkitsevat(rivit) {
  return rivit.filter((r) => r.trim() && !r.trimStart().startsWith("#"));
}

function ruudukko(rivit) {
  return rivit.filter((r) => r.length > 0);
}

// --- huoneen luku ja perintä -----------------------------------------------------------------------------------------
function lueMerkkiRivi(rivi, missa, virheet) {
  const sanat = jaaSanat(rivi);
  try {
    if ([...sanat[0]].length !== 1) throw new Karttavirhe(`${missa}: merkin pitää olla yksi merkki`);
    return [sanat[0], { ruudut: lueMerkki(sanat.slice(1), missa), teksti: sanat.slice(1).join(" ") }];
  } catch (v) {
    virheet.push(v.message);
    return [null, null];
  }
}

function lueLeimat(rivit, missa, virheet) {
  const leimat = {};
  let leima = null;
  for (const rivi of merkitsevat(rivit)) {
    const sanat = jaaSanat(rivi);
    if (sanat.length === 1 && sanat[0].endsWith(":")) {
      leima = leimat[sanat[0].slice(0, -1)] = [];
    } else if (leima !== null) {
      try {
        leima.push(sanat.map((s) => (s === "." ? null : lueRuutu(s.split("/"), missa))));
      } catch (v) {
        virheet.push(v.message);
      }
    }
  }
  return leimat;
}

export function lueLeimaukset(rivit) {
  const tulos = [];
  for (const rivi of merkitsevat(rivit)) {
    let sanat = jaaSanat(rivi);
    let kerros = "kartta";
    if (sanat[0] === "tausta") {
      kerros = "tausta";
      sanat = sanat.slice(1);
    }
    if ((sanat.length === 3 || sanat.length === 4) && /^-?\d+$/.test(sanat[0]) && /^-?\d+$/.test(sanat[1])) {
      tulos.push({ kerros, x: parseInt(sanat[0], 10), y: parseInt(sanat[1], 10), nimi: sanat[2], h: sanat.length === 4 });
    }
  }
  return tulos;
}

function tiedostoKansio(polku) {
  const i = polku.lastIndexOf("/");
  return i >= 0 ? polku.slice(0, i + 1) : "";
}

function tiedostoNimi(polku) {
  const i = polku.lastIndexOf("/");
  return i >= 0 ? polku.slice(i + 1) : polku;
}

async function perinta(polku, haeTeksti, virheet, omaTeksti = null, luettu = new Set()) {
  if (luettu.has(polku)) {
    virheet.push(`${tiedostoNimi(polku)}: tiedostoa ei ole tai se viittaa itseensä`);
    return [];
  }
  let teksti = omaTeksti;
  if (teksti === null) {
    teksti = await haeTeksti(polku);
    if (teksti === null || teksti === undefined) {
      virheet.push(`${tiedostoNimi(polku)}: tiedostoa ei ole tai se viittaa itseensä`);
      return [];
    }
  }
  teksti = normalisoiRivit(teksti);
  const [alku, osiot] = jaa(teksti);
  const seuraavaLuettu = new Set(luettu);
  seuraavaLuettu.add(polku);
  const kansio = tiedostoKansio(polku);
  const tulos = [];
  for (const rivi of merkitsevat(alku)) {
    const sanat = jaaSanat(rivi);
    if ((sanat[0] === "merkisto" || sanat[0] === "pohja") && sanat.length === 2) {
      const aliPolku = kansio + sanat[1];
      tulos.push(...(await perinta(aliPolku, haeTeksti, virheet, null, seuraavaLuettu)));
    }
  }
  tulos.push([polku, alku, osiot, teksti]);
  return tulos;
}

// Lukee huoneen samaan JSON-rakenteeseen kuin editori/malli.py:n lue_huone().
// omaTeksti voidaan antaa, jos luetaan luonnos tai käyttäjän avaama paikallinen .txt-tiedosto.
export async function lueHuone(nimi, haeTeksti, omaTeksti = null) {
  if (omaTeksti === null && !NIMI_RE.test(nimi || "")) {
    throw new Karttavirhe(`Huoneen nimi '${nimi}' ei kelpaa`);
  }
  const polku = nimi.endsWith(".txt") ? nimi : `${nimi}.txt`;
  const raaka = omaTeksti !== null ? normalisoiRivit(omaTeksti) : await haeTeksti(polku);
  if (raaka === null || raaka === undefined) {
    throw new Karttavirhe(`Huonetta ${nimi} ei ole`);
  }
  const teksti = normalisoiRivit(raaka);
  const virheet = [];
  const ketju = await perinta(polku, haeTeksti, virheet, teksti);
  const merkit = {}, leimat = {}, peritytRivit = {};
  const paletti = {}, kopiot = {};
  let tyyli = null;

  for (const [tiedosto, , osiot] of ketju) {
    const oma = tiedosto === polku;
    const lahde = oma ? "oma" : tiedosto;
    const missa = tiedostoNimi(tiedosto);
    for (const [osio, rivit] of osiot) {
      if (osio === "merkit") {
        for (const rivi of merkitsevat(rivit)) {
          const [merkki, maar] = lueMerkkiRivi(rivi, missa, virheet);
          if (merkki) merkit[merkki] = { ...maar, lahde };
        }
      } else if (osio === "leimat") {
        for (const [leimaNimi, leima] of Object.entries(lueLeimat(rivit, missa, virheet))) {
          leimat[leimaNimi] = { rivit: leima, lahde };
        }
      } else if ((osio === "kartta" || osio === "tausta") && !oma) {
        peritytRivit[osio] = ruudukko(rivit);
      } else if (osio === "paletti" || osio === "kopiot") {
        tyyli = tiedosto;
        for (const rivi of merkitsevat(rivit)) {
          try {
            if (osio === "paletti") {
              Object.assign(paletti, lueVarit(jaaSanat(rivi), missa));
            } else {
              const [uusi, kopio] = lueKopio(jaaSanat(rivi), missa);
              kopiot[uusi] = kopio;
            }
          } catch (v) {
            virheet.push(v.message);
          }
        }
      }
    }
  }

  const [alku, osiot] = jaa(teksti);
  const omat = {};
  for (let i = osiot.length - 1; i >= 0; i--) omat[osiot[i][0]] = osiot[i][1];
  const kartta = "kartta" in omat ? ruudukko(omat.kartta) : (peritytRivit.kartta || []);
  const tausta = "tausta" in omat ? ruudukko(omat.tausta) : (peritytRivit.tausta ?? null);
  const puhdasNimi = nimi.replace(/\.txt$/, "");
  const tyyppi = puhdasNimi.startsWith("vali_") ? "vali" : puhdasNimi.startsWith("tg/") ? "tg" : puhdasNimi;

  const huone = {
    nimi: puhdasNimi,
    tyyppi,
    teksti,
    asetukset: merkitsevat(alku).map(jaaSanat),
    merkit,
    leimat,
    kartta,
    tausta,
    leimaukset: lueLeimaukset(omat.leimaukset || []),
    tyyli,
    paletti: Object.fromEntries(Object.entries(paletti).map(([k, v]) => [String(k), v])),
    kopiot: Object.fromEntries(Object.entries(kopiot).map(([k, v]) => [String(k), [...v]])),
    virheet,
  };
  huone.tarkistus = tarkistaHuone(huone, ketju);
  return huone;
}

// --- tallennus tekstiksi (vastaa pikselilleen / tavulleen editori/malli.py:n huone_tekstiksi) ------------------------
function ennenTyhjia(rivit) {
  let k = rivit.length;
  while (k > 0 && !rivit[k - 1].trim()) k--;
  return k;
}

function samatSanat(a, b) {
  return a.length === b.length && a.every((s, i) => s === b[i]);
}

function uudetAsetukset(alku, asetukset) {
  const puhtaat = asetukset.filter((s) => s && s.length).map((sanat) => sanat.map(String));
  const jonot = new Map(), kaytetty = new Map();
  for (const sanat of puhtaat) {
    if (!jonot.has(sanat[0])) jonot.set(sanat[0], []);
    jonot.get(sanat[0]).push(sanat);
  }
  const tulos = [];
  for (const rivi of alku) {
    if (!rivi.trim() || rivi.trimStart().startsWith("#")) {
      tulos.push(rivi);
      continue;
    }
    const riviSanat = jaaSanat(rivi);
    const avain = riviSanat[0];
    const jono = jonot.get(avain) || [];
    const k = kaytetty.get(avain) || 0;
    if (k < jono.length) {
      const uusi = jono[k];
      kaytetty.set(avain, k + 1);
      tulos.push(samatSanat(riviSanat, uusi) ? rivi : uusi.join(" "));
    }
  }
  const lisattavat = [], laskuri = new Map();
  for (const sanat of puhtaat) {
    const n = (laskuri.get(sanat[0]) || 0) + 1;
    laskuri.set(sanat[0], n);
    if (n > (kaytetty.get(sanat[0]) || 0)) lisattavat.push(sanat.join(" "));
  }
  const k = ennenTyhjia(tulos);
  return [...tulos.slice(0, k), ...lisattavat, ...tulos.slice(k)];
}

function leimausrivi(l) {
  return `${l.kerros === "tausta" ? "tausta " : ""}${parseInt(l.x, 10)} ${parseInt(l.y, 10)} ${l.nimi}${l.h ? " h" : ""}`;
}

function korvaaRuudukko(rivit, uudet) {
  return [...uudet, ...rivit.slice(ennenTyhjia(rivit))];
}

export function huoneTekstiksi(teksti, muutos) {
  let [alku, osiot, loppurivi] = jaa(teksti);
  if ("asetukset" in muutos) {
    alku = uudetAsetukset(alku, muutos.asetukset);
  }

  const osio = (nimi) => osiot.find((o) => o[0] === nimi) || null;

  const lisaaOsio = (nimi, rivit, ennen = null) => {
    const ennenJoukko = ennen ? new Set(ennen) : null;
    let kohta = osiot.length;
    if (ennenJoukko) {
      const i = osiot.findIndex((o) => ennenJoukko.has(o[0]));
      if (i >= 0) kohta = i;
    }
    if (kohta === 0) {
      if (alku.length && alku[alku.length - 1].trim()) alku.push("");
    } else if (osiot[kohta - 1][1].length && osiot[kohta - 1][1][osiot[kohta - 1][1].length - 1].trim()) {
      osiot[kohta - 1][1].push("");
    }
    const sisalto = [...rivit, ...(kohta < osiot.length ? [""] : [])];
    osiot.splice(kohta, 0, [nimi, sisalto]);
  };

  const uudetMerkit = (muutos.uudet_merkit || []).map(([m, maar]) => `${m} ${maar}`);
  if (uudetMerkit.length) {
    const o = osio("merkit");
    if (o) {
      const k = ennenTyhjia(o[1]);
      o[1].splice(k, 0, ...uudetMerkit);
    } else {
      lisaaOsio("merkit", uudetMerkit, ["leimat", "kartta", "tausta", "leimaukset"]);
    }
  }

  for (const nimi of ["kartta", "tausta"]) {
    const uudet = muutos[nimi];
    if (uudet === undefined || uudet === null) continue;
    const o = osio(nimi);
    if (o) {
      o[1] = korvaaRuudukko(o[1], uudet);
    } else {
      lisaaOsio(nimi, uudet, nimi === "kartta" ? ["tausta", "leimaukset"] : ["leimaukset"]);
    }
  }

  if ("leimaukset" in muutos) {
    const rivit = muutos.leimaukset.map(leimausrivi);
    const o = osio("leimaukset");
    if (o) {
      const vanhat = o[1];
      const loppu = ennenTyhjia(vanhat);
      const kommentit = vanhat.slice(0, loppu).filter((r) => r.trimStart().startsWith("#"));
      const vanhatRivit = vanhat.filter((r) => r.trim() && !r.trimStart().startsWith("#"));
      const samat = vanhatRivit.length === rivit.length
        && vanhatRivit.every((r, i) => samatSanat(jaaSanat(r), jaaSanat(rivit[i])));
      if (!samat) {
        o[1] = [...kommentit, ...rivit, ...vanhat.slice(loppu)];
      }
    } else if (rivit.length) {
      lisaaOsio("leimaukset", rivit);
    }
  }

  return yhdista(alku, osiot, loppurivi);
}

// --- selainpuolen tarkistus (huoneet.py:n tärkeimmät tarkistukset ilman Pythonia) ------------------------------------
export function tarkistaHuone(h, ketju = null) {
  if (h.virheet && h.virheet.length) {
    return { ok: false, viesti: h.virheet[0] };
  }
  const missa = `${tiedostoNimi(h.nimi)}.txt`;
  try {
    let leveys = null, korkeus = null, laatasto = null;
    const ovet = [], lisat = [];
    const kaikkiAsetukset = ketju
      ? ketju.flatMap(([, alku]) => merkitsevat(alku).map(jaaSanat))
      : h.asetukset;

    for (const sanat of kaikkiAsetukset) {
      if (!sanat.length) continue;
      if ((sanat[0] === "merkisto" || sanat[0] === "pohja") && sanat.length === 2) continue;
      if (sanat[0] === "koko" && sanat.length === 3) {
        leveys = kymmenluku(sanat[1], missa);
        korkeus = kymmenluku(sanat[2], missa);
        if (Math.min(leveys, korkeus) < 1) throw new Karttavirhe(`${missa}: koon pitää olla vähintään 1 1`);
      } else if (sanat[0] === "laatasto" && sanat.length === 2) {
        laatasto = luku(sanat[1], missa);
        if (laatasto >= LAATASTOJA) throw new Karttavirhe(`${missa}: laatastoa ${sanat[1]} ei ole, suurin on ${(LAATASTOJA - 1).toString(16).toUpperCase()}`);
      } else if (sanat[0] === "ovi" && sanat.length === 4 && (sanat[1] === "vasen" || sanat[1] === "oikea")) {
        const ylin = kymmenluku(sanat[2], missa);
        const numero = kymmenluku(sanat[3], missa);
        if (!(numero >= 0 && numero < OVIA)) throw new Karttavirhe(`${missa}: oven numeron pitää olla 0-${OVIA - 1}`);
        ovet.push({ puoli: sanat[1], rivi: ylin, numero });
      } else if (LISAT.has(sanat[0])) {
        lisat.push(sanat);
      } else {
        throw new Karttavirhe(`${missa}: tuntematon asetus '${sanat.join(" ")}'`);
      }
    }

    if (!leveys || !korkeus || laatasto === null) {
      throw new Karttavirhe(`${missa}: koko tai laatasto puuttuu`);
    }
    const lw = leveys * Y.RUUTU, lh = korkeus * Y.RUUTU;
    if (lw * lh > ENIMMAISLAATAT) {
      throw new Karttavirhe(`${missa}: huone on liian suuri pelille`);
    }

    const tarkistaRuudukko = (osioNimi, rivit) => {
      if (rivit.length !== lh) throw new Karttavirhe(`${missa}: osiossa [${osioNimi}] on ${rivit.length} riviä, pitäisi olla ${lh}`);
      for (let y = 0; y < lh; y++) {
        const merkitRivilla = [...rivit[y]];
        if (merkitRivilla.length !== lw) throw new Karttavirhe(`${missa}: rivillä ${y + 1} on ${merkitRivilla.length} merkkiä, pitäisi olla ${lw}`);
        for (const m of merkitRivilla) {
          if (!(m in h.merkit)) throw new Karttavirhe(`${missa}: merkkiä '${m}' ei ole määritelty`);
        }
      }
    };
    tarkistaRuudukko("kartta", h.kartta);
    if (h.tausta) tarkistaRuudukko("tausta", h.tausta);

    const ratk = Y.ratkaise({
      leveys: lw, korkeus: lh, merkit: h.merkit, kartta: h.kartta, tausta: h.tausta,
      leimaukset: h.leimaukset, leimat: h.leimat, ovet, umpinainen: Object.keys(h.kopiot || {}).length > 0,
    });
    if (ratk.virheet.length) throw new Karttavirhe(`${missa}: ${ratk.virheet[0]}`);

    if (h.tyyppi === "vali") {
      if (!ovet.some((o) => o.puoli === "vasen")) throw new Karttavirhe(`${missa}: välihuoneesta puuttuu vasen ovi`);
      if (!ovet.some((o) => o.puoli === "oikea")) throw new Karttavirhe(`${missa}: välihuoneesta puuttuu oikea ovi`);
      for (const sanat of lisat) {
        if (sanat[0] === "vihje") {
          const paikka = kymmenluku(sanat[1], missa);
          const x = kymmenluku(sanat[2], missa);
          const y = kymmenluku(sanat[3], missa);
          if (!(paikka >= 1 && paikka <= VIHJEPAIKKOJA && x >= 0 && x < lw && y >= 0 && y < lh)) {
            throw new Karttavirhe(`${missa}: vihjeen paikka on 1-${VIHJEPAIKKOJA} ja sen on oltava kartalla`);
          }
          if (!Y.onIlmaa(ratk.etu, lw, x, y)) {
            throw new Karttavirhe(`${missa}: vihje on seinän sisällä`);
          }
        } else if (sanat[0] === "varjo") {
          const x = kymmenluku(sanat[1], missa);
          const y = kymmenluku(sanat[2], missa);
          if (!Y.varjoKelpaa(ratk.etu, lw, lh, x, y)) {
            throw new Karttavirhe(`${missa}: varjon alla pitää olla lattia ja yllä kolme laattaa tilaa`);
          }
        }
      }
    }
    return { ok: true, viesti: "Huone on rakenteeltaan kelvollinen (selaintarkistus)." };
  } catch (v) {
    return { ok: false, viesti: v.message };
  }
}

// --- selainpuolen haku, luonnokset ja tiedoston lataus ---------------------------------------------------------------
export function luoSelainHakija(juuri = "./huoneet/") {
  const muisti = new Map();
  return async (polku) => {
    if (muisti.has(polku)) return muisti.get(polku);
    const ehdokkaat = [polku];
    // Jos käyttäjä avaa paikallisen .txt-tiedoston (esim. oma_huone.txt), joka viittaa _koulu.txt:ään,
    // kokeillaan hakea merkistöä myös tg/-alikansiosta.
    if (!polku.includes("/") && polku.startsWith("_")) ehdokkaat.push(`tg/${polku}`);
    for (const p of ehdokkaat) {
      try {
        const vastaus = await fetch(`${juuri}${p}`);
        if (vastaus.ok) {
          const teksti = normalisoiRivit(await vastaus.text());
          muisti.set(polku, teksti);
          return teksti;
        }
      } catch { /* jatketaan seuraavaan */ }
    }
    return null;
  };
}

export async function haeHuoneLista(polku = "./huoneet.json") {
  const vastaus = await fetch(polku);
  if (!vastaus.ok) throw new Error(`Huonelistaa (${polku}) ei saatu ladattua (${vastaus.status}).`);
  return await vastaus.json();
}

export function haeLuonnos(nimi) {
  try {
    return localStorage.getItem(LUONNOS_ETULIITE + nimi);
  } catch {
    return null;
  }
}

export function tallennaLuonnos(nimi, teksti) {
  try {
    localStorage.setItem(LUONNOS_ETULIITE + nimi, teksti);
    return true;
  } catch {
    return false;
  }
}

export function poistaLuonnos(nimi) {
  try {
    localStorage.removeItem(LUONNOS_ETULIITE + nimi);
  } catch { /* ohitetaan */ }
}

export function lataaTiedostona(tiedostonimi, teksti) {
  const blob = new Blob([teksti], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = tiedostonimi;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
