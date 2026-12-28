"""Huonetiedoston (huoneet/*.txt) luku editorille ja tallennus takaisin tekstiksi.

Tallennus muuttaa vain sen, mitä editori muutti: kommentit, rivien järjestys ja muokkaamattomat osiot säilyvät sellaisinaan.
Muodon määrittelee supermodin tyokalut/huoneet.py, jota käytetään sekä jäsentämiseen että tarkistukseen.
"""
import re
import shutil
import tempfile
from datetime import datetime
from pathlib import Path

from . import polut  # noqa: F401  (lisää supermodin työkalut polkuun)
import huoneet  # noqa: E402

OSIOT = huoneet.OSIOT
TYYPIT = huoneet.TYYPIT
NIMI = re.compile(r"[A-Za-z0-9_]+(/[A-Za-z0-9_]+)?")


class Virhe(Exception):
    pass


# --- polut ---------------------------------------------------------------------------------------------------------

def huoneen_polku(nimi, kansio=None):
    """'vali_1' tai 'tg/walljump_1' -> polku. Merkistöt (_*.txt) eivät ole muokattavia huoneita."""
    if not NIMI.fullmatch(nimi or ""):
        raise Virhe(f"Huoneen nimi '{nimi}' ei kelpaa")
    return Path(kansio or polut.HUONEET) / f"{nimi}.txt"


def huoneet_listana(kansio=None):
    """Kaikki muokattavat huoneet ryhmittäin: välihuoneet, muut ja Training Groundsin huoneet."""
    kansio = Path(kansio or polut.HUONEET)
    ryhmat = {"Välihuoneet": [], "Muut huoneet": [], "Training Grounds (tg/)": []}
    for p in sorted(kansio.glob("*.txt"), key=lambda p: (len(p.stem), p.stem)):
        if p.name.startswith("_"):
            continue
        ryhmat["Välihuoneet" if p.stem.startswith("vali_") else "Muut huoneet"].append(p.stem)
    for ali in sorted(q for q in kansio.iterdir() if q.is_dir()):
        ryhma = ryhmat.setdefault("Training Grounds (tg/)" if ali.name == "tg" else f"{ali.name}/", [])
        ryhma += [f"{ali.name}/{p.stem}" for p in sorted(ali.glob("*.txt")) if not p.name.startswith("_")]
    return ryhmat


# --- tekstin osat ----------------------------------------------------------------------------------------------------

def _otsikko(rivi):
    return rivi.rstrip()[1:-1] if rivi.startswith("[") and rivi.rstrip().endswith("]") else None


def jaa(teksti):
    """Teksti -> (alun rivit, [[osion nimi, rivit]], päättyykö rivinvaihtoon). Osiot tunnistetaan kuten huoneet._osiot."""
    loppurivi = teksti.endswith("\n")
    rivit = teksti.split("\n")
    if loppurivi:
        rivit.pop()
    alku, osiot, osio = [], [], "asetukset"
    for rivi in rivit:
        nimi = _otsikko(rivi)
        if nimi in OSIOT or (nimi is not None and osio not in ("kartta", "tausta")):
            osio = nimi
            osiot.append([nimi, []])
        elif osiot:
            osiot[-1][1].append(rivi)
        else:
            alku.append(rivi)
    return alku, osiot, loppurivi


def yhdista(alku, osiot, loppurivi=True):
    rivit = list(alku)
    for nimi, sisalto in osiot:
        rivit.append(f"[{nimi}]")
        rivit += sisalto
    return "\n".join(rivit) + ("\n" if loppurivi else "")


def _merkitsevat(rivit):
    return [r for r in rivit if r.strip() and not r.lstrip().startswith("#")]


def _ruudukko(rivit):
    return [r for r in rivit if r]


# --- luku editorille -------------------------------------------------------------------------------------------------

def _sana(ruutu):
    return [ruutu[0], ruutu[1]] if ruutu else None


def _lue_merkki(rivi, missa, virheet):
    sanat = rivi.split()
    try:
        if len(sanat[0]) != 1:
            raise huoneet.Karttavirhe(f"{missa}: merkin pitää olla yksi merkki")
        return sanat[0], {"ruudut": [_sana(r) for r in huoneet.lue_merkki(sanat[1:], missa)], "teksti": " ".join(sanat[1:])}
    except huoneet.Karttavirhe as v:
        virheet.append(str(v))
        return None, None


