# Superedit – Super Metroid -kenttäeditori

Selainpohjainen kenttäeditori `supermod`-projektin huonetiedostoille (`huoneet/*.txt` ja `huoneet/tg/*.txt`).
Editori lukee laatastot ja grafiikat suoraan alkuperäisestä Super Metroid -ROMista supermodin omalla
`tyokalut/huoneet.py`- ja `huoneet_kuva.py`-logiikalla eikä muokkaa `/home/reino/dev/supermod`-pääkopiota.

## Käynnistys

```bash
cd /home/reino/dev/superedit
/home/reino/dev/supermod/tools/venv/bin/python superedit.py --avaa
```

Valinnat:
- `--portti 8765` — HTTP-palvelimen portti (oletus `8765`)
- `--osoite 127.0.0.1` — kuunteluosoite (oletus `127.0.0.1`)
- `--avaa` — avaa editorin automaattisesti oletusselaimeen (`http://127.0.0.1:8765/`)
- `--hiljaa` — piilottaa HTTP-pyyntölokin päätteestä

## Ominaisuudet

- **HTML5 Canvas -editori**: zoom (hiiren rulla, `+`/`-`, `0` sovittaa koko huoneen), panorointi (keskinappi tai `Välilyönti` + veto),
  kumoaminen ja uudelleenteko (`Ctrl+Z` / `Ctrl+Y`), kynä (`B`), täyttö (`G`), suorakulmio (`R`), pipetti (`I` tai hiiren oikea nappi),
  kumi (`E`) ja piilotussivellin (`P`).
- **Kerrokset ja peilaus**: etuala `[kartta]` (`1`), tausta `[tausta]` (`2`), leimat `[leimaukset]` (`3`) ja kohteet (`4`).
  Laattojen vaaka- ja pystypeilaus (`H`/`V`) sekä leimojen vaakapeilaus (`H`).
- **Erikois- ja hajoavat palikat (*Palikat*-välilehti) sekä piilotus tavalliseksi palikaksi**:
  - Valmis valikoima Super Metroidin erikoispalikoita aidoilla CRE-grafiikoilla ja tarkalla `(tyyppi, BTS)`-määrittelyllä:
    ammuttava (palautuva/pysyvä `S`/`S!`), pommitettava (`B`/`B!`), Super Missile (`SM`/`SM!`), Power Bomb (`PB`/`PB!`),
    Speed Booster (`SB`/`SB!`), murtuva/crumble (`C`/`C!`), Grapple-tartunta (kiinteä `G`, hajoava palautuva `G~` / pysyvä `G!`),
    piikit (`^`/`v`/`<`/`>`) sekä yleisimmät 45°-, loivat 2:1- ja puolikorkeat rinteet.
  - **Piilota tavalliseksi palikaksi** kahdella tavalla:
    1. *Maalaa seinän alle (`P`)* — maalaa valitun hajoavan/erikoispalikan suoraan olemassa olevien seinä- ja lattialaattojen päälle
       säilyttäen jokaisen ruudun oman laatan ja peilauksen, vaihtaen fysiikkatyypin + BTS:n ja luoden automaattisesti vapaan merkin `[merkit]`-osioon.
    2. *Piilota laatan alle…* — poimi haluttu seinä-/lattialaatta kartalta, *Merkit*-listasta tai *Laatastosta* ja piirrä uusia piilotettuja palikoita
       kyseisellä ulkonäöllä + valitun erikoispalikan fysiikalla.
  - **Piilotetut palikat -näkymä**: piilotetut hajoavat palikat näkyvät kartalla selkeällä värikoodatulla reunuksella ja lyhenteellä
    (`SB`, `SM`, `PB`, `B`, `S`, `C`, `G` — samalla tyylillä kuin kohteet `V1–V3` ja `VARJO`), ja näkymän voi kytkeä pois *Näytä*-paneelista.
- **ROMin koko laatastopaletti + huoneen `[merkit]`**:
  - *Merkit*-välilehti näyttää huoneen omat ja merkistöstä (`_*.txt`) perityt merkit oikeilla SNES-grafiikoilla (ml. `tg/_koulu.txt`:n
    omat paletit ja laattakopiot), erikoispalikatunnukset sekä niiden käyttömäärän.
  - *Laatasto*-välilehti näyttää koko laataston (`000–3FF`) SNES-grafiikoilla. Valitsemalla laatan, fysiikkatyypin ja BTS-arvon
    ja piirtämällä kartalle editori etsii vastaavan merkin tai luo automaattisesti uuden vapaan merkin `[merkit]`-osioon.
- **Fysiikkanäkymä (`F`)**: värikoodattu näkymä kaikille laattatyypeille, erikoispalikoiden lyhenteille (`S`, `B`, `SM`, `PB`, `SB`, `C`, `G`, `^`)
  sekä rinteiden tarkoille profiileille ja BTS-arvoille.
- **Kohteiden siirto ja asetuspaneeli**:
  - *Kohteet*-kerroksessa (`4`) voi vetää hiirellä ovia (pystysuunnassa ja seinältä toiselle), jalustoja (energia, ammukset, kyky),
    vihjeitä 1–3, varjon seisomapaikkaa sekä viestirajaa. Virheellisistä paikoista (esim. vihje seinän sisällä, jalustan alla ei ole
    lattiaa tai varjon yläpuolella ei ole 3 laattaa tilaa) näytetään heti varoitus.
  - *Asetukset*-välilehdessä voi muokata laatastoa, kokoa (ruutuina, enintään 50 ruutua), ovia, jalustoja, pylvään laattoja,
    valoa (`0–16`), musiikkia, tehostetta, FX:ää, varjoa ja vihjeitä.
