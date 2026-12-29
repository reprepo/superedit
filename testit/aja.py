"""Ajaa kaikki Supereditin testitiedostot järjestyksessä yksi kerrallaan.

    /home/reino/dev/supermod/tools/venv/bin/python testit/aja.py
    /home/reino/dev/supermod/tools/venv/bin/python testit/aja.py test_malli test_ydin
"""
import subprocess
import sys
from pathlib import Path

KANSIO = Path(__file__).resolve().parent
TIEDOSTOT = ("test_malli", "test_ydin", "test_staattinen", "test_palvelin", "test_kokeilu")


def main():
    kohteet = sys.argv[1:] or list(TIEDOSTOT)
    for nimi in kohteet:
        print(f"=== {nimi} ===", flush=True)
        tulos = subprocess.run([sys.executable, "-m", "unittest", "-v", nimi], cwd=KANSIO)
        if tulos.returncode:
            sys.exit(tulos.returncode)
    print("\nKaikki testit läpäisty.")


if __name__ == "__main__":
    main()