def _lue_leimat(rivit, missa, virheet):
    leimat, leima = {}, None
    for n, rivi in enumerate(_merkitsevat(rivit)):
        sanat = rivi.split()
        if len(sanat) == 1 and sanat[0].endswith(":"):
            leima = leimat[sanat[0][:-1]] = []
        elif leima is not None:
            try:
                leima.append([None if s == "." else _sana(huoneet.lue_ruutu(s.split("/"), missa)) for s in sanat])
            except huoneet.Karttavirhe as v:
                virheet.append(str(v))
    return leimat


def lue_leimaukset(rivit):
    tulos = []
    for rivi in _merkitsevat(rivit):
        sanat = rivi.split()
        kerros = "kartta"
        if sanat[0] == "tausta":
            kerros, sanat = "tausta", sanat[1:]
        if len(sanat) in (3, 4) and all(re.fullmatch(r"-?\d+", s) for s in sanat[:2]):
            tulos.append({"kerros": kerros, "x": int(sanat[0]), "y": int(sanat[1]), "nimi": sanat[2], "h": len(sanat) == 4})
    return tulos


def _perinta(polku, virheet, luettu=()):
    """Merkistöt ja pohjat, joista tiedosto lukee: [(tiedoston nimi, alku, osiot)] lukujärjestyksessä."""
    if polku in luettu or not polku.is_file():
        virheet.append(f"{polku.name}: tiedostoa ei ole tai se viittaa itseensä")
        return []
    alku, osiot, _ = jaa(polku.read_text(encoding="utf-8"))
    tulos = []
    for rivi in _merkitsevat(alku):
        sanat = rivi.split()
        if sanat[0] in ("merkisto", "pohja") and len(sanat) == 2:
            tulos += _perinta(polku.parent / sanat[1], virheet, (*luettu, polku))
    return tulos + [(polku, alku, osiot)]


def lue_huone(nimi, kansio=None):
    """Huone editorin muodossa. Laatat ovat sanoina kuten pelissä: bitit 0-9 laatta, 10-11 peilaus, 12-15 tyyppi."""
    kansio = Path(kansio or polut.HUONEET)
    polku = huoneen_polku(nimi, kansio)
    if not polku.is_file():
        raise Virhe(f"Huonetta {nimi} ei ole")
    teksti = polku.read_text(encoding="utf-8")
    virheet = []
    ketju = _perinta(polku, virheet)
    merkit, leimat, perityt_rivit = {}, {}, {}
    paletti, kopiot, tyyli = {}, {}, None
    for tiedosto, _, osiot in ketju:
        oma = tiedosto == polku
        lahde = "oma" if oma else str(tiedosto.relative_to(kansio))
        for osio, rivit in osiot:
            missa = tiedosto.name
            if osio == "merkit":
                for rivi in _merkitsevat(rivit):
                    merkki, maar = _lue_merkki(rivi, missa, virheet)
                    if merkki:
                        merkit[merkki] = dict(maar, lahde=lahde)
            elif osio == "leimat":
                for nimi_, leima in _lue_leimat(rivit, missa, virheet).items():
                    leimat[nimi_] = {"rivit": leima, "lahde": lahde}
            elif osio in ("kartta", "tausta") and not oma:
                perityt_rivit[osio] = _ruudukko(rivit)
            elif osio in ("paletti", "kopiot"):
                tyyli = str(tiedosto.relative_to(kansio))
                for rivi in _merkitsevat(rivit):
                    try:
                        if osio == "paletti":
                            paletti.update(huoneet.lue_varit(rivi.split(), missa))
                        else:
                            uusi, kopio = huoneet.lue_kopio(rivi.split(), missa)
                            kopiot[uusi] = kopio
                    except huoneet.Karttavirhe as v:
                        virheet.append(str(v))
    alku, osiot, _ = jaa(teksti)
    omat = {nimi_: rivit for nimi_, rivit in reversed(osiot)}       # ensimmäinen samanniminen voittaa
    kartta = _ruudukko(omat["kartta"]) if "kartta" in omat else perityt_rivit.get("kartta", [])
    tausta = _ruudukko(omat["tausta"]) if "tausta" in omat else perityt_rivit.get("tausta")
    return {
        "nimi": nimi,
        "tyyppi": "vali" if nimi.startswith("vali_") else "tg" if nimi.startswith("tg/") else nimi,
        "teksti": teksti,
        "asetukset": [r.split() for r in _merkitsevat(alku)],
        "merkit": merkit,
        "leimat": leimat,
        "kartta": kartta,
        "tausta": tausta,
        "leimaukset": lue_leimaukset(omat.get("leimaukset", [])),
        "tyyli": tyyli,
        "paletti": {str(k): v for k, v in paletti.items()},
        "kopiot": {str(k): list(v) for k, v in kopiot.items()},
        "virheet": virheet,
        "tarkistus": tarkista_teksti(nimi, teksti, kansio),
    }