- **Apuviivat**: 16×16-laatan ruutujako, kameraruutu (`256×224`) ja HUD-kaistale (rivit 0–1), 4 laatan hyppykorkeus (ilman Hi-Jumpia)
  sekä 1/2/3 laatan korkeusmitat (pallo / kyykky / seisova Samus).
- **Kaikki huonetyypit**: välihuoneet `vali_1..9`, `aloitus`, `tulos`, `varjo` sekä kaikki Training Groundsin huoneet `tg/`.
- **Kokeile pelissä**: rakentaa kokeilu-ROMin väliaikaiseen kansioon (`/tmp/superedit-kokeilu-*/`) supermodin lähdekoodista
  ja käyttäjän muokkaamasta huoneesta (pienellä `src/kokeilu.asm`-hyppypatchilla, joka ohittaa valikot ja avaa pelin suoraan
  muokattavaan huoneeseen — myös halutusta aloituspaikasta, valitulla vihjeellä ja jalustoilla) ja käynnistää
  `/home/reino/dev/supermod/Emulator core/snes9x`:n.
- **Turvallinen `.txt`-tallennus (`Ctrl+S`)**:
  - Säilyttää tiedoston kommentit, järjestyksen ja muokkaamattomat osiot.
  - Tarkistaa huoneen supermodin `tyokalut/huoneet.py`-kääntäjällä (ja `tg/`-huoneille `tyokalut/tg.py`:llä) ennen kirjoitusta;
    virheellistä huonetta ei tallenneta.
  - Tallentaa aiemman version ensin kansioon `varmuuskopiot/` aikaleimalla ja havaitsee ulkoiset muokkaukset (`409`-varoitus).
  - *Tarkista kaikki* -nappi kääntää kaikki huoneet kerralla supermodin kääntäjällä.

## Pikanäppäimet

| Näppäin | Toiminto |
|---|---|
| `1` `2` `3` `4` | Kerros: Etuala, Tausta, Leimat, Kohteet |
| `B` `G` `R` `I` `E` `P` | Työkalu: Kynä, Täyttö, Suorakulmio, Pipetti, Kumi, Piilota seinän alle |
| `H` / `V` | Vaaka- / pystypeilaus (leimakerroksessa `H` peilaa valitun leiman) |
| `F` | Fysiikkanäkymä päälle/pois |
| `0` / `+` / `-` | Sovita huone näkymään / lähennä / loitonna |
| `Välilyönti` + veto / keskinappi | Panorointi |
| Hiiren oikea nappi | Pipetti |
| `Delete` / `Backspace` | Poista valittu leimaus (Leimat-kerroksessa) |
| `Ctrl+Z` / `Ctrl+Y` | Kumoa / Tee uudelleen |
| `Ctrl+S` | Tallenna `.txt`-tiedostoon |

## Kansiorakenne

| Polku | Sisältö |
|---|---|
| `superedit.py` | HTTP-palvelin (`http.server`) ja REST-rajapinta |
| `editori/` | `polut.py`, `malli.py` (luku, tallennus, varmuuskopiot, tarkistus), `grafiikka.py` (ROM-laatastot), `kokeilu.py` (kokeilu-ROM + Snes9x), `emulaattori.py` (päätön tarkistus) |
| `staattinen/` | `index.html`, `tyyli.css`, `ydin.js` (kääntäjää vastaava ratkaisija), `editori.js` (käyttöliittymä) |
| `huoneet/` | Käyttäjän muokattavat huonekopiot (`vali_1..9.txt`, `aloitus.txt`, `tulos.txt`, `varjo.txt`, `_*.txt`, `tg/`) |
| `varmuuskopiot/` | Automaattiset varmuuskopiot ennen tallennusta (ei gitissä) |
| `.valimuisti/` | Laatastojen PNG-välimuisti ja kokeilu-ROMin lähdekoodikopio (ei gitissä) |
| `testit/` | `aja.py`, `test_malli.py`, `test_ydin.py`, `test_palvelin.py`, `test_kokeilu.py`, `selain.mjs` |
| `GITHUB_PAGES.md` | Ohjeet Supereditin julkaisuun GitHub Pagesiin (staattinen selaintila ja Actions-työnkulku) |

## Testit

```bash
/home/reino/dev/supermod/tools/venv/bin/python testit/aja.py
```

Yksittäinen testitiedosto (nopea ilman ROM-rakennusta):

```bash
/home/reino/dev/supermod/tools/venv/bin/python testit/aja.py test_malli test_ydin test_palvelin
```

## Huomioitavaa

- `huoneet/` on itsenäinen kopio supermodin huoneista. Kun haluat viedä muokkaamasi huoneen supermodiin, kopioi haluamasi `.txt`-tiedosto
  `/home/reino/dev/superedit/huoneet/`-kansiosta supermodin omaan työpuuhun.
- `kokeilu.py` purkaa supermodin `main`-haaran `.valimuisti/lahde`-kansioon `git archive`:lla (päivittyy automaattisesti, kun supermodin `main` liikkuu).
- Jos muokkaat supermodin `tg/`-huonetta, jonka rakenne ei vastaa `mallit/`-nauhaa, mallisuorituksen toisto ei välttämättä osu maaliin, mutta huone itse toimii ja on pelattavissa.
