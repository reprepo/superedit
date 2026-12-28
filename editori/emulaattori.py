"""Kokeilu-ROMin tarkistus ilman ikkunaa: ajaa ROMia supermodin testiajurilla (snes9x-ydin) ja kertoo, mihin huoneeseen peli päätyi.

    python -m editori.emulaattori <huone> [kuva.png]

Ajuri otetaan kokeilun lähdekansiosta (.valimuisti/lahde/testit/ajuri.py), joten supermodin pääkopioon ei kirjoiteta mitään.
"""
import os
import sys
from pathlib import Path

from . import kokeilu

PELAAMINEN = 8


def ajuri(lahde=None):
    os.environ["SUPERMOD_RAKENNETTU"] = "1"         # ROM on jo rakennettu: ajuri ei saa rakentaa sitä uudestaan
    testit = str(Path(lahde or kokeilu.LAHDE) / "testit")
    if testit not in sys.path:
        sys.path.insert(0, testit)
    import ajuri as a
    return a


def aja_huoneeseen(ruutuja=900, kuva=None, rom=None, lahde=None):
    """Käynnistää rakennetun kokeilu-ROMin ja ajaa, kunnes pelaaminen alkaa. Palauttaa (peli, tiedot)."""
    lahde = Path(lahde or kokeilu.LAHDE)
    a = ajuri(lahde)
    a.symbolit.cache_clear()
    rom_polku = Path(rom) if rom else (lahde / "rakennus/supermod.sfc")
    peli = a.Peli(rom_polku)
    if (rom_polku.parent / "supermod.sym").is_file():
        peli.symbolit = a.Symbolit(rom_polku.parent / "supermod.sym", rom_polku.parent / "alkup.sym")
    else:
        peli.symbolit = a.Symbolit(lahde / "rakennus/supermod.sym", lahde / "rakennus/alkup.sym")
    for _ in range(ruutuja // 10):
        peli.aja(10)
        if peli.lue("GameState") == PELAAMINEN:
            break
    peli.aja(60)
    huone = peli.lue("RoomPointer")
    nimet = {peli.osoite(n) & 0xFFFF: n for n in ("Huone_Aloitus", "Huone_Tulos", "Huone_Varjo",
                                                    *(f"Huone_Vali_{k}" for k in range(1, 10)))}
    tiedot = {"GameState": peli.lue("GameState"), "huone": nimet.get(huone, f"${huone:04X}"),
              "x": peli.lue("SamusXPosition"), "y": peli.lue("SamusYPosition"), "BR_Pomo": peli.lue("BR_Pomo"),
              "TG_Tila": peli.lue("TG_Tila"), "TG_Huone": peli.lue("TG_Huone")}
    if kuva:
        peli.kuva(kuva)
    return peli, tiedot


if __name__ == "__main__":
    print(aja_huoneeseen(kuva=sys.argv[1] if len(sys.argv) > 1 else None)[1])
