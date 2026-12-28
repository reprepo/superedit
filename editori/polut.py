"""Polut: tämä projekti ja supermodin pääkopio, josta luetaan työkalut, ROM ja emulaattori (vain luetaan, ei muuteta)."""
import os
import sys
from pathlib import Path

PROJEKTI = Path(__file__).resolve().parent.parent
HUONEET = Path(os.environ.get("SUPEREDIT_HUONEET", PROJEKTI / "huoneet"))
VARMUUS = PROJEKTI / "varmuuskopiot"
VALIMUISTI = PROJEKTI / ".valimuisti"           # laatastojen kuvat ja kokeilu-ROMin lähdekoodi (ei repoon)
STAATTINEN = PROJEKTI / "staattinen"

SUPERMOD = Path(os.environ.get("SUPERMOD", "/home/reino/dev/supermod"))
TYOKALUT = SUPERMOD / "tyokalut"
ROM = SUPERMOD / "ROM/Super Metroid (Japan, USA) (En,Ja).sfc"
PYTHON = SUPERMOD / "tools/venv/bin/python"
SNES9X = SUPERMOD / "Emulator core/snes9x"

if str(TYOKALUT) not in sys.path:
    sys.path.insert(0, str(TYOKALUT))
