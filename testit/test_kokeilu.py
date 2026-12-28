"""Kokeilu-ROMin generointi, rakennus ja tarkistus ilman ikkunaa (snes9x-ydin)."""
import re
import shutil
import tempfile
import unittest
from pathlib import Path

import apu
from apu import huoneet, malli

from editori import emulaattori, kokeilu


class KokeiluAsm(unittest.TestCase):
    def _asm(self, nimi, **asetukset):
        kartta = huoneet.lue_kartta(malli.huoneen_polku(nimi))
        return kokeilu.kokeilu_asm(nimi, kartta, **asetukset)

    def test_valihuone_jalustat_ja_vihje(self):
        asm = self._asm("vali_5", paikka=(14, 28), jalustat=True, vihje=2)
        self.assertIn("LDA.W #Huone_Vali_5", asm)
        self.assertIn("LDA.W #Ovi_Vali_5", asm)
        self.assertIn("LDA.W #5\n    STA.L BR_Pomo", asm)
        self.assertIn("STA.L BR_Valinta", asm)
        self.assertIn("LDA.W #2\n    STA.L BR_VihjeLukko", asm)
        # x = 14*16+8 = 0xE8, y = 28*16-21 = 0x1AB
        self.assertIn("LDA.W #$00E8\n    STA.W SamusXPosition", asm)
        self.assertIn("LDA.W #$01AB\n    STA.W SamusYPosition", asm)

    def test_valihuone_ilman_jalustoja(self):
        asm = self._asm("vali_3", jalustat=False, vihje=0)
        self.assertIn("LDA.W #$0000\n    STA.L BR_Valinta", asm)
        self.assertIn("LDA.W #0\n    STA.L BR_VihjeLukko", asm)

    def test_aloitus_tulos_varjo_ja_tg(self):
        aloitus = self._asm("aloitus")
        self.assertIn("LDA.W #Huone_Aloitus", aloitus)
        self.assertIn("LDA.W #$0090\n    STA.W SamusXPosition", aloitus)
        self.assertIn("LDA.W #$00BB\n    STA.W SamusYPosition", aloitus)
        tulos = self._asm("tulos")
        self.assertIn("LDA.W #Huone_Tulos", tulos)
        varjo = self._asm("varjo")
        self.assertIn("LDA.W #Huone_Varjo", varjo)
        self.assertIn("JSL BR_AnnaKyvyt", varjo)
        tg = self._asm("tg/walljump_1")
        self.assertIn("JSL TG_AloitaListalta", tg)
        self.assertIn("LDA.W #0\n    LDX.W #$0000", tg)


