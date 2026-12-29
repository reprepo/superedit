# Supereditin julkaisu GitHub Pagesiin

Superedit toimii oletuksena paikallisen Python-palvelimen (`superedit.py`) päällä.
**GitHub Pages** tarjoilee vain staattisia tiedostoja (HTML, CSS, JS, kuvat) eikä aja Pythonia,
joten sovellus ei toimi GitHub Pagesissa sellaisenaan.

Tässä ohjeessa kuvataan, miten Supereditiin toteutetaan **staattinen GitHub Pages -tila**
niin, että nykyinen paikallinen `superedit.py`-tila (Snes9x-kokeilu, suora levytallennus ja
`supermod`-kääntäjätarkistus) säilyy samalla täysin ennallaan.

---

## 1. Miksi nykyinen versio ei toimi suoraan GitHub Pagesissa

`staattinen/editori.js` kutsuu seitsemää palvelimen API-päätepistettä:

| Päätepiste | Nykyinen toteutus | Tarvittava ratkaisu GitHub Pagesissa |
|---|---|---|
| `GET /api/huoneet` | Listaa `huoneet/`-kansion (`editori/malli.py`) | Julkaisussa generoitu staattinen `huoneet.json` |
| `GET /api/huone?nimi=...` | Lukee huoneen + merkistöperinnän (`malli.lue_huone`) | `fetch("huoneet/...")` + perinnän purku JS:ssä |
| `GET /api/laatasto?n=...&tyyli=...` | Purkaa SNES-laatastot ROMista (`editori/grafiikka.py` + `huoneet_kuva.py`) | Käyttäjän oman `.sfc`-ROMin lataus selaimessa + JS-laatastopurku |
| `POST /api/esikatselu` | Muodostaa `.txt`-tekstin (`malli.huone_tekstiksi`) + tarkistaa | `huone_tekstiksi()` JS:ssä |
| `POST /api/tallenna` | Tallentaa levylle + `varmuuskopiot/` | Tiedoston lataus (Download / File System Access API) + luonnokset selaimeen |
| `POST /api/kokeile` | Rakentaa kokeilu-ROMin ja avaa Snes9x:n | Piilotetaan staattisessa tilassa (vain paikallinen `superedit.py`) |
| `POST /api/tarkista_kaikki` | Kääntää kaikki huoneet `supermod`:n `huoneet.py`:llä | Piilotetaan staattisessa tilassa (vain paikallinen `superedit.py`) |

> **Tekijänoikeushuomio:** Alkuperäistä Super Metroid `.sfc` -ROMia tai siitä renderöityjä
> laatasto-PNG-kuvia ei pidä lisätä julkiseen GitHub-repoon eikä GitHub Pagesiin.
> Siksi selainpuolen **BYO-ROM** (*Bring Your Own ROM*) on oikea ja puhdas ratkaisu:
> käyttäjä valitsee oman ROMinsa selaimessa, eikä tiedostoa lähetetä millekään palvelimelle.

---

## 2. Toteutusvaiheet

### Vaihe 1: SNES-laatastopurku ja ROMin lataus selaimessa

Luo esim. tiedosto `staattinen/rom.js`, johon portataan kaksi pientä Python-moduulia
`supermod/tyokalut/`-kansiosta:

1. **LZ2-purku (`huoneet_pakkaus.py` → `pura(data, alku)`):**
   - Noin 35 riviä koodia `Uint8Array`:lla (komennot `0..7`, pitkät otsakkeet `0xE0..`, lopetusmerkki `0xFF`).
   - Huomaa headerillinen vs. headeriton `.sfc`-tiedosto: jos `rom.length % 0x8000 === 0x200`, ohita 512 tavun SMC-otsake (`rom = rom.subarray(0x200)`).
