"""Testien yhteiset apufunktiot."""
import json
import sys
from pathlib import Path

PROJEKTI = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJEKTI))

from editori import malli, polut  # noqa: E402
import huoneet  # noqa: E402


def kaikki_huoneet():
    return [n for ryhma in malli.huoneet_listana().values() for n in ryhma]


def editorin_tila(h, kansio=None):
    """lue_huone:n tulos ydin.js:n ratkaise()-funktion syötteeksi, samalla tavalla kuin editori.js tekee."""
    asetukset = h["asetukset"]
    koko = next(s for s in asetukset if s[0] == "koko") if any(s[0] == "koko" for s in asetukset) else None
    leveys, korkeus = (int(koko[1]) * 16, int(koko[2]) * 16) if koko else (16, 16)
    ovet = [{"puoli": s[1], "rivi": int(s[2]), "numero": int(s[3])} for s in asetukset if s[0] == "ovi" and len(s) == 4]
    return {"leveys": leveys, "korkeus": korkeus, "merkit": h["merkit"], "kartta": h["kartta"], "tausta": h["tausta"],
            "leimaukset": h["leimaukset"], "leimat": h["leimat"], "ovet": ovet, "umpinainen": bool(h["kopiot"])}


def vertailuaineisto(nimet=None):
    tulos = []
    for nimi in nimet or kaikki_huoneet():
        h = malli.lue_huone(nimi)
        kartta = huoneet.lue_kartta(malli.huoneen_polku(nimi))
        tulos.append({"nimi": nimi, "tila": editorin_tila(h),
                      "etu": [[s, b] for rivi in kartta.etuala for s, b in rivi],
                      "tau": [[s & 0xFFF, b] for rivi in kartta.tausta for s, b in rivi] if kartta.tausta else None})
    return json.dumps(tulos)
