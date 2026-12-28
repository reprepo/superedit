// Vertaa editorin ratkaisua (staattinen/ydin.js) supermodin kääntäjän tulokseen. Syöte: JSON-tiedosto, jonka tekee test_ydin.py.
import { readFileSync } from "node:fs";
import * as Y from "../staattinen/ydin.js";
const huoneet = JSON.parse(readFileSync(process.argv[2], "utf8"));
let virheita = 0;
for (const h of huoneet) {
  const { etu, tau } = Y.ratkaise(h.tila);
  const vertaa = (oma, oikea, kerros) => {
    if (!oikea) { if (oma) { console.log(`${h.nimi}: ${kerros} ylimääräinen`); virheita++; } return; }
    for (let k = 0; k < oikea.length; k++) {
      const a = oma[k], b = oikea[k];
      const sama = kerros === "tausta" ? a && (a[0] & 0xFFF) === b[0] : a && a[0] === b[0] && a[1] === b[1];
      if (!sama) { console.log(`${h.nimi}: ${kerros} eroaa kohdassa ${k % h.tila.leveys},${Math.floor(k / h.tila.leveys)}: ${a} != ${b}`); virheita++; return; }
    }
  };
  vertaa(etu, h.etu, "kartta");
  vertaa(tau, h.tau, "tausta");
}
console.log(`${huoneet.length} huonetta, ${virheita} eroa`);
process.exit(virheita ? 1 : 0);
