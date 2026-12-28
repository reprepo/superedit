"""Palvelimen rajapinta: huoneiden lista ja luku, laataston kuva, esikatselu, tallennus ja ristiriidat."""
import json
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import apu
from apu import polut

import superedit


class Palvelin(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory(prefix="superedit-palvelin-")
        cls.kansio = Path(cls._tmp.name) / "huoneet"
        shutil.copytree(apu.PROJEKTI / "huoneet", cls.kansio)
        cls._vanhat = polut.HUONEET, polut.VARMUUS
        polut.HUONEET, polut.VARMUUS = cls.kansio, Path(cls._tmp.name) / "varmuus"
        cls.palvelin = ThreadingHTTPServer(("127.0.0.1", 0), superedit.Kasittelija)
        cls.osoite = f"http://127.0.0.1:{cls.palvelin.server_address[1]}"
        threading.Thread(target=cls.palvelin.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.palvelin.shutdown()
        cls.palvelin.server_close()
        polut.HUONEET, polut.VARMUUS = cls._vanhat
        cls._tmp.cleanup()

    def hae(self, polku, runko=None):
        pyynto = urllib.request.Request(self.osoite + polku, data=None if runko is None else json.dumps(runko).encode(),
                                        headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(pyynto) as v:
                data = v.read()
                return v.status, (json.loads(data) if v.headers["Content-Type"].startswith("application/json") else data)
        except urllib.error.HTTPError as v:
            with v:
                return v.code, json.loads(v.read())

    def test_sivu_ja_tiedostot(self):
        koodi, sivu = self.hae("/")
        self.assertEqual(koodi, 200)
        self.assertIn("Superedit".encode(), sivu)
        self.assertEqual(self.hae("/staattinen/ydin.js")[0], 200)
        self.assertEqual(self.hae("/staattinen/../superedit.py")[0], 404)

    def test_huonelista(self):
        _, ryhmat = self.hae("/api/huoneet")
        self.assertEqual(ryhmat["Välihuoneet"], [f"vali_{n}" for n in range(1, 10)])
        self.assertEqual(sorted(ryhmat["Muut huoneet"]), ["aloitus", "tulos", "varjo"])
        self.assertIn("tg/walljump_1", ryhmat["Training Grounds (tg/)"])

    def test_huone_ja_laatasto(self):
        koodi, h = self.hae("/api/huone?nimi=tg/walljump_1")
        self.assertEqual(koodi, 200)
        self.assertEqual(h["tyyli"], "tg/_koulu.txt")
        self.assertEqual(h["merkit"]["B"]["lahde"], "tg/_koulu.txt")
        koodi, png = self.hae("/api/laatasto?n=0A&tyyli=tg/_koulu.txt")
        self.assertEqual(koodi, 200)
        self.assertTrue(png.startswith(b"\x89PNG"))
        self.assertEqual(self.hae("/api/huone?nimi=../../ROM")[0], 400)
        self.assertEqual(self.hae("/api/laatasto?n=1D")[0], 400)

    def test_esikatselu_ja_tallennus(self):
        _, h = self.hae("/api/huone?nimi=vali_6")
        muutos = {"asetukset": h["asetukset"], "uudet_merkit": [["¤", "1A9 kiintea"]],
                  "kartta": ["¤" + h["kartta"][0][1:]] + h["kartta"][1:], "tausta": h["tausta"], "leimaukset": h["leimaukset"]}
        koodi, d = self.hae("/api/esikatselu", {"nimi": "vali_6", "pohja": h["teksti"], "muutos": muutos})
        self.assertEqual(koodi, 200)
        self.assertTrue(d["tarkistus"]["ok"], d["tarkistus"]["viesti"])
        self.assertIn("¤ 1A9 kiintea", d["teksti"])
        koodi, d = self.hae("/api/tallenna", {"nimi": "vali_6", "pohja": h["teksti"], "muutos": muutos})
        self.assertEqual(koodi, 200, d)
        self.assertEqual(d["huone"]["merkit"]["¤"]["lahde"], "oma")
        self.assertTrue(Path(d["varmuuskopio"]).is_file())
        # Vanhalla pohjalla tallennus on ristiriita, ellei sitä pakoteta
        koodi, d = self.hae("/api/tallenna", {"nimi": "vali_6", "pohja": h["teksti"], "muutos": muutos})
        self.assertEqual(koodi, 409)
        self.assertTrue(d["ristiriita"])
        koodi, d = self.hae("/api/tallenna", {"nimi": "vali_6", "pohja": h["teksti"], "muutos": muutos, "pakota": True})
        self.assertEqual(koodi, 200)

    def test_virheellinen_tallennus_hylataan(self):
        _, h = self.hae("/api/huone?nimi=vali_8")
        muutos = {"kartta": ["€" + h["kartta"][0][1:]] + h["kartta"][1:]}
        koodi, d = self.hae("/api/tallenna", {"nimi": "vali_8", "pohja": h["teksti"], "muutos": muutos})
        self.assertEqual(koodi, 422)
        self.assertIn("ei ole määritelty", d["viesti"])
        self.assertEqual((self.kansio / "vali_8.txt").read_text(encoding="utf-8"), h["teksti"])

    def test_tarkista_kaikki(self):
        koodi, d = self.hae("/api/tarkista_kaikki", {})
        self.assertEqual(koodi, 200)
        self.assertTrue(d["ok"], [t for t in d["tulokset"] if not t["ok"]])
        self.assertGreater(len(d["tulokset"]), 200)

    def test_avaa_selain_wsl(self):
        with mock.patch.object(superedit, "on_wsl", return_value=True), \
             mock.patch.object(superedit.shutil, "which", side_effect=lambda n: "/mnt/c/cmd.exe" if n == "cmd.exe" else None), \
             mock.patch.object(superedit.subprocess, "Popen") as popen, \
             mock.patch.object(superedit.webbrowser, "open") as wb:
            self.assertTrue(superedit.avaa_selain("http://127.0.0.1:8765/"))
            popen.assert_called_once()
            self.assertEqual(popen.call_args[0][0], ["/mnt/c/cmd.exe", "/c", "start", "", "http://127.0.0.1:8765/"])
            wb.assert_not_called()

        with mock.patch.object(superedit, "on_wsl", return_value=True), \
             mock.patch.object(superedit.shutil, "which", side_effect=lambda n: "/usr/bin/wslview" if n == "wslview" else None), \
             mock.patch.object(superedit.subprocess, "Popen") as popen:
            self.assertTrue(superedit.avaa_selain("http://127.0.0.1:8765/"))
            self.assertEqual(popen.call_args[0][0], ["/usr/bin/wslview", "http://127.0.0.1:8765/"])

        with mock.patch.object(superedit, "on_wsl", return_value=False), \
             mock.patch.object(superedit.webbrowser, "open", return_value=True) as wb:
            self.assertTrue(superedit.avaa_selain("http://127.0.0.1:8765/"))
            wb.assert_called_once_with("http://127.0.0.1:8765/")


if __name__ == "__main__":
    unittest.main()
