"""Kokeilu-ROMin generointi, rakennus ja tarkistus ilman ikkunaa (snes9x-ydin)."""
import shutil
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
    def _rakenna_ja_aja(self, nimi, teksti=None, **asetukset):
        if teksti is None:
            teksti = malli.lue_huone(nimi)["teksti"]
        rom = kokeilu.rakenna(nimi, teksti, loki=lambda *_: None, **asetukset)
        try:
            self.assertTrue(rom.is_file())
            _, tiedot = emulaattori.aja_huoneeseen()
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
        rikki = h["teksti"].replace("koko 2 2", "koko 0 0")
        with self.assertRaises(kokeilu.KokeiluVirhe):
            kokeilu.rakenna("vali_1", rikki, loki=lambda *_: None)


if __name__ == "__main__":
    unittest.main()