class KokeiluRakennus(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Oma eristetty lähdekansio, etteivät testit ja käynnissä oleva Superedit-palvelin häiritse toisiaan
        cls._tmp_lahde = tempfile.TemporaryDirectory(prefix="superedit-testi-lahde-")
        cls.lahde = Path(cls._tmp_lahde.name) / "lahde"

    @classmethod
    def tearDownClass(cls):
        cls._tmp_lahde.cleanup()

    def _rakenna_ja_aja(self, nimi, teksti=None, **asetukset):
        if teksti is None:
            teksti = malli.lue_huone(nimi)["teksti"]
        rom = kokeilu.rakenna(nimi, teksti, loki=lambda *_: None, lahde=self.lahde, **asetukset)
        try:
            self.assertTrue(rom.is_file())
            _, tiedot = emulaattori.aja_huoneeseen(rom=rom, lahde=self.lahde)
            return tiedot
        finally:
            shutil.rmtree(rom.parent, ignore_errors=True)

    def test_vali5_omalla_aloituspaikalla_ja_muokkauksella(self):
        h = malli.lue_huone("vali_5")
        # Pieni muutos huoneeseen, jotta nähdään muokatun tekstin kääntyvän ROMiin
        uusi = malli.huone_tekstiksi(h["teksti"], {"asetukset": [["valo", "14"], *h["asetukset"]]})
        tiedot = self._rakenna_ja_aja("vali_5", uusi, paikka=(14, 28), jalustat=True, vihje=1)
        self.assertEqual(tiedot["GameState"], 8)
        self.assertEqual(tiedot["huone"], "Huone_Vali_5")
        self.assertEqual(tiedot["BR_Pomo"], 5)
        self.assertAlmostEqual(tiedot["x"], 14 * 16 + 8, delta=16)

    def test_aloitus_ja_varjo(self):
        aloitus = self._rakenna_ja_aja("aloitus")
        self.assertEqual(aloitus["GameState"], 8)
        self.assertEqual(aloitus["huone"], "Huone_Aloitus")
        varjo = self._rakenna_ja_aja("varjo")
        self.assertEqual(varjo["GameState"], 8)
        self.assertEqual(varjo["huone"], "Huone_Varjo")

    def test_tg_huone(self):
        tiedot = self._rakenna_ja_aja("tg/walljump_1")
        self.assertEqual(tiedot["GameState"], 8)
        self.assertEqual(tiedot["TG_Tila"], 1)
        self.assertEqual(tiedot["TG_Huone"], 0)

    def test_virheellinen_huone_ei_rakenna(self):
        h = malli.lue_huone("vali_1")
        rikki = re.sub(r"koko \d+ \d+", "koko 0 0", h["teksti"], count=1)
        with self.assertRaises(kokeilu.KokeiluVirhe):
            kokeilu.rakenna("vali_1", rikki, loki=lambda *_: None, lahde=self.lahde)

    def test_piilotettu_hajoava_palikka_hajoaa_pelissa(self):
        """Tavalliseksi kiviseinälaataksi (194) piilotettu ammuttava palikka (ammuttava 04) näkyy seinänä ja hajoaa ammuttaessa."""
        h = malli.lue_huone("vali_5")
        kartta = [list(r) for r in h["kartta"]]
        # Samus aloittaa ruudussa x=14, lattia y=28 (seisoo riveillä 25..27). Laitetaan eteen x=16, y=26..27 piilotettu
        # pysyvä ammuttava (laatta 194 = kiviseinä) ja y=25 tavallinen kiinteä kiviseinä (laatta 194) vertailuksi.
        # Siirretään viestiraja oikealle (x=30), jotta uusien kykyjen viestiboksi ei pysäytä Samusta.
        kartta[25][16] = "Ö"
        kartta[26][16] = "Ä"
        kartta[27][16] = "Ä"
        asetukset = [["viesti", "30"] if s[0] == "viesti" else s for s in h["asetukset"]]
        uusi = malli.huone_tekstiksi(h["teksti"], {
            "asetukset": asetukset,
            "uudet_merkit": [["Ö", "194 kiintea"], ["Ä", "194 ammuttava 04"]],
            "kartta": ["".join(r) for r in kartta],
        })
        rom = kokeilu.rakenna("vali_5", uusi, paikka=(14, 28), jalustat=False, vihje=0, loki=lambda *_: None, lahde=self.lahde)
        try:
            peli, tiedot = emulaattori.aja_huoneeseen(rom=rom, lahde=self.lahde)
            self.assertEqual(tiedot["GameState"], 8)
            leveys = peli.lue("RoomWidthBlocks")
            idx_kiintea = 25 * leveys + 16
            idx_piilo = 26 * leveys + 16
            # Ennen ampumista: molemmilla täsmälleen sama seinälaatan grafiikka (194), mutta eri fysiikka + BTS
            self.assertEqual(peli.lue(0x7F0002 + idx_kiintea * 2), 0x8194)
            self.assertEqual(peli.lue(0x7F0002 + idx_piilo * 2), 0xC194)
            self.assertEqual(peli.lue(0x7F6402 + idx_piilo, 1), 0x04)
            # Suljetaan mahdollisen uusien kykyjen viestiboksi ja käännytään oikealle kohti piilotettua palikkaa
            for _ in range(12):
                if peli.lue("Pose") != 0x9B:
                    break
                peli.aja(40)
                peli.paina("a")
            peli.aja(8, "oikea")
            peli.aja(4, "x")
            peli.aja(30)
            # Piilotettu palikka on hajonnut ilmaksi ($00FF), kiinteä seinä sen yläpuolella on yhä ehjä ($8194)
            self.assertEqual(peli.lue(0x7F0002 + idx_piilo * 2), 0x00FF)
            self.assertEqual(peli.lue(0x7F0002 + idx_kiintea * 2), 0x8194)
        finally:
            shutil.rmtree(rom.parent, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
