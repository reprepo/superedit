"""Staattisen GitHub Pages -tilan testit:
- rom.js laatastojen pikselitarkka vastaavuus supermodin huoneet_kuva.py:n kanssa (kaikki laatastot, Ceres, SMC-otsake, tg/_koulu.txt)
- staattinen_api.js huoneluvun ja huoneTekstiksi():n tavuntarkka vastaavuus editori/malli.py:n kanssa
- staattinen_testi.mjs yksikkötestit
"""
import hashlib
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import apu
from apu import malli, polut
from huoneet_pakkaus import pura


def _referenssi_laatasto_rgba(rom_bytes, numero, paletti=None, kopiot=None):
    """Puhdas Python-toteutus täsmälleen huoneet_kuva.Laatasto + editori/grafiikka.py:n kaavoilla (toimii myös ilman Pillow'ta)."""
    def tiedostokohta(osoite):
        return (osoite >> 16 & 0x7F) * 0x8000 + (osoite & 0x7FFF)

    def lue(osoite, pituus):
        k = tiedostokohta(osoite)
        return int.from_bytes(rom_bytes[k:k + pituus], "little")

    kohta = 0x8F0000 | lue(0x8FE7A7 + 2 * numero, 2)
    taulu_os, laatat_os, paletti_os = (lue(kohta + 3 * k, 3) for k in range(3))
    taulu = pura(rom_bytes, tiedostokohta(taulu_os))[0]
    if not 0x0F <= numero <= 0x14:
        taulu = pura(rom_bytes, tiedostokohta(0xB9A09D))[0].ljust(0x800, b"\0") + taulu
    vram = pura(rom_bytes, tiedostokohta(laatat_os))[0].ljust(0x5000, b"\0")[:0x5000] + pura(rom_bytes, tiedostokohta(0xB98000))[0]
    p = pura(rom_bytes, tiedostokohta(paletti_os))[0]
    varit = [tuple((v >> s & 31) * 255 // 31 for s in (0, 5, 10))
             for v in (p[k] | p[k + 1] << 8 for k in range(0, len(p) - 1, 2))]

    if paletti or kopiot:
        for n, vari in (paletti or {}).items():
            varit[int(n)] = tuple((vari >> s & 31) * 255 // 31 for s in (0, 5, 10))
        alkup = taulu
        taulu_muut = bytearray(alkup.ljust(0x2000, b"\0"))
        for uusi, (lahde, pois, lisaa) in (kopiot or {}).items():
            uusi = int(uusi)
            for k in range(0, 8, 2):
                sana = int.from_bytes(alkup[8 * lahde + k:8 * lahde + k + 2], "little")
                taulu_muut[8 * uusi + k:8 * uusi + k + 2] = (sana & ~pois & 0xFFFF | lisaa).to_bytes(2, "little")
        taulu = bytes(taulu_muut)

    rgba = bytearray(512 * 512 * 4)
    for k in range(0x400):
        tk = k * 8
        if tk + 8 > len(taulu):
            continue
        tx, ty = (k % 32) * 16, (k // 32) * 16
        for n in range(4):
            s = taulu[tk + 2 * n] | taulu[tk + 2 * n + 1] << 8
            num, pal = s & 0x3FF, s >> 10 & 7
            fx, fy = bool(s & 0x4000), bool(s & 0x8000)
            dx, dy = (n % 2) * 8, (n // 2) * 8
            d = vram[num * 32:num * 32 + 32].ljust(32, b"\0")
            for y in range(8):
                a, b, c, e = d[y * 2], d[y * 2 + 1], d[16 + y * 2], d[17 + y * 2]
                py = ty + dy + (7 - y if fy else y)
                for x in range(8):
                    siirto = 7 - x
                    v = (a >> siirto & 1) | (b >> siirto & 1) << 1 | (c >> siirto & 1) << 2 | (e >> siirto & 1) << 3
                    if v:
                        px = tx + dx + (7 - x if fx else x)
                        r, g, bl = varit[pal * 16 + v]
                        i = (py * 512 + px) * 4
                        rgba[i:i + 4] = bytes((r, g, bl, 255))
    return bytes(rgba)


@unittest.skipUnless(shutil.which("node"), "Node puuttuu")
class Staattinen(unittest.TestCase):
    def test_yksikot(self):
        ajo = subprocess.run(["node", str(apu.PROJEKTI / "testit/staattinen_testi.mjs"), "yksikot"],
                             capture_output=True, text=True)
        self.assertEqual(ajo.returncode, 0, ajo.stdout + ajo.stderr)

    @unittest.skipUnless(polut.ROM.is_file(), "Super Metroid ROM puuttuu")
    def test_laatastot_pikselitarkasti_samoja_kuin_python(self):
        rom_bytes = polut.ROM.read_bytes()
        koulu_paletti, koulu_kopiot = malli.tyyli("tg/_koulu.txt")
        tapaukset = [
            # Kaikki 29 pelin laatastoa (sis. Ceres 0x0F..0x14)
            *[{"nimi": f"laatasto_{n:02X}", "numero": n} for n in range(0x1D)],
            # Headerillinen SMC-ROM
            {"nimi": "smc_otsake_02", "numero": 0x02, "smcOtsake": True},
            {"nimi": "smc_otsake_ceres_10", "numero": 0x10, "smcOtsake": True},
            # tg/_koulu.txt mukautettu paletti ja kopiot
            {
                "nimi": "tg_koulu_0A",
                "numero": 0x0A,
                "paletti": {str(k): v for k, v in koulu_paletti.items()},
                "kopiot": {str(k): list(v) for k, v in koulu_kopiot.items()},
            },
        ]
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump(tapaukset, f)
            tapaukset_polku = f.name
        try:
            ajo = subprocess.run(
                ["node", str(apu.PROJEKTI / "testit/staattinen_testi.mjs"), "laatasto", str(polut.ROM), tapaukset_polku],
                capture_output=True, text=True, check=True,
            )
        finally:
            Path(tapaukset_polku).unlink()

        js_tulokset = {t["nimi"]: t for t in json.loads(ajo.stdout)}
        for t in tapaukset:
            with self.subTest(tapaus=t["nimi"]):
                py_rgba = _referenssi_laatasto_rgba(rom_bytes, t["numero"], t.get("paletti"), t.get("kopiot"))
                py_hash = hashlib.sha256(py_rgba).hexdigest()
                self.assertEqual(js_tulokset[t["nimi"]]["pituus"], len(py_rgba))
                self.assertEqual(js_tulokset[t["nimi"]]["sha256"], py_hash)

        # Jos Pillow on saatavilla, verrataan vielä suoraan editori/grafiikka.py:n laatasto_png:hen
        try:
            import io
            from PIL import Image
            from editori import grafiikka
            for n, pal, kop in ((0x00, {}, {}), (0x10, {}, {}), (0x0A, koulu_paletti, koulu_kopiot)):
                png = grafiikka.laatasto_png(n, pal, kop)
                kuva = Image.open(io.BytesIO(png)).convert("RGBA")
                nimi = "tg_koulu_0A" if pal else f"laatasto_{n:02X}"
                self.assertEqual(js_tulokset[nimi]["sha256"], hashlib.sha256(kuva.tobytes()).hexdigest())
        except ImportError:
            pass

    def test_huoneiden_luku_ja_teksti_vastaa_mallia(self):
        nimet = apu.kaikki_huoneet()
        py_huoneet = {n: malli.lue_huone(n) for n in nimet}

        # Rakennetaan muokkaustapauksia useille huonetyypeille
        muokkaukset = []
        for nimi in ("vali_1", "aloitus", "tg/walljump_1", "vali_4", "varjo"):
            h = py_huoneet[nimi]
            # 1. Muokkaamaton round-trip
            muokkaukset.append({
                "id": f"{nimi}:roundtrip",
                "pohja": h["teksti"],
                "muutos": {
                    "asetukset": h["asetukset"], "uudet_merkit": [],
                    "kartta": h["kartta"], "tausta": h["tausta"], "leimaukset": h["leimaukset"],
                },
            })
        # 2. Monipuolinen muokkaus: uusi merkki, asetuksen muutos/lisäys/poisto, leimaus
        v1 = py_huoneet["vali_1"]
        muokkaukset.append({
            "id": "vali_1:muokkaus",
            "pohja": v1["teksti"],
            "muutos": {
                "asetukset": [s for s in v1["asetukset"] if s[0] != "tehoste"] + [["valo", "9"]],
                "uudet_merkit": [["¤", "1A9hv kiintea"]],
                "kartta": ["¤" + v1["kartta"][0][1:], *v1["kartta"][1:]],
                "tausta": v1["tausta"],
                "leimaukset": [*v1["leimaukset"], {"kerros": "kartta", "x": 3, "y": 12, "nimi": "chozo", "h": True}],
            },
        })
        # 3. Huone ilman [merkit]-osiota saa uuden [merkit]-osion
        al = py_huoneet["aloitus"]
        muokkaukset.append({
            "id": "aloitus:uusi_merkki",
            "pohja": al["teksti"],
            "muutos": {
                "asetukset": al["asetukset"],
                "uudet_merkit": [["Z", "100 kiintea"]],
                "kartta": [*al["kartta"][:13], "Z" * 16, *al["kartta"][14:]],
                "tausta": al["tausta"],
                "leimaukset": al["leimaukset"],
            },
        })
        # 4. TG-huoneen muokkaus (leimaukset, merkki, koko)
        wj = py_huoneet["tg/walljump_1"]
        muokkaukset.append({
            "id": "tg/walljump_1:muokkaus",
            "pohja": wj["teksti"],
            "muutos": {
                "asetukset": wj["asetukset"],
                "uudet_merkit": [["!", "330 kiintea"]],
                "kartta": ["!" + wj["kartta"][0][1:], *wj["kartta"][1:]],
                "tausta": wj["tausta"],
                "leimaukset": wj["leimaukset"][:-1],
            },
        })

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump({"nimet": nimet, "muokkaukset": muokkaukset}, f)
            syote_polku = f.name
        try:
            ajo = subprocess.run(
                ["node", str(apu.PROJEKTI / "testit/staattinen_testi.mjs"), "huoneet", str(polut.HUONEET), syote_polku],
                capture_output=True, text=True, check=True,
            )
        finally:
            Path(syote_polku).unlink()

        tulos = json.loads(ajo.stdout)
        # 1. Kaikki 200+ huonetta luetaan täsmälleen samoin kuin malli.lue_huone()
        for nimi in nimet:
            with self.subTest(huone=nimi):
                py_h, js_h = py_huoneet[nimi], tulos["luetut"][nimi]
                for avain in ("nimi", "tyyppi", "teksti", "asetukset", "merkit", "leimat", "kartta", "tausta",
                              "leimaukset", "tyyli", "paletti", "kopiot", "virheet"):
                    self.assertEqual(js_h[avain], py_h[avain], f"{nimi}.{avain} eroaa")
                self.assertTrue(js_h["tarkistus"]["ok"], js_h["tarkistus"]["viesti"])

        # 2. Kaikki huoneTekstiksi-muunnokset täsmäävät tavulleen malli.huone_tekstiksi()-tulokseen
        for m, js_m in zip(muokkaukset, tulos["muokatut"]):
            with self.subTest(muokkaus=m["id"]):
                py_teksti = malli.huone_tekstiksi(m["pohja"], m["muutos"])
                self.assertEqual(js_m["teksti"], py_teksti)


if __name__ == "__main__":
    unittest.main()
