// Superedit: SNES-laatastopurku (LZ2 + 4bpp-laatat) ja ROMin säilytys selaimen IndexedDB:ssä.
// Portattu supermodin tyokalut/huoneet_pakkaus.py- ja huoneet_kuva.py-moduuleista.
// Tiedosto toimii sekä selaimessa että Nodessa (testit/test_staattinen.mjs).

export const LAATASTOT = 0x8FE7A7;
export const CRE_LAATAT = 0xB98000;
export const CRE_TAULU = 0xB9A09D;
export const LAATASTOJA = 0x1D;
export const SARAKKEITA = 32;
export const LAATTOJA = 0x400;

const DB_NIMI = "superedit";
const DB_TAULU = "tiedostot";
const DB_AVAIN = "rom";

// LoROM-osoite ($80:8000–$FF:FFFF) -> tiedostokohta headerittomassa ROMissa.
export function tiedostokohta(osoite) {
  return (((osoite >>> 16) & 0x7F) * 0x8000) + (osoite & 0x7FFF);
}

// Poistaa 512 tavun SMC-otsakkeen, jos sellainen on.
export function poistaOtsake(data) {
  const tavut = data instanceof Uint8Array ? data : new Uint8Array(data);
  return tavut.length % 0x8000 === 0x200 ? tavut.subarray(0x200) : tavut;
}

// Pelin LZ2-purku ($80:B119), vastaa huoneet_pakkaus.pura()-funktiota.
// Palauttaa [Uint8Array, luettujen tavujen määrä].
export function pura(data, alku = 0) {
  let i = alku;
  const ulos = [];
  while (i < data.length && data[i] !== 0xFF) {
    const b = data[i++];
    let komento = b >> 5;
    let pituus;
    if (komento === 7) {
      komento = (b >> 2) & 7;
      pituus = (((b & 3) << 8) | data[i++]) + 1;
    } else {
      pituus = (b & 31) + 1;
    }
    if (komento === 0) {
      for (let k = 0; k < pituus; k++) ulos.push(data[i++]);
    } else if (komento === 1) {
      const v = data[i++];
      for (let k = 0; k < pituus; k++) ulos.push(v);
    } else if (komento === 2) {
      const v0 = data[i++], v1 = data[i++];
      for (let k = 0; k < pituus; k++) ulos.push((k & 1) ? v1 : v0);
    } else if (komento === 3) {
      const v = data[i++];
      for (let k = 0; k < pituus; k++) ulos.push((v + k) & 0xFF);
    } else {
      let lahde;
      if (komento < 6) {
        lahde = data[i] | (data[i + 1] << 8);
        i += 2;
      } else {
        lahde = ulos.length - data[i++];
      }
      const kaanto = (komento & 1) ? 0xFF : 0;
      for (let k = 0; k < pituus; k++) {
        ulos.push(((ulos[lahde + k] ?? 0) ^ kaanto) & 0xFF);
      }
    }
  }
  return [new Uint8Array(ulos), i + 1 - alku];
}

function lue(rom, osoite, pituus) {
  const k = tiedostokohta(osoite);
  let arvo = 0;
  for (let i = 0; i < pituus; i++) arvo |= rom[k + i] << (8 * i);
  return arvo >>> 0;
}

function tasaa(tavut, pituus) {
  if (tavut.length >= pituus) return tavut;
  const uusi = new Uint8Array(pituus);
  uusi.set(tavut);
  return uusi;
}

function yhdistaTavuja(a, b) {
  const uusi = new Uint8Array(a.length + b.length);
  uusi.set(a, 0);
  uusi.set(b, a.length);
  return uusi;
}

function snesVariRgb(v) {
  return [
    Math.floor(((v & 31) * 255) / 31),
    Math.floor((((v >> 5) & 31) * 255) / 31),
    Math.floor((((v >> 10) & 31) * 255) / 31),
  ];
}

