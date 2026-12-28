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
console.log("ydin.js: kaikki yksikkötestit menivät läpi");
