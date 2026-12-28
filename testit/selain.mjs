// Pieni Chrome DevTools -ohjain editorin kokeiluun ilman ikkunaa (headless Chromium).
//   node testit/selain.mjs <url> <skripti.json> <kuvakansio>
// Skripti on lista askelia: {"odota": ms}, {"js": "lauseke"}, {"kuva": "nimi.png"}, {"hiiri": [tyyppi, x, y, nappi]},
// {"nappain": "b"}. Tulostaa JSON-rivin jokaisesta js-askeleesta ja lopuksi konsolin virheet. Paluuarvo 1, jos virheitä oli.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const [url, skriptiPolku, kansio] = process.argv.slice(2);
const askeleet = JSON.parse(readFileSync(skriptiPolku, "utf8"));
mkdirSync(kansio, { recursive: true });
const kromi = process.env.CHROME || join(homedir(), ".cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell");
const portti = 9300 + Math.floor(Math.random() * 500);
const selain = spawn(kromi, [`--remote-debugging-port=${portti}`, "--no-sandbox", "--disable-gpu", "--window-size=1600,950",
  `--user-data-dir=/tmp/superedit-kromi-${portti}`, "about:blank"], { stdio: "ignore" });
const odota = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const vastaukset = new Map();
const virheet = [];
async function yhdista() {
  for (let k = 0; k < 50; k++) {
    try {
      const sivut = await (await fetch(`http://127.0.0.1:${portti}/json`)).json();
      const sivu = sivut.find((s) => s.type === "page");
      if (sivu) return sivu.webSocketDebuggerUrl;
    } catch { /* käynnistyy vielä */ }
    await odota(200);
  }
  throw new Error("Selain ei käynnistynyt");
}
function kasky(method, params = {}) {
  return new Promise((valmis) => { const n = ++id; vastaukset.set(n, valmis); ws.send(JSON.stringify({ id: n, method, params })); });
}
try {
  ws = new WebSocket(await yhdista());
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (e) => {
    const d = JSON.parse(e.data);
    if (d.id && vastaukset.has(d.id)) { vastaukset.get(d.id)(d); vastaukset.delete(d.id); }
    if (d.method === "Runtime.exceptionThrown") virheet.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") virheet.push(d.params.args.map((a) => a.value ?? a.description).join(" "));
  });
  await kasky("Runtime.enable");
  await kasky("Page.enable");
  await kasky("Emulation.setDeviceMetricsOverride", { width: 1600, height: 950, deviceScaleFactor: 1, mobile: false });
  await kasky("Page.navigate", { url });
  await odota(1500);
  for (const a of askeleet) {
    if (a.odota) await odota(a.odota);
    if (a.js) {
      const r = await kasky("Runtime.evaluate", { expression: a.js, awaitPromise: true, returnByValue: true });
      const tulos = r.result?.exceptionDetails ? { virhe: r.result.exceptionDetails.exception?.description } : r.result?.result?.value;
      console.log(JSON.stringify({ js: a.js.slice(0, 60), tulos }));
      if (r.result?.exceptionDetails) virheet.push(r.result.exceptionDetails.exception?.description);
    }
    if (a.hiiri) {
      const [type, x, y, nappi = "left"] = a.hiiri;
      await kasky("Input.dispatchMouseEvent", { type, x, y, button: nappi, buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    }
    if (a.nappain) {
      await kasky("Input.dispatchKeyEvent", { type: "keyDown", key: a.nappain, text: a.nappain.length === 1 ? a.nappain : undefined });
      await kasky("Input.dispatchKeyEvent", { type: "keyUp", key: a.nappain });
    }
    if (a.kuva) {
      const r = await kasky("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(kansio, a.kuva), Buffer.from(r.result.data, "base64"));
    }
  }
} finally {
  console.log(JSON.stringify({ konsolivirheet: virheet }));
  ws?.close();
  selain.kill();
}
process.exit(virheet.length ? 1 : 0);