// Yhden tileset-numeron 16x16-laatat (vastaa huoneet_kuva.Laatasto-luokkaa).
export class Laatasto {
  constructor(romData, numero) {
    if (!(numero >= 0 && numero < LAATASTOJA)) {
      throw new Error(`Laatastoa ${numero.toString(16).toUpperCase()} ei ole`);
    }
    const rom = poistaOtsake(romData);
    const kohta = 0x8F0000 | lue(rom, LAATASTOT + 2 * numero, 2);
    const tauluOs = lue(rom, kohta, 3);
    const laatatOs = lue(rom, kohta + 3, 3);
    const palettiOs = lue(rom, kohta + 6, 3);
    const purettu = (osoite) => pura(rom, tiedostokohta(osoite))[0];

    this.taulu = purettu(tauluOs);
    if (!(numero >= 0x0F && numero <= 0x14)) {    // Ceres ei käytä CRE:tä
      this.taulu = yhdistaTavuja(tasaa(purettu(CRE_TAULU), 0x800), this.taulu);
    }
    const laatat = tasaa(purettu(laatatOs), 0x5000).subarray(0, 0x5000);
    this.vram = yhdistaTavuja(laatat, purettu(CRE_LAATAT));

    const p = purettu(palettiOs);
    this.varit = [];
    for (let k = 0; k < p.length - 1; k += 2) {
      this.varit.push(snesVariRgb(p[k] | (p[k + 1] << 8)));
    }
  }

  // Soveltaa merkistön omat värit ja laattakopiot (kuten huoneet_kuva.Laatasto.muuta).
  muuta(varit = {}, kopiot = {}) {
    for (const [n, vari] of Object.entries(varit)) {
      this.varit[Number(n)] = snesVariRgb(vari);
    }
    const alkup = this.taulu;
    const uusiTaulu = new Uint8Array(Math.max(0x2000, alkup.length));
    uusiTaulu.set(alkup);
    for (const [uusiAvain, [lahde, pois, lisaa]] of Object.entries(kopiot)) {
      const uusi = Number(uusiAvain);
      for (let k = 0; k < 8; k += 2) {
        const sana = (alkup[8 * lahde + k] ?? 0) | ((alkup[8 * lahde + k + 1] ?? 0) << 8);
        const muutettu = (((sana & ~pois) & 0xFFFF) | lisaa) & 0xFFFF;
        uusiTaulu[8 * uusi + k] = muutettu & 0xFF;
        uusiTaulu[8 * uusi + k + 1] = (muutettu >> 8) & 0xFF;
      }
    }
    this.taulu = uusiTaulu;
  }

  // Piirtää kaikki 1024 laattaa (32×32 ruudukko 16×16-laattoja) 512×512 RGBA-puskuriin.
  // Vastaa pikselilleen editori/grafiikka.py:n laatasto_png()-kuvaa.
  piirraRgba() {
    const leveys = SARAKKEITA * 16;
    const korkeus = (LAATTOJA / SARAKKEITA) * 16;
    const rgba = new Uint8ClampedArray(leveys * korkeus * 4);
    const { taulu, vram, varit } = this;

    for (let k = 0; k < LAATTOJA; k++) {
      const tk = k * 8;
      if (tk + 8 > taulu.length) continue;
      const tx = (k % SARAKKEITA) * 16;
      const ty = Math.floor(k / SARAKKEITA) * 16;

      for (let n = 0; n < 4; n++) {
        const s = taulu[tk + 2 * n] | (taulu[tk + 2 * n + 1] << 8);
        const num = s & 0x3FF;
        const pal = (s >> 10) & 7;
        const flipX = !!(s & 0x4000);
        const flipY = !!(s & 0x8000);
        const dx = (n & 1) * 8;
        const dy = (n >> 1) * 8;
        const pohja = num * 32;

        for (let y = 0; y < 8; y++) {
          const a = vram[pohja + y * 2] ?? 0;
          const b = vram[pohja + y * 2 + 1] ?? 0;
          const c = vram[pohja + 16 + y * 2] ?? 0;
          const e = vram[pohja + 17 + y * 2] ?? 0;
          const py = ty + dy + (flipY ? 7 - y : y);
          const riviAlku = py * leveys;

          for (let x = 0; x < 8; x++) {
            const siirto = 7 - x;
            const v = ((a >> siirto) & 1)
              | (((b >> siirto) & 1) << 1)
              | (((c >> siirto) & 1) << 2)
              | (((e >> siirto) & 1) << 3);
            if (!v) continue;
            const px = tx + dx + (flipX ? 7 - x : x);
            const vari = varit[pal * 16 + v];
            const i = (riviAlku + px) * 4;
            if (vari) {
              rgba[i] = vari[0];
              rgba[i + 1] = vari[1];
              rgba[i + 2] = vari[2];
            }
            rgba[i + 3] = 255;
          }
        }
      }
    }
    return rgba;
  }
}

