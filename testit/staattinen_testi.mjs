// Node-testi staattinen/rom.js- ja staattinen/staattinen_api.js -moduuleille.
// Ajetaan suoraan `node testit/staattinen_testi.mjs` tai testit/test_staattinen.py:n kautta.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as ROM from "../staattinen/rom.js";
import * as SAPI from "../staattinen/staattinen_api.js";

const komento = process.argv[2] || "yksikot";

if (komento === "laatasto") {
  // Vertailu Pythonin huoneet_kuva.py:tä vastaan: tulostaa SHA-256-tiivisteen ja RGBA-pituuden.
  const { createHash } = await import("node:crypto");
  const [romPolku, tapauksetPolku] = process.argv.slice(3);
  const rom = readFileSync(romPolku);
  const tapaukset = JSON.parse(readFileSync(tapauksetPolku, "utf8"));
  const tulokset = [];
  for (const t of tapaukset) {
    let data = rom;
    if (t.smcOtsake) {
      data = Buffer.concat([Buffer.alloc(0x200), rom]);
    }
    const rgba = ROM.laatastoRgba(data, t.numero, t.paletti || {}, t.kopiot || {});
    const hash = createHash("sha256").update(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength)).digest("hex");
    tulokset.push({ nimi: t.nimi, pituus: rgba.length, sha256: hash });
  }
  console.log(JSON.stringify(tulokset));
} else if (komento === "huoneet") {
  // Vertailu Pythonin malli.lue_huone()- ja malli.huone_tekstiksi()-funktioihin.
  const [huoneetKansio, syotePolku] = process.argv.slice(3);
  const syote = JSON.parse(readFileSync(syotePolku, "utf8"));
  const haeTeksti = async (polku) => {
    try {
      return readFileSync(join(huoneetKansio, polku), "utf8");
    } catch {
      return null;
    }
  };
  const luetut = {};
  for (const nimi of syote.nimet) {
    luetut[nimi] = await SAPI.lueHuone(nimi, haeTeksti);
  }
  const muokatut = [];
  for (const m of syote.muokkaukset) {
    muokatut.push({
      id: m.id,
      teksti: SAPI.huoneTekstiksi(m.pohja, m.muutos),
    });
  }
  console.log(JSON.stringify({ luetut, muokatut }));
} else if (komento === "yksikot") {
  // Perustestit ilman ROMia
  assert.throws(() => ROM.tarkistaRom(new Uint8Array(100)), /liian pieni/i);
  const feikki = new Uint8Array(0x300000);
  assert.throws(() => ROM.tarkistaRom(feikki), /ei näytä Super Metroid/i);

  // SMC-otsakkeen poisto
  const ilman = new Uint8Array(0x300000);
  const kanssa = new Uint8Array(0x300200);
  kanssa[0x200] = 0x42;
  assert.equal(ROM.poistaOtsake(ilman).length, 0x300000);
  assert.equal(ROM.poistaOtsake(kanssa).length, 0x300000);
  assert.equal(ROM.poistaOtsake(kanssa)[0], 0x42);

  // LZ2-purku: komennot 0 (suora), 1 (tavu), 2 (sana), 3 (kasvava), 4 (kopio alusta), 5 (käännetty), 6 (suhteellinen), 7 (suht. käännetty), pitkä otsake
  const pakattu = new Uint8Array([
    0x02, 0x10, 0x20, 0x30,             // komento 0, pit 3: 10 20 30
    0x22, 0xAA,                         // komento 1, pit 3: AA AA AA
    0x43, 0x12, 0x34,                   // komento 2, pit 4: 12 34 12 34
    0x62, 0x05,                         // komento 3, pit 3: 05 06 07
    0x82, 0x00, 0x00,                   // komento 4, pit 3, osoite 0: 10 20 30
    0xA1, 0x00, 0x00,                   // komento 5, pit 2, osoite 0: EF DF
    0xC2, 0x02,                         // komento 6, pit 3, takaa 2: EF DF EF
    0xFC, 0x01, 0x01,                   // pitkä komento 7 (111 111 00 = FC), pit 2, takaa 1: ~EF = 10, ~10 = EF
    0xFF,
  ]);
  const [purettu, luettu] = ROM.pura(pakattu, 0);
  assert.equal(luettu, pakattu.length);
  assert.deepEqual([...purettu], [
    0x10, 0x20, 0x30,
    0xAA, 0xAA, 0xAA,
    0x12, 0x34, 0x12, 0x34,
    0x05, 0x06, 0x07,
    0x10, 0x20, 0x30,
    0xEF, 0xDF,
    0xEF, 0xDF, 0xEF,
    0x10, 0xEF,
  ]);

  // tarkistaHuone virhetapaukset
  const huoneetKansio = join(import.meta.dirname, "..", "huoneet");
  const hae = async (p) => { try { return readFileSync(join(huoneetKansio, p), "utf8"); } catch { return null; } };
  const v1 = await SAPI.lueHuone("vali_1", hae);
  assert.equal(v1.tarkistus.ok, true);

  // Tuntematon merkki
  const huonoMerkki = SAPI.huoneTekstiksi(v1.teksti, { kartta: ["€" + v1.kartta[0].slice(1), ...v1.kartta.slice(1)] });
  const hHuono = await SAPI.lueHuone("vali_1", hae, huonoMerkki);
  assert.equal(hHuono.tarkistus.ok, false);
  assert.match(hHuono.tarkistus.viesti, /'€' ei ole määritelty/);

  // Vihje seinän sisällä
  const huonoVihje = SAPI.huoneTekstiksi(v1.teksti, {
    asetukset: v1.asetukset.map((s) => (s[0] === "vihje" && s[1] === "1" ? ["vihje", "1", "0", String(v1.kartta.length - 1)] : s)),
  });
  const hVihje = await SAPI.lueHuone("vali_1", hae, huonoVihje);
  assert.equal(hVihje.tarkistus.ok, false);
  assert.match(hVihje.tarkistus.viesti, /seinän sisällä/);

  // Kaikissa huoneissa (ml. tg/) on käytössä kaikki laataston laatat 000–3FF ja huone kääntyy virheettä
  const kaikkiNimet = [
    ...readdirSync(huoneetKansio).filter((f) => f.endsWith(".txt") && !f.startsWith("_")).map((f) => f.slice(0, -4)),
    ...readdirSync(join(huoneetKansio, "tg")).filter((f) => f.endsWith(".txt") && !f.startsWith("_")).map((f) => "tg/" + f.slice(0, -4)),
  ];
  assert.ok(kaikkiNimet.length > 200);
  for (const nimi of kaikkiNimet) {
    const h = await SAPI.lueHuone(nimi, hae);
    assert.deepEqual(h.virheet, [], `${nimi}: ${h.virheet}`);
    assert.equal(h.tarkistus.ok, true, `${nimi}: ${h.tarkistus.viesti}`);
    const laatat = new Set();
    for (const m of Object.values(h.merkit)) {
      for (const [sana] of m.ruudut) laatat.add(sana & 0x3FF);
    }
    assert.equal(laatat.size, 1024, `${nimi}: vain ${laatat.size}/1024 laattaa`);
  }

  console.log("Staattisen tilan yksikkötestit: OK");
}
