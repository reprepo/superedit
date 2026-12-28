"""Superedit: selainpohjainen Super Metroid -kenttäeditori supermodin huonetiedostoille.

    /home/reino/dev/supermod/tools/venv/bin/python superedit.py [--portti 8765] [--avaa]

Avaa sitten selaimessa http://127.0.0.1:8765/
"""
import argparse
import json
import mimetypes
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from editori import grafiikka, kokeilu, malli, polut

import huoneet  # noqa: E402  (polut lisää supermodin työkalut polkuun)


def tarkista_kaikki(kansio=None):
    """Jokainen huone erikseen ja koko kansio kerralla supermodin kääntäjällä (kuten rakennus). Palauttaa tulokset."""
    kansio = Path(kansio or polut.HUONEET)
    tulokset = []
    for ryhma in malli.huoneet_listana(kansio).values():
        for nimi in ryhma:
            polku = malli.huoneen_polku(nimi, kansio)
            tulokset.append(dict(malli.tarkista_teksti(nimi, polku.read_text(encoding="utf-8"), kansio), nimi=nimi))
    with tempfile.TemporaryDirectory(prefix="superedit-kaikki-") as tmp:
        try:
            huoneet.kaanna(kansio, tmp)
            tulokset.append({"nimi": "(koko kansio, huoneet.py)", "ok": True, "viesti": "Kaikki kartat kääntyvät yhdessä."})
        except huoneet.Karttavirhe as v:
            tulokset.append({"nimi": "(koko kansio, huoneet.py)", "ok": False, "viesti": str(v)})
    return tulokset


class Kasittelija(BaseHTTPRequestHandler):
    server_version = "Superedit/1.0"

    def log_message(self, muoto, *args):
        if "--hiljaa" not in sys.argv:
            sys.stderr.write("%s %s\n" % (self.address_string(), muoto % args))

    # --- vastaukset ---
    def _laheta(self, koodi, data, tyyppi="application/json; charset=utf-8"):
        if not isinstance(data, (bytes, bytearray)):
            data = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(koodi)
        self.send_header("Content-Type", tyyppi)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _virhe(self, koodi, viesti):
        self._laheta(koodi, {"ok": False, "viesti": viesti})

    def _runko(self):
        pituus = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(pituus).decode("utf-8") or "{}")

    # --- reitit ---
    def do_GET(self):
        osoite = urlparse(self.path)
        kysely = {k: v[0] for k, v in parse_qs(osoite.query).items()}
        try:
            if osoite.path in ("/", "/index.html"):
                return self._tiedosto(polut.STAATTINEN / "index.html")
            if osoite.path.startswith("/staattinen/"):
                return self._tiedosto(polut.STAATTINEN / osoite.path[len("/staattinen/"):])
            if osoite.path == "/api/huoneet":
                return self._laheta(200, malli.huoneet_listana())
            if osoite.path == "/api/huone":
                return self._laheta(200, malli.lue_huone(kysely.get("nimi", "")))
            if osoite.path == "/api/laatasto":
                paletti, kopiot = malli.tyyli(kysely.get("tyyli"))
                png = grafiikka.laatasto_png(int(kysely.get("n", "0"), 16), paletti, kopiot)
                return self._laheta(200, png, "image/png")
            self._virhe(404, "Ei löydy")
        except (malli.Virhe, ValueError, FileNotFoundError) as v:
            self._virhe(400, str(v))
        except Exception as v:  # noqa: BLE001
            traceback.print_exc()
            self._virhe(500, f"{type(v).__name__}: {v}")

    def do_POST(self):
        osoite = urlparse(self.path)
        try:
            runko = self._runko()
            nimi = runko.get("nimi", "")
            if osoite.path == "/api/esikatselu":
                teksti = malli.huone_tekstiksi(runko["pohja"], runko["muutos"])
                return self._laheta(200, {"teksti": teksti, "tarkistus": malli.tarkista_teksti(nimi, teksti)})
            if osoite.path == "/api/tallenna":
                polku = malli.huoneen_polku(nimi)
                nykyinen = polku.read_text(encoding="utf-8") if polku.is_file() else ""
                if nykyinen != runko["pohja"] and not runko.get("pakota"):
                    return self._laheta(409, {"ok": False, "ristiriita": True, "viesti":
                                              "Tiedosto on muuttunut levyllä sen jälkeen, kun avasit sen. Tallennetaanko silti?"})
                teksti = malli.huone_tekstiksi(runko["pohja"], runko["muutos"])
                tulos = malli.tallenna(nimi, teksti)
                if tulos["ok"]:
                    tulos["huone"] = malli.lue_huone(nimi)
                return self._laheta(200 if tulos["ok"] else 422, tulos)
            if osoite.path == "/api/kokeile":
                teksti = malli.huone_tekstiksi(runko["pohja"], runko["muutos"])
                loki = []
                rom = kokeilu.rakenna(nimi, teksti, runko.get("paikka"), runko.get("jalustat"), int(runko.get("vihje") or 0),
                                      loki=loki.append)
                if runko.get("kaynnista", True):
                    kokeilu.kaynnista(rom)
                    loki.append("Snes9x käynnistetty.")
                return self._laheta(200, {"ok": True, "rom": str(rom), "viesti": "\n".join(loki)})
            if osoite.path == "/api/tarkista_kaikki":
                tulokset = tarkista_kaikki()
                return self._laheta(200, {"ok": all(t["ok"] for t in tulokset), "tulokset": tulokset})
            self._virhe(404, "Ei löydy")
        except kokeilu.KokeiluVirhe as v:
            self._virhe(422, str(v))
        except (malli.Virhe, ValueError, KeyError) as v:
            self._virhe(400, f"{type(v).__name__}: {v}")
        except Exception as v:  # noqa: BLE001
            traceback.print_exc()
            self._virhe(500, f"{type(v).__name__}: {v}")

    def _tiedosto(self, polku):
        polku = Path(polku).resolve()
        if polut.STAATTINEN.resolve() not in polku.parents or not polku.is_file():
            return self._virhe(404, "Ei löydy")
        tyyppi = mimetypes.guess_type(polku.name)[0] or "application/octet-stream"
        if tyyppi.startswith("text/") or tyyppi.endswith("javascript"):
            tyyppi += "; charset=utf-8"
        self._laheta(200, polku.read_bytes(), tyyppi)


