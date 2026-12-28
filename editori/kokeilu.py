"""Kokeile pelissä: rakentaa supermodin väliaikaiseen kansioon käyttäjän huoneilla ja avaa sen Snes9x-ikkunaan.

Lähdekoodi otetaan supermodin päähaarasta komennolla git archive (pääkopioon ei kirjoiteta mitään) kansioon
.valimuisti/lahde. Rakennukseen lisätään tiedosto src/kokeilu.asm, joka hyppää käynnistyksessä suoraan muokattavaan huoneeseen:

- GameState 0 (käynnistys ja soft reset) asettaa oletusnäppäimet, aloittaa boss rush -kierroksen ja menee suoraan pelin lataukseen.
- Lataus (sama kohta, jonka modi on jo korvannut BR_LataaAloituspaikalla) vaihtaa huoneen, oven ja Samuksen paikan.
- Training Groundsin huone aloitetaan kuten listalta (TG_AloitaListalta).
"""
import fcntl
import os
import re
import shutil
import subprocess
import tarfile
import io
import tempfile
import threading
import time
from pathlib import Path

from . import malli, polut

LAHDE = polut.VALIMUISTI / "lahde"
_lukko = threading.Lock()
KOODI = "$FF8000"               # vapaata ROMia: modin lohkot loppuvat pankkiin $EF (src/muisti.asm)
OVI_X, OVI_Y = 0x30, 0x8B       # Samus oven edessä, kun oven ylin rivi on 6 (!Huone_OviX, !Huone_OviY)
SAMUKSEN_JALAT = 21             # seisovan Samuksen keskikohdasta lattiaan
ALKU_X, ALKU_Y = 0x90, 0xBB     # aloituskammion alkupaikka
# Välihuoneen valinnan kyky, kun jalustat pakotetaan näkyviin (sama kuin supermodin testit/huoneapu.py:n kuvissa)
KYVYT = {1: 4, 2: 4, 3: 4, 4: 9, 5: 6, 6: 12, 7: 13, 8: 15, 9: 14}
NAPIT = (("UpBinding", 0x0800), ("DownBinding", 0x0400), ("LeftBinding", 0x0200), ("RightBinding", 0x0100),
         ("JumpBinding", 0x0080), ("DashBinding", 0x8000), ("ShotBinding", 0x0040), ("ItemCancelBinding", 0x4000),
         ("ItemSelectBinding", 0x2000), ("AimUpBinding", 0x0010), ("AimDownBinding", 0x0020))


class KokeiluVirhe(Exception):
    pass


def _aja(komento, cwd=None, aikaraja=600):
    tulos = subprocess.run([str(k) for k in komento], cwd=cwd, capture_output=True, text=True, timeout=aikaraja)
    if tulos.returncode:
        raise KokeiluVirhe((tulos.stdout + tulos.stderr).strip() or f"{komento[0]} epäonnistui")
    return tulos.stdout


def paahaaran_versio():
    return _aja(["git", "-C", polut.SUPERMOD, "rev-parse", "main"]).strip()


def valmistele_lahde(lahde=None):
    """Supermodin päähaaran lähdekoodi kansioon lahde (oletus .valimuisti/lahde). Puretaan uudestaan vain, kun päähaara muuttuu."""
    lahde = Path(lahde or LAHDE)
    versio = paahaaran_versio()
    merkki = lahde / ".versio"
    if merkki.is_file() and merkki.read_text().strip() == versio and (lahde / "huoneet.alkup").is_dir():
        return lahde
    if lahde.exists():
        shutil.rmtree(lahde)
    lahde.mkdir(parents=True)
    arkisto = subprocess.run(["git", "-C", str(polut.SUPERMOD), "archive", "--format=tar", versio], capture_output=True, check=True).stdout
    with tarfile.open(fileobj=io.BytesIO(arkisto)) as tar:
        tar.extractall(lahde, filter="data")
    # Disassemblyn nimet ovat samat joka rakennuksessa: valmiit kopiot säästävät yhden asar-ajon.
    rakennus = polut.SUPERMOD / "rakennus"
    (lahde / "rakennus/generoitu").mkdir(parents=True, exist_ok=True)
    for lahde_t, kohde in ((rakennus / "alkup.sym", lahde / "rakennus/alkup.sym"),
                           (rakennus / "generoitu/alkup.asm", lahde / "rakennus/generoitu/alkup.asm")):
        if lahde_t.is_file():
            shutil.copy(lahde_t, kohde)
    shutil.copy(lahde / "src/paa.asm", lahde / "src/paa.asm.alkup")
    shutil.copytree(lahde / "huoneet", lahde / "huoneet.alkup")
    merkki.write_text(versio)
    return lahde


