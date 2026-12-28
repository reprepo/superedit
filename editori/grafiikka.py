"""Laatastojen kuvat ROMista supermodin huoneet_kuva.py:n logiikalla."""
import hashlib
import io
import json
import threading

from PIL import Image

from . import polut
import huoneet_kuva  # noqa: E402

SARAKKEITA = 32                 # laattaa rivillä
LAATTOJA = 0x400                # laatan numero on 10-bittinen
_lukko = threading.Lock()
_rom = None
_muisti = {}


def rom():
    global _rom
    if _rom is None:
        _rom = polut.ROM.read_bytes()
    return _rom


def laatasto_png(numero, paletti=None, kopiot=None):
    """Kaikki 1024 laattaa 32 rinnakkain peilaamattomina, 16x16 pikseliä kukin: 512x512 PNG. Puuttuvat laatat ovat läpinäkyviä."""
    if not 0 <= numero < 0x1D:
        raise ValueError(f"Laatastoa {numero:X} ei ole")
    paletti, kopiot = paletti or {}, kopiot or {}
    avain = hashlib.sha1(json.dumps([numero, sorted(paletti.items()), sorted((k, list(v)) for k, v in kopiot.items())])
                         .encode()).hexdigest()[:16]
    with _lukko:
        if avain in _muisti:
            return _muisti[avain]
        tiedosto = polut.VALIMUISTI / "laatastot" / f"{numero:02X}_{avain}.png"
        if tiedosto.is_file():
            data = tiedosto.read_bytes()
        else:
            laatasto = huoneet_kuva.Laatasto(rom(), numero)
            if paletti or kopiot:
                laatasto.muuta(paletti, kopiot)
            kuva = Image.new("RGBA", (SARAKKEITA * 16, LAATTOJA // SARAKKEITA * 16), (0, 0, 0, 0))
            for k in range(LAATTOJA):
                laatta = laatasto.laatta(k)
                kuva.paste(laatta, (k % SARAKKEITA * 16, k // SARAKKEITA * 16), laatta)
            puskuri = io.BytesIO()
            kuva.save(puskuri, "PNG")
            data = puskuri.getvalue()
            tiedosto.parent.mkdir(parents=True, exist_ok=True)
            tiedosto.write_bytes(data)
        _muisti[avain] = data
        return data


def laattojen_maara(numero):
    """Montako laattaa laatastossa on oikeasti (CRE mukaan lukien)."""
    return min(LAATTOJA, len(huoneet_kuva.Laatasto(rom(), numero).taulu) // 8)
