// ydin.js:n yksikkötestit: node testit/ydin_yksikot.mjs
import assert from "node:assert/strict";
import * as Y from "../staattinen/ydin.js";

assert.equal(Y.muotoileMerkki([[0x8000 | 0x13C, 0], [0x8000 | 0x13C | 0x400, 0]]), "13C|13Ch kiintea");
assert.equal(Y.muotoileMerkki([[0xFF, 0]]), "FF");
assert.equal(Y.muotoileMerkki([[0xC000 | 0x14C, 4]]), "14C ammuttava 04");
assert.equal(Y.muotoileMerkki([[0x1000 | 0x0A0 | 0x800, 0x13]]), "A0v rinne 13");
// rinteen peilaus kääntää BTS:n bitit
assert.deepEqual(Y.peilaaRuutu([0x1000 | 0x20, 0x13], true, false), [0x1000 | 0x420, 0x53]);
assert.deepEqual(Y.peilaaRuutu([0x1000 | 0x20, 0x13], false, true), [0x1000 | 0x820, 0x93]);
assert.deepEqual(Y.peilaaRuutu([0x8000 | 0x20, 0x13], true, true), [0x8000 | 0xC20, 0x13]);
// vapaa merkki ei ole koskaan # eikä välilyönti
const kaytossa = new Set([..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"]);
assert.equal(Y.vapaaMerkki(kaytossa), "!");
assert.ok(!Y.MERKKIVARASTO.includes("#") && !Y.MERKKIVARASTO.includes(" "));
// täyttö ja suorakulmio
const rivit = ["....", ".AA.", "....", "BBBB"];
assert.equal(Y.tayta(rivit, 0, 0, "x"), 10);
assert.deepEqual(rivit, ["xxxx", "xAAx", "xxxx", "BBBB"]);
Y.suorakulmio(rivit, 3, 3, 2, 2, "o");
assert.deepEqual(rivit, ["xxxx", "xAAx", "xxoo", "BBoo"]);
assert.deepEqual(Y.muutaKoko(["ab", "cd"], 3, 3, "."), ["ab.", "cd.", "..."]);
assert.deepEqual(Y.muutaKoko(["abc", "def"], 2, 1, "."), ["ab"]);
// asetukset: korvaus samassa kohdassa, lisäys samanlaisten perään, poisto
let a = [["koko", "2", "2"], ["vihje", "1", "3", "4"], ["vihje", "2", "5", "6"], ["viesti", "10"]];
a = Y.aseta(a, "vihje", [2, 7, 8], (s) => s[1] === "2");
assert.deepEqual(a[2], ["vihje", "2", "7", "8"]);
a = Y.aseta(a, "vihje", [3, 1, 1], (s) => s[1] === "3");
assert.deepEqual(a[3], ["vihje", "3", "1", "1"]);
a = Y.aseta(a, "viesti", null);
assert.equal(Y.hae1(a, "viesti"), null);
assert.deepEqual(Y.koko(a), [2, 2]);
// merkkijono, jossa on monitavuisia merkkejä (ä, ¤)
const r2 = ["äb¤"];
Y.asetaMerkki(r2, 2, 0, "ö");
assert.deepEqual(r2, ["äbö"]);
assert.equal(Y.merkkiKohdassa(r2, 0, 0), "ä");

// erikoispalikat: uniikit tunnukset, oikeat CRE-laatat ja BTS-arvot (bank_84 + bank_94)
assert.equal(new Set(Y.ERIKOISPALIKAT.map((p) => p.id)).size, Y.ERIKOISPALIKAT.length);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.ammuttava_pal), [0xC052, 0x00]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.ammuttava_pys), [0xC052, 0x04]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.pommi_pal), [0xF058, 0x00]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.pommi_pys), [0xF058, 0x04]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.super_pal), [0xC09F, 0x0A]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.super_pys), [0xC09F, 0x0B]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.powerbomb_pal), [0xC057, 0x08]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.powerbomb_pys), [0xC057, 0x09]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.speed_pal), [0xB0B6, 0x0E]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.speed_pys), [0xB0B6, 0x0F]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.murtuva_pal), [0xB0BC, 0x00]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.murtuva_pys), [0xB0BC, 0x04]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.grapple_kiintea), [0xE09B, 0x00]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.grapple_pal), [0xE0B7, 0x01]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.grapple_pys), [0xE0B7, 0x02]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.piikki_ylos), [0xA056, 0x00]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.piikki_alas), [0xA856, 0x00]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.piikki_vasen), [0xA09C, 0x00]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.piikki_oikea), [0xA49C, 0x00]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.rinne_45_nouseva), [0x10FF, 0x12]);
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.rinne_45_laskeva), [0x14FF, 0x52]);

// piilotus tavallisen seinälaatan alle säilyttää grafiikan ja H/V-peilauksen
assert.deepEqual(Y.erikoispalikkaRuutu(Y.ERIKOISPALIKKA.super_pys, 0x194 | Y.PEILI_X), [0xC594, 0x0B]);
assert.deepEqual(Y.piilotaRuutuun([0x8000 | 0x194 | Y.PEILI_Y, 0x00], Y.ERIKOISPALIKKA.pommi_pys), [0xF994, 0x04]);
assert.equal(Y.piilotaRuutuun([0x00FF, 0x00], Y.ERIKOISPALIKKA.ammuttava_pys), null);
assert.equal(Y.piilotaRuutuun([0x9040, 0x00], Y.ERIKOISPALIKKA.ammuttava_pys), null);
assert.equal(Y.piilotaRuutuun([0xC00C, 0x40], Y.ERIKOISPALIKKA.ammuttava_pys), null);

// tunnistus ja piilotetun erottelu
assert.equal(Y.onPiilotettuPalikka(0xC052, 0x04), false);
assert.equal(Y.onPiilotettuPalikka(0xC194, 0x04), true);
assert.equal(Y.onPiilotettuPalikka(0xC00C, 0x40), false);
assert.equal(Y.tunnistaErikoispalikka(0xC194, 0x0B).lyhyt, "SM!");
assert.equal(Y.tunnistaErikoispalikka(0xC194, 0x09).lyhyt, "PB!");
assert.equal(Y.tunnistaErikoispalikka(0xB194, 0x0F).lyhyt, "SB!");
assert.equal(Y.tunnistaErikoispalikka(0xF194, 0x00).lyhyt, "B");
assert.equal(Y.tunnistaErikoispalikka(0xE194, 0x01).lyhyt, "G~");
assert.equal(Y.rinnePolygoni(0x12).length, 3);
assert.equal(Y.rinnePolygoni(0x07).length, 4);

console.log("ydin.js: kaikki yksikkötestit menivät läpi");