export function laatastoRgba(romData, numero, paletti = {}, kopiot = {}) {
  const laatasto = new Laatasto(romData, numero);
  if ((paletti && Object.keys(paletti).length) || (kopiot && Object.keys(kopiot).length)) {
    laatasto.muuta(paletti, kopiot);
  }
  return laatasto.piirraRgba();
}

// Piirtää 512×512 <canvas>-elementin selaimessa.
export function laatastoCanvas(romData, numero, paletti = {}, kopiot = {}) {
  const rgba = laatastoRgba(romData, numero, paletti, kopiot);
  const c = document.createElement("canvas");
  c.width = SARAKKEITA * 16;
  c.height = (LAATTOJA / SARAKKEITA) * 16;
  const ctx = c.getContext("2d");
  ctx.putImageData(new ImageData(rgba, c.width, c.height), 0, 0);
  return c;
}

// Tarkistaa, että tiedosto on kelvollinen Super Metroid (.sfc/.smc) -ROM.
export function tarkistaRom(buffer, nimi = "Super Metroid.sfc") {
  const rom = poistaOtsake(buffer);
  if (rom.length < 0x300000) {
    throw new Error("Tiedosto on liian pieni Super Metroid -ROMiksi (vähintään 3 Mt).");
  }
  // LoROM-otsikon sisäinen nimi osoitteessa $00:FFC0 (tiedostokohta 0x7FC0)
  const otsikko = String.fromCharCode(...rom.subarray(0x7FC0, 0x7FD5)).trim();
  if (!otsikko.toUpperCase().includes("SUPER METROID")) {
    throw new Error(`Tiedosto ei näytä Super Metroid -ROMilta (otsikko: '${otsikko || "?"}').`);
  }
  // Varmistetaan, että ainakin laatasto 00 ja CRE purkautuvat virheettä.
  const testi = new Laatasto(rom, 0);
  if (testi.taulu.length < 0x800 || testi.varit.length < 128) {
    throw new Error("ROMin laatastodata on virheellinen tai vioittunut.");
  }
  // Tehdään oma kopio, jos subarray viittaa suurempaan otsakkeelliseen puskuriin.
  const puhdas = rom.byteOffset === 0 && rom.byteLength === rom.buffer.byteLength ? rom : rom.slice();
  return { data: puhdas, nimi };
}

// --- IndexedDB-säilytys selaimessa -----------------------------------------------------------------------------------
function avaaDb() {
  return new Promise((valmis, virhe) => {
    if (typeof indexedDB === "undefined") { valmis(null); return; }
    const pyynto = indexedDB.open(DB_NIMI, 1);
    pyynto.onupgradeneeded = () => {
      const db = pyynto.result;
      if (!db.objectStoreNames.contains(DB_TAULU)) db.createObjectStore(DB_TAULU);
    };
    pyynto.onsuccess = () => valmis(pyynto.result);
    pyynto.onerror = () => virhe(pyynto.error);
  });
}

export async function tallennaRomMuistiin(data, nimi) {
  try {
    const db = await avaaDb();
    if (!db) return false;
    return await new Promise((valmis) => {
      const tx = db.transaction(DB_TAULU, "readwrite");
      tx.objectStore(DB_TAULU).put({ data, nimi, koko: data.length, aika: Date.now() }, DB_AVAIN);
      tx.oncomplete = () => { db.close(); valmis(true); };
      tx.onerror = () => { db.close(); valmis(false); };
    });
  } catch {
    return false;
  }
}

export async function lataaRomMuistista() {
  try {
    const db = await avaaDb();
    if (!db) return null;
    return await new Promise((valmis) => {
      const tx = db.transaction(DB_TAULU, "readonly");
      const pyynto = tx.objectStore(DB_TAULU).get(DB_AVAIN);
      pyynto.onsuccess = () => {
        db.close();
        const r = pyynto.result;
        if (r && r.data) valmis({ data: r.data instanceof Uint8Array ? r.data : new Uint8Array(r.data), nimi: r.nimi || "ROM.sfc" });
        else valmis(null);
      };
      pyynto.onerror = () => { db.close(); valmis(null); };
    });
  } catch {
    return null;
  }
}

export async function poistaRomMuistista() {
  try {
    const db = await avaaDb();
    if (!db) return;
    await new Promise((valmis) => {
      const tx = db.transaction(DB_TAULU, "readwrite");
      tx.objectStore(DB_TAULU).delete(DB_AVAIN);
      tx.oncomplete = tx.onerror = () => { db.close(); valmis(); };
    });
  } catch { /* ohitetaan */ }
}
