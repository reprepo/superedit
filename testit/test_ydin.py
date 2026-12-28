"""Editorin JavaScript-ydin (staattinen/ydin.js) ratkaisee jokaisen huoneen samoin kuin supermodin kääntäjä. Ajetaan Nodella."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import apu


@unittest.skipUnless(shutil.which("node"), "Node puuttuu")
class Ydin(unittest.TestCase):
    def test_editorin_kuva_vastaa_kaantajaa_kaikissa_huoneissa(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            f.write(apu.vertailuaineisto())
        try:
            tulos = subprocess.run(["node", str(apu.PROJEKTI / "testit/ydin_vertailu.mjs"), f.name], capture_output=True, text=True)
        finally:
            Path(f.name).unlink()
        self.assertEqual(tulos.returncode, 0, tulos.stdout + tulos.stderr)
        self.assertIn(" 0 eroa", tulos.stdout)

    def test_yksikot(self):
        tulos = subprocess.run(["node", str(apu.PROJEKTI / "testit/ydin_yksikot.mjs")], capture_output=True, text=True)
        self.assertEqual(tulos.returncode, 0, tulos.stdout + tulos.stderr)


if __name__ == "__main__":
    unittest.main()