def tyyli(nimi_tai_merkisto, kansio=None):
    """Merkistön omat värit ja laattakopiot laataston piirtoa varten: (paletti, kopiot)."""
    kansio = Path(kansio or polut.HUONEET)
    paletti, kopiot = {}, {}
    if not nimi_tai_merkisto:
        return paletti, kopiot
    polku = kansio / nimi_tai_merkisto
    if polku.resolve().parent not in (kansio.resolve(), *[p.resolve() for p in kansio.iterdir() if p.is_dir()]):
        raise Virhe("Merkistö ei ole huonekansiossa")
    _, osiot, _ = jaa(polku.read_text(encoding="utf-8"))
    for osio, rivit in osiot:
        for rivi in _merkitsevat(rivit):
            if osio == "paletti":
                paletti.update(huoneet.lue_varit(rivi.split(), polku.name))
            elif osio == "kopiot":
                uusi, kopio = huoneet.lue_kopio(rivi.split(), polku.name)
                kopiot[uusi] = kopio
    return paletti, kopiot


# --- tallennus ---------------------------------------------------------------------------------------------------

def _ennen_tyhjia(rivit):
    """Kohta, jonka jälkeen on vain tyhjiä rivejä: uudet rivit lisätään siihen."""
    k = len(rivit)
    while k and not rivit[k - 1].strip():
        k -= 1
    return k


def _uudet_asetukset(alku, asetukset):
    """Korvaa asetusrivit uusilla. Rivit yhdistetään avaimen ja järjestyksen mukaan, joten kommentit jäävät paikoilleen."""
    asetukset = [[str(s) for s in sanat] for sanat in asetukset if sanat]
    jonot, kaytetty = {}, {}
    for sanat in asetukset:
        jonot.setdefault(sanat[0], []).append(sanat)
    tulos = []
    for rivi in alku:
        if not rivi.strip() or rivi.lstrip().startswith("#"):
            tulos.append(rivi)
            continue
        avain = rivi.split()[0]
        jono = jonot.get(avain, [])
        if kaytetty.get(avain, 0) < len(jono):
            uusi = jono[kaytetty.get(avain, 0)]
            kaytetty[avain] = kaytetty.get(avain, 0) + 1
            tulos.append(rivi if rivi.split() == uusi else " ".join(uusi))
    lisattavat, laskuri = [], {}
    for sanat in asetukset:
        laskuri[sanat[0]] = laskuri.get(sanat[0], 0) + 1
        if laskuri[sanat[0]] > kaytetty.get(sanat[0], 0):
            lisattavat.append(" ".join(sanat))
    k = _ennen_tyhjia(tulos)
    return tulos[:k] + lisattavat + tulos[k:]


def _leimausrivi(l):
    return f"{'tausta ' if l['kerros'] == 'tausta' else ''}{int(l['x'])} {int(l['y'])} {l['nimi']}{' h' if l.get('h') else ''}"


def _korvaa_ruudukko(rivit, uudet):
    """Osion sisältö uusilla riveillä. Perässä olevat tyhjät rivit (väli seuraavaan osioon) säilyvät."""
    return list(uudet) + rivit[_ennen_tyhjia(rivit):]