def on_wsl():
    if os.environ.get("WSL_DISTRO_NAME") or os.environ.get("WSL_INTEROP"):
        return True
    try:
        return "microsoft" in Path("/proc/version").read_text(encoding="utf-8", errors="ignore").lower()
    except OSError:
        return False


def avaa_selain(url):
    """Avaa URL:n selaimeen. WSL:ssä käytetään Windowsin selainta, koska gio/xdg-open epäonnistuu usein."""
    if on_wsl():
        if wslview := shutil.which("wslview"):
            subprocess.Popen([wslview, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
        if cmd := shutil.which("cmd.exe"):
            cwd = "/mnt/c" if Path("/mnt/c").is_dir() else None
            subprocess.Popen([cmd, "/c", "start", "", url], cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
        if explorer := shutil.which("explorer.exe"):
            subprocess.Popen([explorer, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
    return webbrowser.open(url)


def main():
    parseri = argparse.ArgumentParser(description="Superedit-kenttäeditorin palvelin")
    parseri.add_argument("--portti", type=int, default=8765)
    parseri.add_argument("--osoite", default="127.0.0.1")
    parseri.add_argument("--avaa", action="store_true", help="avaa editorin selaimeen")
    parseri.add_argument("--hiljaa", action="store_true", help="ei pyyntölokia")
    valinnat = parseri.parse_args()
    for tarvittava in (polut.ROM, polut.TYOKALUT / "huoneet.py", polut.SNES9X):
        if not Path(tarvittava).exists():
            sys.exit(f"Puuttuu: {tarvittava}")
    kokeilu.vanhat_pois()
    palvelin = ThreadingHTTPServer((valinnat.osoite, valinnat.portti), Kasittelija)
    url = f"http://{valinnat.osoite}:{valinnat.portti}/"
    print(f"Superedit käynnissä: {url}\nHuoneet: {polut.HUONEET}\nLopetus: Ctrl+C", flush=True)
    if valinnat.avaa:
        threading.Timer(0.5, lambda: avaa_selain(url)).start()
    try:
        palvelin.serve_forever()
    except KeyboardInterrupt:
        print("\nLopetettu.")


if __name__ == "__main__":
    main()
