"""Huonetiedoston luku ja tallennus: round-trip kaikille huoneille ja muokattujen huoneiden kääntyminen supermodin kääntäjällä."""
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import apu
from apu import huoneet, malli, polut


def editorin_muutos(h):
    """Muutos, jonka editori lähettää, kun mitään ei ole muokattu."""
    return {"asetukset": h["asetukset"], "uudet_merkit": [], "kartta": h["kartta"], "tausta": h["tausta"], "leimaukset": h["leimaukset"]}


class Kansio(unittest.TestCase):
    """Jokainen testi saa oman kopion huonekansiosta."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory(prefix="superedit-testi-")
        self.kansio = Path(self._tmp.name) / "huoneet"
        shutil.copytree(polut.HUONEET, self.kansio)
        self.varmuus = Path(self._tmp.name) / "varmuus"

    def tearDown(self):
        self._tmp.cleanup()


class RoundTrip(Kansio):
    def test_muokkaamaton_teksti_sailyy_tavulleen(self):
        for nimi in apu.kaikki_huoneet():
            with self.subTest(nimi=nimi):
                h = malli.lue_huone(nimi, self.kansio)
                self.assertEqual(malli.huone_tekstiksi(h["teksti"], editorin_muutos(h)), h["teksti"])

    def test_kaikki_huoneet_luetaan_ja_kaantyvat(self):
        nimet = apu.kaikki_huoneet()
        self.assertTrue({f"vali_{n}" for n in range(1, 10)} | {"aloitus", "tulos", "varjo"} <= set(nimet))
        self.assertGreater(sum(n.startswith("tg/") for n in nimet), 100)
        for nimi in nimet:
            with self.subTest(nimi=nimi):
                h = malli.lue_huone(nimi, self.kansio)
                self.assertEqual(h["virheet"], [])
                self.assertTrue(h["tarkistus"]["ok"], h["tarkistus"]["viesti"])

    def test_tallennettu_kansio_kaantyy_kokonaan(self):
        """Tallennetaan jokainen huone editorin kautta ja käännetään koko kansio kuten rakennus (huoneet.kaanna)."""
        for nimi in apu.kaikki_huoneet():
            h = malli.lue_huone(nimi, self.kansio)
            teksti = malli.huone_tekstiksi(h["teksti"], editorin_muutos(h))
            malli.huoneen_polku(nimi, self.kansio).write_text(teksti, encoding="utf-8")
        with tempfile.TemporaryDirectory() as ulos:
            huoneet.kaanna(self.kansio, ulos)
            self.assertTrue((Path(ulos) / "vali_tiedot.asm").is_file())
            self.assertTrue((Path(ulos) / "tg_tyyli.asm").is_file())


class Muokkaus(Kansio):
    def muokkaa(self, nimi, muuta):
        h = malli.lue_huone(nimi, self.kansio)
        m = editorin_muutos(h)
        m = {k: (list(v) if isinstance(v, list) else v) for k, v in m.items()}
        muuta(h, m)
        teksti = malli.huone_tekstiksi(h["teksti"], m)
        tulos = malli.tarkista_teksti(nimi, teksti, self.kansio)
        self.assertTrue(tulos["ok"], f"{nimi}: {tulos['viesti']}\n{teksti}")
        return teksti, huoneet.lue_kartta(self._kirjoita(nimi, teksti))

    def _kirjoita(self, nimi, teksti):
        polku = malli.huoneen_polku(nimi, self.kansio)
        polku.write_text(teksti, encoding="utf-8")
        return polku

    def test_uusi_merkki_ja_laatta_jokaiseen_valihuoneeseen(self):
        for n in range(1, 10):
            nimi = f"vali_{n}"
            with self.subTest(nimi=nimi):
                def muuta(h, m):
                    m["uudet_merkit"] = [["¤", "1A9hv kiintea"]]
                    rivi = list(m["kartta"][0])
                    rivi[0] = "¤"
                    m["kartta"][0] = "".join(rivi)
                teksti, kartta = self.muokkaa(nimi, muuta)
                self.assertIn("¤ 1A9hv kiintea", teksti)
                self.assertEqual(kartta.etuala[0][0], (0x1A9 | 0x400 | 0x800 | 0x8000, 0))

    def test_kommentit_sailyvat_kun_vihjetta_siirretaan(self):
        h0 = malli.lue_huone("vali_1", self.kansio)
        # Etsitään jokin ilmaruutu, jotta testi ei riipu käyttäjän vali_1-muokkauksista
        ilma = next((x, y) for y, r in enumerate(h0["kartta"]) for x, m in enumerate(r) if m == ".")
        def muuta(h, m):
            m["asetukset"] = [s if s[:2] != ["vihje", "1"] else ["vihje", "1", str(ilma[0]), str(ilma[1])] for s in m["asetukset"]]
        teksti, _ = self.muokkaa("vali_1", muuta)
        rivit = teksti.splitlines()
        k = rivit.index(f"vihje 1 {ilma[0]} {ilma[1]}")
        self.assertTrue(rivit[k - 1].startswith("# Helppo"))
        self.assertIn("# Vaikea: vasemman oven yllä ammuttava katto, seinähypyillä ylös ja mockball murenevan lattian yli", rivit)

    def test_asetus_lisataan_ja_poistetaan(self):
        def muuta(h, m):
            m["asetukset"] = [s for s in m["asetukset"] if s[0] != "tehoste"] + [["valo", "9"]]
        teksti, _ = self.muokkaa("vali_1", muuta)
        self.assertNotIn("tehoste", teksti)
        alku = teksti.split("[merkit]")[0]
        self.assertIn("valo 9\n", alku)

    def test_ovi_siirtyy(self):
        def muuta(h, m):
            m["asetukset"] = [["ovi", "oikea", "26", "1"] if s[:2] == ["ovi", "oikea"] else s for s in m["asetukset"]]
        _, kartta = self.muokkaa("vali_1", muuta)
        self.assertIn(("oikea", 26, 1), kartta.ovien_paikat)

    def test_leimaus_lisataan_ja_peilataan(self):
        def muuta(h, m):
            m["leimaukset"] = m["leimaukset"] + [{"kerros": "kartta", "x": 3, "y": 12, "nimi": "chozo", "h": True}]
        teksti, _ = self.muokkaa("vali_1", muuta)
        self.assertTrue(teksti.rstrip().endswith("3 12 chozo h"))

    def test_leimaukset_osio_luodaan(self):
        self.assertNotIn("[leimaukset]", malli.lue_huone("vali_4", self.kansio)["teksti"])

        def muuta(h, m):
            m["leimaukset"] = [{"kerros": "tausta", "x": 1, "y": 3, "nimi": "tyhja", "h": False}]
        h = malli.lue_huone("vali_4", self.kansio)
        self._kirjoita("vali_4", h["teksti"].replace("[kartta]", "[leimat]\ntyhja:\n2F3\n\n[kartta]"))
        teksti, kartta = self.muokkaa("vali_4", muuta)
        self.assertTrue(teksti.endswith("\n\n[leimaukset]\ntausta 1 3 tyhja\n"), teksti[-200:])
        self.assertEqual(kartta.tausta[3][1][0] & 0x3FF, 0x2F3)

    def test_merkit_osio_luodaan_huoneeseen_jolla_vain_merkisto(self):
        def muuta(h, m):
            m["uudet_merkit"] = [["Z", "100 kiintea"]]
            m["kartta"][13] = "Z" * 16
        teksti, kartta = self.muokkaa("aloitus", muuta)
        self.assertIn("[merkit]\nZ 100 kiintea\n\n[kartta]", teksti)
        self.assertEqual(kartta.etuala[13][5][0] & 0x3FF, 0x100)

    def test_tausta_luodaan(self):
        h = malli.lue_huone("tg/walljump_1", self.kansio)
        alku, osiot, loppu = malli.jaa(h["teksti"])
        osiot = [[n, [r for r in rivit if not r.startswith("tausta ")]] for n, rivit in osiot if n != "tausta"]
        teksti = malli.yhdista(alku, osiot, loppu)
        self._kirjoita("tg/walljump_1", teksti)
        h = malli.lue_huone("tg/walljump_1", self.kansio)
        self.assertIsNone(h["tausta"])
        m = editorin_muutos(h)
        m["tausta"] = ["," * 32] * 32
        uusi = malli.huone_tekstiksi(teksti, m)
        self.assertLess(uusi.index("[kartta]"), uusi.index("[tausta]"))
        self.assertLess(uusi.index("[tausta]"), uusi.index("[leimaukset]"))
        tulos = malli.tarkista_teksti("tg/walljump_1", uusi, self.kansio)
        self.assertTrue(tulos["ok"], tulos["viesti"])

    def test_koko_muuttuu(self):
        def muuta(h, m):
            m["asetukset"] = [["koko", "3", "2"] if s[0] == "koko" else s for s in m["asetukset"]]
            m["kartta"] = [r + "A" * 16 for r in m["kartta"]]
            m["tausta"] = [r + "a" * 16 for r in m["tausta"]]
        _, kartta = self.muokkaa("vali_3", muuta)
        self.assertEqual((kartta.leveys, kartta.korkeus), (3, 2))

    def test_virheellinen_huone_ei_tallennu(self):
        h = malli.lue_huone("vali_2", self.kansio)
        m = editorin_muutos(h)
        m["kartta"] = list(m["kartta"])
        m["kartta"][5] = "€" + m["kartta"][5][1:]
        teksti = malli.huone_tekstiksi(h["teksti"], m)
        tulos = malli.tallenna("vali_2", teksti, self.kansio, self.varmuus)
        self.assertFalse(tulos["ok"])
        self.assertIn("'€' ei ole määritelty", tulos["viesti"])
        self.assertEqual(malli.huoneen_polku("vali_2", self.kansio).read_text(encoding="utf-8"), h["teksti"])

    def test_vihje_seinan_sisalla_ei_kelpaa(self):
        h = malli.lue_huone("vali_1", self.kansio)
        m = editorin_muutos(h)
        m["asetukset"] = [["vihje", "1", "0", "31"] if s[:2] == ["vihje", "1"] else s for s in m["asetukset"]]
        tulos = malli.tarkista_teksti("vali_1", malli.huone_tekstiksi(h["teksti"], m), self.kansio)
        self.assertFalse(tulos["ok"])
        self.assertIn("seinän sisällä", tulos["viesti"])

    def test_tallennus_tekee_varmuuskopion(self):
        h = malli.lue_huone("vali_7", self.kansio)
        m = editorin_muutos(h)
        m["asetukset"] = m["asetukset"] + [["valo", "10"]]
        teksti = malli.huone_tekstiksi(h["teksti"], m)
        tulos = malli.tallenna("vali_7", teksti, self.kansio, self.varmuus)
        self.assertTrue(tulos["ok"], tulos["viesti"])
        kopiot = list(self.varmuus.glob("vali_7.*.txt"))
        self.assertEqual(len(kopiot), 1)
        self.assertEqual(kopiot[0].read_text(encoding="utf-8"), h["teksti"])
        self.assertEqual(malli.huoneen_polku("vali_7", self.kansio).read_text(encoding="utf-8"), teksti)
        self.assertFalse(list(self.kansio.glob(".*.tallennus")))
        tg = malli.lue_huone("tg/mockball_2", self.kansio)
        self.assertTrue(malli.tallenna("tg/mockball_2", tg["teksti"] + "\n", self.kansio, self.varmuus)["ok"])
        self.assertTrue(list(self.varmuus.glob("tg/mockball_2.*.txt")))

    def test_huoneen_nimi_tarkistetaan(self):
        for nimi in ("../ROM", "vali_1.txt", "tg/../x", "a/b/c", ""):
            with self.subTest(nimi=nimi), self.assertRaises(malli.Virhe):
                malli.huoneen_polku(nimi, self.kansio)
        self.assertNotIn("_chozo", apu.kaikki_huoneet())

    def test_kaikki_erikoispalikat_ja_piilotetut_kaantyvat(self):
        """Jokainen ydin.js:n erikoispalikka kääntyy huoneet.py:llä sekä CRE-laatalla että tavalliseksi seinäksi piilotettuna."""
        skripti = (
            "import * as Y from './staattinen/ydin.js';"
            "const ulos = [];"
            "for (const p of Y.ERIKOISPALIKAT) {"
            "  const cre = Y.erikoispalikkaRuutu(p);"
            "  ulos.push({ id: p.id, teksti: Y.muotoileMerkki([cre]), sana: cre[0], bts: cre[1] });"
            "  if (p.hajoava) {"
            "    const piil = Y.erikoispalikkaRuutu(p, 0x194 | Y.PEILI_X);"
            "    ulos.push({ id: p.id + '_piilotettu', teksti: Y.muotoileMerkki([piil]), sana: piil[0], bts: piil[1] });"
            "  }"
            "}"
            "console.log(JSON.stringify(ulos));"
        )
        ajo = subprocess.run(["node", "--input-type=module", "-e", skripti], cwd=polut.PROJEKTI, capture_output=True, text=True, check=True)
        palikat = json.loads(ajo.stdout)
        self.assertGreaterEqual(len(palikat), 40)

        h = malli.lue_huone("varjo", self.kansio)
        kaytossa = set(h["merkit"]) | {"#", " "}
        vapaat = [c for c in "ÄÖÅäöåÀÁÂÃÈÉÊËÌÍÎÏÑÒÓÔÕØÙÚÛÜÝàáâãèéêëìíîïñòóôõøùúûüýÿÆæÇçÐðÞþß¡¿£¥§µ¶¤¢©®°±²³¹¼½¾×÷" if c not in kaytossa]
        self.assertGreaterEqual(len(vapaat), len(palikat))

        leveys = len(h["kartta"][0])

        def muuta(h_, m):
            m["uudet_merkit"] = [[vapaat[i], p["teksti"]] for i, p in enumerate(palikat)]
            rivit = [list(r) for r in m["kartta"]]
            for i in range(len(palikat)):
                y, x = divmod(i, leveys)
                rivit[y][x] = vapaat[i]
            m["kartta"] = ["".join(r) for r in rivit]

        _, kartta = self.muokkaa("varjo", muuta)
        for i, p in enumerate(palikat):
            with self.subTest(palikka=p["id"]):
                y, x = divmod(i, leveys)
                self.assertEqual(kartta.etuala[y][x], (p["sana"], p["bts"]))


if __name__ == "__main__":
    unittest.main()