def _ovirivi(kartta, puoli="vasen"):
    return next((rivi for p, rivi, _ in kartta.ovien_paikat if p == puoli), None)


def aloituspaikka(kartta, paikka=None):
    """Samuksen paikka pikseleinä: annettu laatta (x, lattian rivi) tai vasemman oven edusta, muuten oikean."""
    if paikka:
        x, y = paikka
        return x * 16 + 8, y * 16 - SAMUKSEN_JALAT
    if kartta.nimi == "aloitus":
        return ALKU_X, ALKU_Y
    rivi = _ovirivi(kartta, "vasen")
    if rivi is not None:
        return OVI_X, rivi * 16 + OVI_Y - 6 * 16
    rivi = _ovirivi(kartta, "oikea")
    if rivi is not None:
        return kartta.laattoja[0] * 16 - OVI_X, rivi * 16 + OVI_Y - 6 * 16
    return ALKU_X, ALKU_Y


def kokeilu_asm(nimi, kartta, paikka=None, jalustat=None, vihje=0):
    """src/kokeilu.asm: käynnistys suoraan huoneeseen nimi ('vali_3', 'aloitus', 'tg/walljump_1'...)."""
    rivit = ["; Superedit: kokeilu-ROM, joka käynnistyy suoraan muokattavaan huoneeseen. Ei kuulu modiin.",
             "pushpc", "org GameState_0_ResetStart", "    JSL Kokeilu_Alku", "    RTS",
             "org $82805B                 ; pelin lataus: modissa JSL BR_LataaAloituspaikka", "    JSL Kokeilu_Lataa",
             f"org {KOODI}", "Kokeilu_Alku:", "    PHP", "    REP #$30"]
    rivit += [f"    LDA.W #${arvo:04X} : STA.W {nimi_}" for nimi_, arvo in NAPIT]
    rivit += ["    STZ.W AltText", "    STZ.W Moonwalk", "    STZ.W IconCancel", "    LDA.W #$0000", "    STA.L BR_Vaikea"]
    if nimi.startswith("tg/"):
        import tg
        numero = tg.huoneen_numero(nimi.split("/")[1])
        rivit += [f"    LDA.W #{numero}", "    LDX.W #$0000", "    JSL TG_AloitaListalta", "    PLP", "    RTL",
                  "Kokeilu_Lataa:", "    JML BR_LataaAloituspaikka"]
        return "\n".join(rivit + [f"warnpc {KOODI}+$1000", "pullpc", ""])

    rivit += ["    STA.L TG_Tila", "    LDA.W #$0001", "    STA.L BR_Tila", "    JSL BR_AlustaKierros",
              "    LDA.W #$0006", "    STA.W GameState", "    PLP", "    RTL", "",
              "Kokeilu_Lataa:", "    JSL BR_LataaAloituspaikka", "    PHP", "    REP #$30", "    LDA.L TG_Tila", "    BEQ +",
              "    PLP", "    RTL", "+"]
    x, y = aloituspaikka(kartta, paikka)
    if nimi == "varjo":
        rivit += ["    JSL BR_AnnaKyvyt"]
    if nimi.startswith("vali_"):
        n = int(nimi.split("_")[1])
        huone, ovi, pomo = f"Huone_Vali_{n}", f"Ovi_Vali_{n}", n
    elif nimi == "tulos":
        huone, ovi, pomo = "Huone_Tulos", "Ovi_HuoneTulos", 9
    elif nimi == "varjo":
        huone, ovi, pomo = "Huone_Varjo", "Ovi_Varjo", 9
    else:
        huone, ovi, pomo = "Huone_Aloitus", "Ovi_Aloitukseen", 0
    if pomo:
        rivit += [f"    LDA.W #{pomo}", "    STA.L BR_Pomo"]
    if nimi == "varjo":
        rivit += ["    JSL BR_AnnaKyvyt"]
    if nimi.startswith("vali_"):
        rivit += ["    JSL BR_AnnaKyvyt"]
        if jalustat:
            rivit += ["    LDA.W #$0001", "    STA.L BR_Valinta", "    LDA.W #$0000", "    STA.L BR_Valittu",
                      f"    LDA.W #{KYVYT.get(pomo, 4)}", "    STA.L BR_ValintaKyky"]
        elif jalustat is not None:
            rivit += ["    LDA.W #$0000", "    STA.L BR_Valinta", "    STA.L BR_ValintaKyky"]
        rivit += [f"    LDA.W #{int(vihje)}", "    STA.L BR_VihjeLukko"]
    leveys, korkeus = kartta.laattoja
    kamera_x = min(max(x - 128, 0), leveys * 16 - 256) // 256 * 256
    kamera_y = min(max(y - 112, 0), korkeus * 16 - 256) // 256 * 256
    rivit += [f"    LDA.W #{huone}", "    STA.W RoomPointer", f"    LDA.W #{ovi}", "    STA.W DoorPointer",
              f"    LDA.W #${x:04X}", "    STA.W SamusXPosition", "    STA.W SamusPreviousXPosition",
              f"    LDA.W #${y:04X}", "    STA.W SamusYPosition", "    STA.W SamusPreviousYPosition",
              f"    LDA.W #${kamera_x:04X}", "    STA.W Layer1XPosition", "    STA.B DP_BG1XScroll",
              f"    LDA.W #${kamera_y:04X}", "    STA.W Layer1YPosition", "    STA.B DP_BG1YScroll",
              "    STZ.W BG1XOffset", "    STZ.W BG1YOffset", "    PLP", "    RTL",
              f"warnpc {KOODI}+$1000", "pullpc", ""]
    return "\n".join(rivit)