2. **Laatastojen piirto (`huoneet_kuva.py` → `Laatasto`):**
   - Osoitteet: `LAATASTOT = 0x8FE7A7`, `CRE_LAATAT = 0xB98000`, `CRE_TAULU = 0xB9A09D`.
   - LoROM-tiedostokohta: `((osoite >> 16) & 0x7F) * 0x8000 + (osoite & 0x7FFF)`.
   - Ceres-laatastot `0x0F..0x14` eivät käytä CRE:tä; muut yhdistävät `CRE_TAULU` + laatastotaulu ja `vram[0..0x5000)` + `CRE_LAATAT`.
   - `muuta(paletti, kopiot)` soveltaa `tg/_koulu.txt`:n ja vastaavien merkistöjen omat värit ja laattakopiot.
   - Piirretään 32×32 ruudukko 16×16-laattoja (`512×512` `OffscreenCanvas` / `<canvas>` + `ImageData`), joka vastaa täsmälleen `editori/grafiikka.py`:n `laatasto_png()`-kuvaa.
3. **ROMin valinta ja säilytys selaimessa:**
   - Näytetään yläpalkissa tai avausikkunassa *"Valitse Super Metroid (.sfc) -ROM"* -painike ja drag-and-drop-alue.
   - Tallennetaan valittu ROM halutessa selaimen `IndexedDB`:hen, jotta käyttäjän ei tarvitse valita tiedostoa uudelleen joka avauksella (lisäksi nappi ROMin poistoon muistista).
   - Ennen ROMin valintaa fysiikkanäkymä (`F`) voi silti toimia heti ilman grafiikoita.

### Vaihe 2: Huoneiden luku, perintä ja `.txt`-tallennus selaimessa

Luo esim. tiedosto `staattinen/staattinen_api.js`, joka vastaa `editori/malli.py`:n toiminnoista:

1. **Huonelista (`huoneet.json`):**
   - Julkaisuskripti generoi `huoneet.json`-tiedoston samassa rakenteessa kuin `malli.huoneet_listana()`:
     ```json
     {
       "Välihuoneet": ["vali_1", "vali_2", "..."],
       "Muut huoneet": ["aloitus", "tulos", "varjo"],
       "Training Grounds (tg/)": ["tg/armpump_1", "..."]
     }
     ```
2. **Huoneen luku (`lueHuone(nimi)`):**
   - Hakee `huoneet/<nimi>.txt` ja rekursiivisesti `merkisto` / `pohja` -tiedostot (`_*.txt`).
   - Jäsentää `[merkit]`, `[leimat]`, `[kartta]`, `[tausta]`, `[leimaukset]`, `[paletti]` ja `[kopiot]` samaan muotoon kuin `malli.lue_huone()`.
   - Yhdistää mahdollisen selaimessa tallennetun luonnoksen (`localStorage` / `IndexedDB`) ja tarjoaa *"Palauta alkuperäinen"* -toiminnon.
3. **Tekstin päivitys (`huoneTekstiksi(pohja, muutos)`):**
   - Portataan `editori/malli.py`:n `jaa()`, `yhdista()`, `_uudet_asetukset()`, `_korvaa_ruudukko()` ja `huone_tekstiksi()` JavaScriptiin, jotta kommentit ja rivijärjestys säilyvät.
4. **Tallennus ja tuonti:**
   - **Tallenna (`Ctrl+S`):** tallentaa luonnoksen selaimeen ja tarjoaa `.txt`-tiedoston latauksen (tai suoran tallennuksen levylle File System Access API:lla tuetuissa selaimissa).
   - **Avaa oma `.txt`-tiedosto:** käyttäjä voi myös avata oman paikallisen huonetiedoston muokattavaksi.

### Vaihe 3: Kaksoistila käyttöliittymässä ja suhteelliset polut

1. **Suhteelliset polut (`staattinen/index.html`):**
   - Vaihda juuripolut suhteellisiksi, koska GitHub Pages palvelee sovelluksen alipolusta `/superedit/`:
     - `/staattinen/tyyli.css` → `./staattinen/tyyli.css`
     - `/staattinen/ydin.js` → `./staattinen/ydin.js`
     - `/staattinen/editori.js` → `./staattinen/editori.js`
   - Varmista, että `superedit.py` palvelee edelleen sekä `/` että `/staattinen/...`-polut (toimii suoraan suhteellisilla poluilla).