def huone_tekstiksi(teksti, muutos):
    """Alkuperäinen teksti ja editorin muutos -> uusi teksti.

    muutos: asetukset (lista sanalistoja), uudet_merkit ([[merkki, määritelmä]]), kartta ja tausta (rivit tai None)
    sekä leimaukset ([{kerros, x, y, nimi, h}]). Puuttuva avain jättää kyseisen osan ennalleen.
    """
    alku, osiot, loppurivi = jaa(teksti)
    if "asetukset" in muutos:
        alku = _uudet_asetukset(alku, muutos["asetukset"])

    def osio(nimi):
        return next((o for o in osiot if o[0] == nimi), None)

    def lisaa_osio(nimi, rivit, ennen=None):
        """Uusi osio ennen ensimmäistä annetuista, muuten loppuun. Edellisen osion perään tulee tyhjä rivi."""
        kohta = next((k for k, o in enumerate(osiot) if o[0] in (ennen or ())), len(osiot))
        if kohta == 0:
            if alku and alku[-1].strip():
                alku.append("")
        elif osiot[kohta - 1][1] and osiot[kohta - 1][1][-1].strip():
            osiot[kohta - 1][1].append("")
        sisalto = list(rivit) + ([""] if kohta < len(osiot) else [])
        osiot.insert(kohta, [nimi, sisalto])

    uudet_merkit = [f"{m} {maar}" for m, maar in muutos.get("uudet_merkit", [])]
    if uudet_merkit:
        o = osio("merkit")
        if o:
            k = _ennen_tyhjia(o[1])
            o[1][k:k] = uudet_merkit
        else:
            lisaa_osio("merkit", uudet_merkit, ennen=("leimat", "kartta", "tausta", "leimaukset"))
    for nimi in ("kartta", "tausta"):
        uudet = muutos.get(nimi)
        if uudet is None:
            continue
        o = osio(nimi)
        if o:
            o[1] = _korvaa_ruudukko(o[1], uudet)
        else:
            lisaa_osio(nimi, uudet, ennen=("tausta", "leimaukset") if nimi == "kartta" else ("leimaukset",))
    if "leimaukset" in muutos:
        rivit = [_leimausrivi(l) for l in muutos["leimaukset"]]
        o = osio("leimaukset")
        if o:
            vanhat = o[1]
            kommentit = [r for r in vanhat[:_ennen_tyhjia(vanhat)] if r.lstrip().startswith("#")]
            vanhat_rivit = [r for r in vanhat if r.strip() and not r.lstrip().startswith("#")]
            if [r.split() for r in vanhat_rivit] == [r.split() for r in rivit]:
                pass                                    # ennallaan: alkuperäinen muotoilu säilyy
            else:
                o[1] = kommentit + rivit + vanhat[_ennen_tyhjia(vanhat):]
        elif rivit:
            lisaa_osio("leimaukset", rivit)
    return yhdista(alku, osiot, loppurivi)


# --- tarkistus -------------------------------------------------------------------------------------------------------

def tarkista_teksti(nimi, teksti, kansio=None):
    """Kääntää huoneen supermodin kääntäjällä väliaikaiskansiossa. {'ok': bool, 'viesti': str}."""
    kansio = Path(kansio or polut.HUONEET)
    polku = huoneen_polku(nimi, kansio)
    with tempfile.TemporaryDirectory(prefix="superedit-tarkistus-") as tmp:
        kohde = Path(tmp) / polku.parent.relative_to(kansio)
        kohde.mkdir(parents=True, exist_ok=True)
        for merkisto in polku.parent.glob("_*.txt"):
            shutil.copy(merkisto, kohde / merkisto.name)
        if polku.parent != kansio:                      # alikansion huone voi viitata ylempään? Ei nykyisin, mutta varmuuden vuoksi
            for merkisto in kansio.glob("_*.txt"):
                shutil.copy(merkisto, Path(tmp) / merkisto.name)
        tiedosto = kohde / polku.name
        tiedosto.write_text(teksti, encoding="utf-8")
        try:
            kartta = huoneet.lue_kartta(tiedosto)
            if kartta.nimi.startswith("vali_"):
                huoneet.vali_asm([kartta])
                huoneet.pakkaa(kartta.data())
            elif polku.parent.name == "tg":
                import tg
                tg.Taso(tiedosto)
            else:
                huoneet.pakkaa(kartta.data())
        except huoneet.Karttavirhe as v:
            return {"ok": False, "viesti": str(v)}
        except Exception as v:                          # tg.py:n omat tarkistukset voivat nostaa muitakin virheitä
            return {"ok": False, "viesti": f"{type(v).__name__}: {v}"}
    return {"ok": True, "viesti": "Huone kääntyy virheettä."}


def tallenna(nimi, teksti, kansio=None, varmuus=None):
    """Tarkistaa ja tallentaa huoneen. Vanha versio kopioidaan ensin varmuuskopiokansioon. Palauttaa tarkistuksen tuloksen."""
    kansio = Path(kansio or polut.HUONEET)
    varmuus = Path(varmuus or polut.VARMUUS)
    tulos = tarkista_teksti(nimi, teksti, kansio)
    if not tulos["ok"]:
        return tulos
    polku = huoneen_polku(nimi, kansio)
    if polku.is_file():
        if polku.read_text(encoding="utf-8") == teksti:
            return dict(tulos, viesti="Ei muutoksia: tiedosto on jo tallennettu.")
        aika = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        kopio = varmuus / f"{nimi}.{aika}.txt"
        kopio.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(polku, kopio)
        tulos["varmuuskopio"] = str(kopio)
    valiaikainen = polku.with_name(f".{polku.name}.tallennus")
    valiaikainen.write_text(teksti, encoding="utf-8")
    valiaikainen.replace(polku)
    tulos["viesti"] = f"Tallennettu {polku.relative_to(kansio.parent) if kansio.parent in polku.parents else polku}."
    return tulos