def rakenna(nimi, teksti, paikka=None, jalustat=None, vihje=0, loki=print, lahde=None):
    """Rakentaa kokeilu-ROMin. Palauttaa polun väliaikaiskansiossa olevaan .sfc-tiedostoon."""
    tarkistus = malli.tarkista_teksti(nimi, teksti)
    if not tarkistus["ok"]:
        raise KokeiluVirhe(f"Huone ei käänny: {tarkistus['viesti']}")
    lahde_polku = Path(lahde or LAHDE)
    lahde_polku.parent.mkdir(parents=True, exist_ok=True)
    with _lukko, open(lahde_polku.with_suffix(".lukko"), "w") as lukkotiedosto:
        fcntl.flock(lukkotiedosto, fcntl.LOCK_EX)
        loki("Valmistellaan supermodin lähdekoodi...")
        lahde_dir = valmistele_lahde(lahde_polku)
        huonekansio = lahde_dir / "huoneet"
        alkup = lahde_dir / "huoneet.alkup"
        if huonekansio.exists():
            shutil.rmtree(huonekansio)
        if alkup.exists():
            shutil.copytree(alkup, huonekansio)
        shutil.copytree(polut.HUONEET, huonekansio, dirs_exist_ok=True)
        polku = malli.huoneen_polku(nimi, huonekansio)
        polku.write_text(teksti, encoding="utf-8")
        import huoneet
        kartta = huoneet.lue_kartta(polku)
        (lahde_dir / "src/kokeilu.asm").write_text(kokeilu_asm(nimi, kartta, paikka, jalustat, vihje), encoding="utf-8")
        paa = (lahde_dir / "src/paa.asm.alkup").read_text(encoding="utf-8")
        (lahde_dir / "src/paa.asm").write_text(paa + 'incsrc "kokeilu.asm" ; Superedit\n', encoding="utf-8")
        loki("Rakennetaan ROM (tyokalut/rakenna.py)...")
        alku = time.time()
        _aja([polut.PYTHON, lahde_dir / "tyokalut/rakenna.py"], cwd=lahde_dir)
        kohde = Path(tempfile.mkdtemp(prefix="superedit-kokeilu-")) / f"kokeilu_{nimi.replace('/', '_')}.sfc"
        shutil.copy(lahde_dir / "rakennus/supermod.sfc", kohde)
        for sym_nimi in ("supermod.sym", "alkup.sym"):
            sym_l = lahde_dir / "rakennus" / sym_nimi
            if sym_l.is_file():
                shutil.copy(sym_l, kohde.parent / sym_nimi)
        loki(f"ROM valmis {time.time() - alku:.1f} s: {kohde}")
        return kohde


def kaynnista(rom):
    """Avaa ROMin Snes9x-ikkunaan taustalle."""
    ymparisto = dict(os.environ)
    ymparisto.setdefault("DISPLAY", ":0")
    loki = open(Path(rom).with_suffix(".snes9x.log"), "w")
    return subprocess.Popen([str(polut.SNES9X), str(rom)], cwd=Path(rom).parent, env=ymparisto, stdout=loki, stderr=loki,
                            stdin=subprocess.DEVNULL, start_new_session=True)


def vanhat_pois(ika=6 * 3600):
    """Poistaa yli kuusi tuntia vanhat kokeilukansiot."""
    for kansio in Path(tempfile.gettempdir()).glob("superedit-kokeilu-*"):
        try:
            if time.time() - kansio.stat().st_mtime > ika:
                shutil.rmtree(kansio)
        except OSError:
            pass