2. **Tilan tunnistus (`staattinen/editori.js`):**
   - Kokeile käynnistyksessä `GET /api/huoneet` (tai käytä konfiguraatiolippua `window.SUPEREDIT_STAATTINEN`).
   - Kun `superedit.py` vastaa → **paikallinen tila** (kaikki toimii täsmälleen kuten ennen).
   - Kun palvelinta ei ole → **staattinen GitHub Pages -tila**:
     - API-kutsut ohjataan `staattinen_api.js` + `rom.js` -toteutukseen.
     - Piilotetaan napit `#kokeile`, `#tarkistaKaikki` ja vasemman paneelin *Kokeile pelissä* -osio (tai näytetään selite, että pelikokeilu vaatii paikallisen `superedit.py`:n).
     - Näytetään ROMin tila/valintapainike sekä *"Lataa .txt"* / *"Palauta"* -painikkeet.

### Vaihe 4: GitHub Actions -julkaisutyönkulku

Luo tiedosto `.github/workflows/pages.yml`, joka kokoaa julkaisukansion (`_site/`),
generoi `huoneet.json`-indeksin ja julkaisee sivuston GitHub Pagesiin:

```yaml
name: Julkaise GitHub Pagesiin

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Kokoa staattinen sivusto
        run: |
          mkdir -p _site
          cp staattinen/index.html _site/index.html
          cp -r staattinen _site/staattinen
          cp -r huoneet _site/huoneet
          touch _site/.nojekyll
          python3 - <<'EOF'
          import json
          from pathlib import Path

          kansio = Path("huoneet")
          ryhmat = {"Välihuoneet": [], "Muut huoneet": [], "Training Grounds (tg/)": []}
          for p in sorted(kansio.glob("*.txt"), key=lambda p: (len(p.stem), p.stem)):
              if p.name.startswith("_"):
                  continue
              ryhmat["Välihuoneet" if p.stem.startswith("vali_") else "Muut huoneet"].append(p.stem)
          for ali in sorted(q for q in kansio.iterdir() if q.is_dir()):
              ryhma = ryhmat.setdefault("Training Grounds (tg/)" if ali.name == "tg" else f"{ali.name}/", [])
              ryhma += [f"{ali.name}/{p.stem}" for p in sorted(ali.glob("*.txt")) if not p.name.startswith("_")]
          Path("_site/huoneet.json").write_text(json.dumps(ryhmat, ensure_ascii=False, indent=2), encoding="utf-8")
          EOF

      - uses: actions/upload-pages-artifact@v3
        with:
          path: _site

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

---

## 3. GitHub Pagesin käyttöönotto GitHubissa

Kun vaiheet 1–4 on tehty ja pushattu `main`-haaraan:

1. Avaa GitHubissa **https://github.com/reprepo/superedit/settings/pages**
2. Valitse kohdasta **Build and deployment → Source**: **GitHub Actions**
3. Aja työnkulku (tai pushaa `main`-haaraan) — valmis sivusto julkaistaan osoitteeseen:
   `https://reprepo.github.io/superedit/`

Vaihtoehtoisesti Pagesin voi ottaa käyttöön `gh`-komentorivityökalulla:

```bash
gh api -X POST repos/reprepo/superedit/pages -f build_type=workflow
```

---

## 4. Verifiointi ennen julkaisua

Ennen deployta kannattaa varmistaa seuraavat asiat:

1. **Laatastojen pikselitarkkuus:** vertaa Node-testillä JS-toteutuksen (`rom.js`) tuottamia RGBA-pikseleitä Pythonin `editori/grafiikka.py`:n tuottamaan laatastokuvaan (mukana normaali laatasto, Ceres `0x0F..0x14` sekä `tg/_koulu.txt`:n mukautettu paletti ja kopiot).
2. **`.txt`-tallennuksen vastaavuus:** vertaa `staattinen_api.js`:n `huoneTekstiksi()`-tulosta Pythonin `malli.huone_tekstiksi()`-tulokseen useilla huoneilla (`vali_1`, `aloitus`, `tg/walljump_1`).
3. **Paikallinen tila ei hajoa:** aja olemassa olevat testit:
   ```bash
   /home/reino/dev/supermod/tools/venv/bin/python testit/aja.py test_malli test_ydin test_palvelin
   ```
4. **Staattinen testaus paikallisesti:** aja koottu `_site/`-kansio tavallisella staattisella palvelimella (`python3 -m http.server -d _site 8080`) ja varmista, että huoneet latautuvat, ROMin pudotus piirtää laatastot ja `.txt`-lataus toimii ilman konsolivirheitä.
