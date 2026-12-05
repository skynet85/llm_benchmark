# UX/UI felülvizsgálat — második kör

*Készült: 2026. november 30. — a 27 tesztes állapotra, élő felületen mérve. Az augusztusi
[UX-FELULVIZSGALAT.md](UX-FELULVIZSGALAT.md) folytatása: azt is megnézi, mi valósult meg
belőle, és mit hozott a felületre az elmúlt két kör (minőségkapuk, kategóriaprofil,
tételelemzés, metamorf ismétlés, 15 új QA-teszt).*

---

## Vezetői összefoglaló

Az alkalmazás **mérőműszerként erős, döntéstámogató felületként gyengült**. Három hónap
alatt a funkciók száma megduplázódott, és minden új blokk a meglévők alá került. Az
eredmény: a felület ma pontosabban mér, mint augusztusban, de a döntést nehezebb kiolvasni
belőle, és két helyen kifejezetten félre is vezet.

1. **A válasz újra az adat mögé került.** Futás végén és archivált futás megnyitásakor a
   képernyőn a 63 vezérlős beállítópanel látszik. A verdikt 1900–1960 px mélyen kezdődik,
   a riport 23 974 px hosszú: 1440 × 900-as képernyőn ez 27 képernyőnyi görgetés. Az
   augusztusi „a válasz előzze meg az adatot” elv a kódban megvan, a gyakorlatban
   elveszett. 🔴
2. **A fejléc számai néha önmaguknak mondanak ellent.** A több mint tízszer rövidebb válaszidő
   mellett az áll: „91% — a szóráson belül”. Egy félbeszakított futásra pedig ez a
   főcím: „Minőségben a qwen3-8b-instruct vezet: 170/170 vs 3/11 pont”. Egy döntéstámogató
   eszközben ez a legsúlyosabb hibafajta, mert a bizalmat bontja, nem a kényelmet. 🔴
3. **A döntés a harmadik blokkban van.** A minőségkapuk felhasználási esetenként GO /
   NO-GO döntést adnak, vagyis pontosan azt, amire egy vezető kíváncsi. A sorrend
   mégis: beállítások → összpontszám → kategóriák → kapuk. 🟠
4. **A visszajelzés messze kerül a művelettől.** Ha a kapcsolódás nem sikerül, a hiba
   1661 px-lel a „Teszt” gomb alatt jelenik meg, élő régió nélkül. A felhasználó a
   gombra kattint, és nem történik semmi, amit látna. 🟠
5. **Az akadálymentesség visszacsúszott.** A riportban 469, a publikus oldalon 1438 elem
   bukik a kontrasztvizsgálaton. 11 űrlapmezőnek nincs hozzárendelt címkéje, és az
   oldalon nincs `main` tájékozódási pont. 🟠

A javasolt irány nem újratervezés, hanem **átrendezés**: külön *Eredmény* nézet, amely
döntéssel kezd (felhasználási esetenként GO / NO-GO), utána a különbség nagyságát mutatja
páros összevetésből, és a tesztszintű bizonyítékot oldalsó tartalomjegyzékből teszi
elérhetővé. A célképet a [7. pont](#7-célkép) mutatja.

---

## Megvalósítás — 2026. november 30.

*Ugyanaznap elkészült: a P0 teljes egészében, az augusztusból nyitva maradt tételek
mind, és a P1–P2 olcsóbb tételei. A mérés ugyanazzal a módszerrel készült, mint a
felülvizsgálat (1. pont), az ál-szerverrel.*

### Mérve, előtte és utána

| Mérőszám | Előtte | Utána |
| --- | --- | --- |
| A verdikt helye futás végén | 1886 px, a beállítópanel alatt | **17 px**: a képernyő teteje, a fókusz is ott van |
| A verdikt helye archivált futás megnyitásakor | 1959 px | **16 px** |
| A haladásjelző indítás után | kikerül a képből | **11 px**: felül, a Leállítás gombbal együtt |
| A kapcsolódás visszajelzése | 1661 px-lel lejjebb, élő régió nélkül | **a gomb mellett**, `role="status"` / `role="alert"`; betöltéskor magától lefut |
| Ellentmondó állítás az oldalon | 2 | **0** |
| axe, beállítás / riport / történet | 3 / 5 / 5 szabály, ~485 elem | **0 / 0 / 0** |
| axe, publikus dashboard (lista és részlet) | kontraszt ×1438 | **0** |
| Vízszintes túlcsordulás 820 / 390 px-en | 1419 / 1362 px | **820 / 390 px** |
| Automatikus ellenőrzések | verify-ui 33, verify-dashboard 27, verify-benchmarks 216 | **47, 30, 217**; `npm test` és `npm run build` hibátlan a Windows-gépen is |

![Archivált futás, javítás után](ux-felulvizsgalat-kepek/k18-utana-futas-vege.png)
*Archivált futás megnyitása után: a verdikt a képernyő tetején (fölötte, a görgetés
mögött, a beállítások egy sorba csukva). A csempék modellnévvel és aránnyal beszélnek:
„3,3-szor rövidebb válaszidő · 27/27 feladaton”. A kategóriasávok felirata már nem
vágódik le.*

### Ami elkészült

**P0 — bizalom**

- **Megszakított futás** (4.3). A hero főcíme: „Megszakított futás — 43/162 kérés készült
  el, ebből nem vonható le verdikt.” Csempék nincsenek, a kapuk mindenhol „NEM
  DÖNTHETŐ”-t mutatnak, piros magyarázattal. A leállításkor épp futó kérés nem kerül a
  pontozásba, és a félkész futás a Történetbe sem kerül be. 10% fölött a Leállítás
  megerősítést kér, a fókusz a biztonságos „Folytatás” gombra kerül.
- **Páros összevetés** (4.2). A válaszidő-, token- és sebességcsempe feladatonként veti
  össze a két modellt: a mediánok arányának mértani átlaga, előjelpróbával. A felirat
  modellnevet és arányt mond, `-szor/-szer/-ször` raggal. Vegyes irányú eltérésnél
  ezt írja: „nem kimutatható — 14:13 feladat” (győzelmek:vereségek feladatonként).
- **Görgetés** (3.1). Indításkor a haladásjelző, futás végén és archivált futás
  megnyitásakor a verdikt kerül felülre; a fókusz is odakerül. A csökkentett mozgás
  beállítását tiszteli.
- **Kapcsolódás** (3.2). „Kapcsolódás” a gomb neve, az eredmény mellette jelenik meg
  („Kapcsolódva · 3 modell elérhető”), induláskor egyszer magától lefut. A CORS-tájékoztató
  sikeres kapcsolódás után eltűnik.
- **Akadálymentesség** (6.2). Minden mezőnek van címkéje (`useId`), van `main`, `nav` és
  „Ugrás a tartalomra” hivatkozás, a nézetváltó `aria-pressed`-et kapott, a görgethető
  dobozok fókuszálhatók, a metrikachipek jelentése képernyőolvasónak is szól.

![Hideg indítás, javítás után](ux-felulvizsgalat-kepek/k17-utana-hideg-inditas.png)
*Hideg indítás: számozott lépések, a kapcsolódás magától lefutott, az eredménye a gomb
mellett áll, a CORS-tájékoztató eltűnt.*

![Megszakított futás, javítás után](ux-felulvizsgalat-kepek/k19-utana-megszakitott.png)
*Megszakított futás: verdikt és csempék nélkül, a kapuk „NEM DÖNTHETŐ” állapotban.*

**Az augusztusból nyitva maradt tételek** (2. pont) — mind lezárva:

| Augusztusi javaslat | Megoldás |
| --- | --- |
| Számozott lépések, „Kapcsolódás”, automatikus próba | 1. Kapcsolat · 2. Modellek · 3. Feladatok · 4. Futtatás, kész-jelöléssel |
| Az inaktív indítógomb indoklása | „Az indításhoz válassz B modellt, jelölj ki legalább egy feladatot.” — `aria-describedby`-jal |
| A pontozótábla sorai linkek | Minden sor a teszt részleteire ugrik |
| Sikeres import zöld tónusban | Zöld állapotsor `role="status"`-szal; a hiba külön, `role="alert"` |
| Közös „Megosztás” menü | Mindkét nézetből elérhető: „Ez a futás” (képek, HTML, JSON, JUnit) és „Az összes tárolt futás” (publikus dashboard, teljes történet). Escape-re zárul, nyilakkal bejárható |
| Futás közben a fül jelzése | A Mérés fülön pulzáló pont és „55/162” |
| Kontraszt | `slate-500` és sötétebb szöveg → `slate-400` (~7,5 : 1) az egész alkalmazásban; a dashboardon `--dim` / `--faint` új értékkel |
| Szempontszintű eltérés az összevetésben | „Mi változott szempontonként”: teljesült → bukik / bukott → teljesül, **modellenként párosítva** (ha a két futásban felcserélődött az A és a B, nem mutat hamis romlást) |

![Megosztás menü](ux-felulvizsgalat-kepek/k20-utana-megosztas.png)

**P1–P2-ből**

- **A pontozótábla hibaszövege** kontextust kap (5.1, 8.): „nincs szám a sorban (3.
  lekérdezés = 2 sor, 4. lekérdezés = 1 sor) · Kötött formátum: 2/4 sor értelmezhető” a
  korábbi „nincs szám a sorban, nincs szám a sorban, 2/4 sor értelmezhető” helyett. Két
  sorba tör, nem vágódik le; a tesztnév-oszlop szélesebb.
- **Tesztkártya** (5.1): a két fejléc két rögzített sorból áll, így az A és a B válasz
  egy magasságban kezdődik. A navigációs chipek jelölése „A 3 · B 4 / 4”.
- **Diagramok** (4.5): a „Válaszidő tesztenként” tengelyén a teszt sorszáma, a teljes név
  a buborékban; a jelmagyarázat modellnevet mond. Az időbeli alakulás tengelye nem vágja
  le a négyjegyű számokat. A fej-fej tábla egy alapra számol („A 2,4-szer jobb”), és
  `hu-HU` számformátumot használ.
- **Tételelemzés** (5.3): a legtöbbet mondó *nem üres* csoporttal nyílik.
- **VRAM-napló**: a riport végére került; a bemelegítés semleges színű, saját felirattal.
- **Reszponzivitás** (6.3): a kategóriaprofil telefonon két oszlopra vált, a fejléc
  URL-chipje kisebb képernyőn eltűnik.
- **Publikus dashboard** (7.): a részletes nézet **„Döntés” blokkal kezd** — profilonként
  GO / NO-GO a két modellre, a bukott kapuk felsorolásával —, a technikai megjegyzések
  utána jönnek. Telefonon a futáslista futásonként egy kártya. A kategória- és a
  sávdiagramok felirata nem vágódik le (az appban sem), a fej-fej tábla ugyanazt a
  `-szor/-szer` formát használja, mint az app.

![Dashboard mobilon](ux-felulvizsgalat-kepek/k21-utana-dashboard-mobil.png)

### Ami az első körben nyitva maradt

*A második körben ezek is elkészültek, a használhatósági teszt kivételével — lásd
[Második kör](#második-kör--a-nyitott-tételek).*

| Tétel | Miért nem most |
| --- | --- |
| Külön *Eredmény* fül, függelékkel (4.1) | Szerkezeti átrendezés; a görgetéskezelés és az összecsukott konfig a gyakorlati hatás nagy részét már hozza |
| Oldalsó, csoportosított tartalomjegyzék, „csak ahol eltérnek” szűrő | Az Eredmény füllel együtt érdemes |
| „Várt és kapott” táblázat (5.1) | A validátoroknak strukturált kimenet kell (kérdés, kulcs, kapott érték külön mezőben) — 27 validátor |
| Profilválasztó és haladó beállítások lenyílóban; egymodelles mód (3.3) | Önálló funkciók |
| A slotbetű helyett mindenhol modellnév (4.4) | A csempéken, a diagram-jelmagyarázatban és a döntés-blokkban megtörtént; a régi „A / B” feliratok még több helyen élnek |
| Egységes `hu-HU` számformátum mindenhol | A közös `fmt()` cseréje a CLI és az exportok kimenetét is érinti; a látható helyek (csempék, fej-fej, tengelyek) már `hu-HU`-sak |
| Kontraszt-tokenek (`text-muted`, `text-subtle`) | Most közvetlen csere történt; a tokenekre átállás a következő témaváltásnál |
| Az összevetés összesítő számai | Slotonként számolnak; felcserélt modelleknél a beállítás-eltérés listája jelzi a cserét |
| Dinamikus import (6.4), használhatósági teszt és NVDA-próba (9.) | Változatlanul javasolt |

### Viselkedésváltozások, amiről tudni kell

- **A megszakított futás nem kerül a Történetbe.** A részeredmény a képernyőn
  megnézhető és exportálható, de trendbe és összevetésbe nem kerül.
- **A hibaszöveg formátuma megváltozott** a riportban és a JSON-exportban (a `runs.json`-ban
  is), lásd fent. A pontszámok és a szempontok nem változtak. Aki a szövegre egyezéssel
  szűrt, igazítsa hozzá.
- **A publikus dashboard `index.html`-jét egyszer újra fel kell tölteni**, hogy a
  döntés-blokk és a mobilnézet megjelenjen; a `runs.json` változatlanul jó.
- A javítás előtti forrás: `_backup-2026-11-30-ux-elott\`.

---

## Második kör — a nyitott tételek

*Ugyanaznap délután. Ugyanazzal az ál-szerverrel és ugyanazzal a mérési móddal
ellenőrizve; a javítás előtti állapot a `_backup-2026-11-30-nyitott-elott\` mappában.*

### Mérve

| Mérőszám | Korábban¹ | Most |
| --- | --- | --- |
| Vezérlők a hideg indítás képernyőjén | 63 | **23** |
| Hol kezdődik a döntés futás után | a verdikt a képernyő tetején, a kapuk a 3. blokkban | **a Döntés blokk 97 px-en**, a kapukból levezetett mondattal |
| A riport hossza (1440 × 900, 27 feladat) | 23 974 px | **20 039 px**; „Ahol eltérnek” szűrővel **16 166 px**, a függelék csukva |
| axe: Mérés / Eredmény / Eredmény nyitott függelékkel / Történet / egymodelles eredmény | 0 / 0 / – / 0 / – | **0 / 0 / 0 / 0 / 0** |
| Vízszintes túlcsordulás 820 / 390 px-en | 820 / 390 | **820 / 390** |
| Az első betöltés JavaScriptje | 870 kB (gzip 261 kB) egy darabban | **511 kB (gzip 162 kB)**; a diagramok és a képexport csak akkor töltődnek le, amikor kellenek |
| Automatikus ellenőrzések | verify-ui 47, verify-dashboard 30, verify-history 27 | **56, 33, 29**; `npm test` és `npm run build` hibátlan a Windows-gépen is |

¹ Az első kör utáni állapot; ahol az első kör nem mért újra (vezérlőszám, riporthossz,
csomagméret), ott a felülvizsgálat napi érték.

### Ami elkészült

**Eredmény fül** (4.1, 7.). Három fül: *Mérés · Eredmény · Történet*. Futás végén és
archivált futás megnyitásakor az *Eredmény* nyílik meg, a fókusszal együtt. A
szerkezet a 4.1-es javaslat:

1. **Döntés** — egy mondat a kapukból („Felhasználási esetenként: qwen3-8b-instruct
   mindháromra megfelel, gemma-3-12b-it egyikre sem felel meg.”), alatta profilonként
   GO / NO-GO, NO-GO-nál a bukott kapukkal és a mért értékkel. A teljes kaputábla egy
   kattintásra lenyílik.
2. **A különbség** — a páros összevetésű csempék.
3. **Kategóriák.**
4. **Feladatok** — oldalsó, kategóriánként csoportosított tartalomjegyzékkel,
   modellenként egy állapotponttal, és *Mind / Ahol eltérnek / Hibás* szűrővel.
   Kisebb képernyőn a szűrő a Feladatok fejlécébe kerül, a tartalomjegyzék helyett a
   vízszintes tesztsor marad.
5. **Függelék** — futási jelentés, gép, diagramok, VRAM-napló, megosztható kártya;
   csukva, minden exportban nyitva.

A *Mérés* fülön, ha van kész eredmény, egy sor mutatja és visz át rá. Az összecsukott
konfig ezzel feleslegessé vált, kikerült.

![Eredmény fül](ux-felulvizsgalat-kepek/k22-eredmeny-ful.png)

**„Várt és kapott” táblázat** (5.1). Minden feladat ezzel kezdődik: szempontonként
mit vártunk, mindkét modellnél hány futásban teljesült, és ahol nem, mi volt a
válaszban („kódblokkba csomagolva”, „kitalált mondott létezőnek”). Alatta a futásonkénti
pontok, a metamorf változatok jelölésével. A pontozási szabályok egy kattintással
oszlopként nyílnak ki; a nyers válaszok és a prompt alá csukódtak.

![Várt és kapott](ux-felulvizsgalat-kepek/k23-vart-es-kapott.png)

**Egymodelles mód** (3.3). A 2. lépésben: *Két modell összevetése / Egy modell mérése*.
Egy modellnél a kérdés az, megfelel-e a felhasználási esetek kapuinak, ezért a
verdikt a modell saját számait mondja („qwen3-8b-instruct: 102/102 pont (100%) —
egymodelles mérés.”), a csempék összevetés nélkül állnak, és a Döntés blokk egy
oszlopos. A futás üres B modellel tárolódik, ahogy a parancssori futtató is tárolja;
a Történet, az összevetés és a publikus dashboard is egy oszlopban mutatja.
Archivált egymodelles futás egymodelles módban nyílik meg.

![Egymodelles beállítás](ux-felulvizsgalat-kepek/k24-egymodelles-beallitas.png)

![Egymodelles eredmény](ux-felulvizsgalat-kepek/k25-egymodelles-eredmeny.png)

**Profilválasztó és haladó beállítások** (3.3). A feladatoknál négy profil — *Teljes
készlet, Általános, Csak QA, Gyors* — és a *Saját*; a 27 jelölő a „Feladatok
testreszabása” mögött, kategóriánként csoportosítva, csoportszintű jelölővel. A
mintavételi és betöltési paraméterek modellenként egy összefoglaló sor mögé kerültek
(„temp 0 · top_p 1 · max 4096 token · seed 42 · ctx 8192”); független paramétereknél
maguktól nyitva vannak, mert ott van mit nézni.

**Modell szerinti összevetés.** Két futás összevetése — az appban és a dashboardon is —
modellnév szerint párosít. Ha az A és a B a két futás között helyet cserélt, a régi,
slotonkénti tábla két különböző modellt vetett össze, és változásnak nevezte; most
„qwen3-8b-instruct — minőség” sorok vannak, és ami csak az egyik futásban szerepel,
azt külön megnevezi.

**Modellnevek a slotbetű helyett** (4.4): a pontozótábla fejléce, a diagramok tengelye
és jelmagyarázata, a dashboard sávdiagramjai is modellnevet mondanak.

**Számformátum** (8.): a felületen minden szám `hu-HU` — tizedesvessző, „mp” az „s”
helyett. A CLI és a JSON változatlan.

**Színtoken** (6.1): `text-muted` (`#94a3b8`, ~7,5 : 1) a `tailwind.config.js`-ben; a
komponensek ezt használják mind a több mint 200 helyen, ahol eddig közvetlen szürke árnyalat állt.

**Dinamikus import** (6.4): a diagramkönyvtár és a képexport csak első használatkor
töltődik le.

**Mobil** (6.3): a Döntés blokk telefonon a felhasználási esetet külön sorba teszi, a
két verdikt alatta áll egymás mellett.

![Döntés mobilon](ux-felulvizsgalat-kepek/k26-mobil-dontes.png)

### Ami továbbra is nyitva van

| Tétel | Miért |
| --- | --- |
| Használhatósági teszt és NVDA-próba (9.) | Emberek kellenek hozzá; a tesztterv a 9. pontban kész |
| A „várt és kapott” táblázat strukturált validátor-kimenettel (külön „kulcs” és „kapott” mező) | A mostani tábla a szempont nevéből és a leletből építkezik — a legtöbb tesztnél ez megadja a kulcsot („1. feladat = 50”), de nem mindenhol |
| A tartalomjegyzékben az épp látható szakasz kiemelése | Kényelmi funkció, nem a megértés akadálya |
| `fmt()` a CLI-ben és az exportokban | Szándékosan maradt pontos tizedes: gépi feldolgozásra szánt kimenet |
| A fő JavaScript-csomag még 511 kB | A Vite 500 kB-os figyelmeztetése marad; tovább bontani a React-komponensfát kellene |

### Tudnivalók

- A **publikus dashboard új `index.html`-je már a `dashboard\` mappában van** (a régi a
  mentésben). A `runs.json` maradhat; feltöltéskor elég az `index.html`-t cserélni.
- Az összevetés sorainak neve megváltozott („A token” → „qwen3-8b-instruct — token”).
- A `start.bat` újraindítása kell, hogy a Docker-kép az új forrásból épüljön.

---

## 1. Módszer

| | |
| --- | --- |
| **Felület** | A `D:\model_tester` mostani forrása, Vite fejlesztői szerverrel |
| **Adat** | Ál-LM Studio szerver két, szándékosan eltérő modellel: az egyik minden tesztre helyes választ ad és gyors; a másik a valós modellekre jellemző hibákat követi el (kódblokkba csomagolt JSON, bruttó a nettó helyett, elterelő kód, végrehajtott injekció), gondolatmenetet ír, és ~2,4-szer lassabb. A `/api/v0` statisztikák és a `/api/v1` modellkezelés is működik, így a teljes folyamat végigjárható |
| **Bejárt folyamatok** | Hideg indítás → kapcsolódás → modellválasztás → 162 kéréses futás → eredmény → történet → import → összevetés → tételelemzés → archivált futás → publikus dashboard; hibaágak: elérhetetlen szerver, megszakított futás |
| **Nézetek** | 1440 × 900 (asztali), 1280 × 800 (laptop), 820 × 1180 (tablet), 390 × 844 (mobil) |
| **Mérés** | Playwright + Chrome; axe-core 4 (WCAG 2.1 AA + best practice); billentyűzetes bejárás; elemek pozíciója és mérete DOM-ból; Vite build mérete |
| **Ami nincs benne** | Valódi felhasználókkal végzett teszt, képernyőolvasós (NVDA) próba, valódi LM Studio. Ezt a 9. pont pótolja egy rövid tesztterv formájában |

A képernyőképek az `ux-felulvizsgalat-kepek/` mappában vannak; a modellnevek és a számok
az ál-szerver adatai, nem valódi mérés.

### Mért értékek egy helyen

| Mérőszám | Érték |
| --- | --- |
| Vezérlők a hideg indítás képernyőjén | 63 (köztük 27 tesztjelölő és 18 slot-paraméter) |
| A riport hossza 1440 × 900-on | 23 974 px ≈ 27 képernyő |
| A riport hossza 390 px-es mobilon | 40 383 px ≈ 48 képernyő |
| A verdikt helye futás után és archivált futás megnyitásakor | 1886 px (élő futás) / 1959 px (archivált); a képernyőn a beállítópanel látszik |
| A kapcsolódási hiba távolsága a „Teszt” gombtól | 1661 px, `role="alert"` / `aria-live` nélkül |
| axe, riport | kontraszt ×469 (súlyos), címke nélküli mező ×11 (kritikus), görgethető, de fókuszálhatatlan régió ×3, nincs `main` |
| axe, publikus dashboard | kontraszt ×1438 (súlyos) |
| Jellemző kontraszthiba | `slate-500` (#64748b) a #070d1f háttéren: **4,06 : 1** — a kis szöveghez 4,5 : 1 kell |
| Vízszintes túlcsordulás | 820 px-en a lap 1419 px széles, 390 px-en 1362 px |
| JavaScript-csomag | 870 kB egyetlen darabban (gzip 261 kB) |

---

## 2. Mi valósult meg az augusztusi javaslatokból

*A felülvizsgálat napján mért állapot. Azóta minden nyitott tétel elkészült — lásd
[Megvalósítás](#megvalósítás--2026-november-30).*

| Augusztusi javaslat | Állapot | Megjegyzés |
| --- | --- | --- |
| Verdikt-hero a riport tetején | ✅ / ⚠️ | Megvan és jó, de a riport a beállítópanel alatt kezdődik, ezért futás után sem látszik (4.1) |
| Az összegző kártya lenyitható szekcióba | ✅ | „Megosztható kártya (előnézet)” a riport végén |
| Ragadós tesztnavigáció | ✅ / ⚠️ | 27 tesztből 1440 px-en 7 chip fér ki, a többi vízszintesen elgörgetve, csoportosítás nélkül |
| A pontozótábla sorai ugró linkek | ❌ | |
| Összecsukott konfig, körszámláló, hátralévő idő | ✅ | Jól működik; a görgetés viszont nem követi (3.1) |
| Számozott lépések, „Kapcsolódás” felirat, automatikus próba | ❌ | A gomb ma is „Teszt” — 27 teszt mellett ez a legfélreérthetőbb szó a felületen |
| Az inaktív indítógomb mondja meg, miért inaktív | ❌ | Se felirat, se `title` |
| Sikeres import zöld tónusban | ❌ | Az „Egy futás betöltve” ma is borostyán figyelmeztetésként jelenik meg |
| Közös „Megosztás” menü | ❌ | Az export a fejlécben, a publikus dashboard a Történet fülön |
| Futás közben a Történet fül jelzése | ❌ | |
| Kontraszt (`slate-600` → `slate-500`) | ⚠️ | Megtörtént, de a `slate-500` ezen a háttéren sem éri el a 4,5 : 1-et (6.1) |
| `focus-visible` minden interaktív elemen | ✅ | Globális szabály, jól látszik |
| `aria-label` az ikongombokon | ✅ | A Történet tábla gombjain megvan |
| Csökkentett mozgás | ✅ | Globálisan |
| Szempontszintű regressziós eltérés az összevetésben | ❌ | Az összevetés ma is csak összesítő számokat mutat (5.2) |

---

## 3. Első futásig

![Hideg indítás](ux-felulvizsgalat-kepek/k01-hideg-inditas.png)

### 3.1 Görgetés: a képernyő nem követi az állapotot 🔴

Az alkalmazásban egyetlen helyen van programozott görgetés: a tesztnavigációban. Ezért:

- **Indításkor** a felhasználó ott marad, ahol az indítógomb volt. Közben a konfig
  összecsukódik, így a haladásjelző fejléce (aktuális teszt, hátralévő idő, Leállítás)
  kikerül a képből, és a haladáslista alja látszik.
- **Futás végén** a konfig újra kinyílik, és a verdikt alá csúszik.
- **Archivált futás megnyitásakor** az oldal tetejére ugrik, ahol a szerkeszthető
  beállítópanel áll.

![Indítás után](ux-felulvizsgalat-kepek/k03-inditas-utan.png)
*Indítás után 2 másodperccel: a haladásjelző fejléce nem látszik.*

![Futás vége](ux-felulvizsgalat-kepek/k04-futas-vege.png)
*Futás vége: a verdikt a kinyílt beállítópanel alatt kezdődik.*

![Archivált futás](ux-felulvizsgalat-kepek/k05-archivalt.png)
*Archivált futás megnyitása a Történetből: az oldal teteje a szerkeszthető beállítópanel. Ilyenkor az sem egyértelmű, hogy egy mező módosítása az archivált futásra vonatkozik-e, vagy egy új mérésre.*

**Javaslat.** Három `scrollIntoView` és egy szabály. Indításkor a haladásjelző kerül
felülre. Futás végén és archivált futás megnyitásakor a verdikt. A konfig futás után
összecsukva marad („Beállítások módosítása” gombbal), amíg a felhasználó ki nem nyitja.
Ez fél nap munka, és a legtöbbet javít a teljes áttekintésből.

### 3.2 A kapcsolódás visszajelzése nem látszik 🟠

![Kapcsolódási hiba](ux-felulvizsgalat-kepek/k02-kapcsolodasi-hiba.png)
*A „Teszt” után, elérhetetlen szerverrel: a hibaüzenet 1661 px-lel lejjebb van.*

Sikeres kapcsolódás után sincs a gomb mellett visszajelzés. Csak az látszik, hogy a
modellmező szövegmezőből legördülő lista lett, és az első két modell magától kiválasztódik.

**Javaslat.**
- A gomb mellett állapotsor: „✓ Kapcsolódva · 3 modell · betöltve: Llama 3.1 8B”, vagy a
  hiba, `role="status"` / `role="alert"` mellett.
- A gomb neve legyen **„Kapcsolódás”**, és betöltéskor egyszer automatikusan fusson le.
- Ha a CORS-tájékoztató a kapcsolódás után is ott marad, csak zaj: sikeres kapcsolódás
  után csukódjon össze.
- Az automatikus modellválasztás jó, de a betöltött modell kerüljön az A slotba, a
  második választás pedig legyen láthatóan javaslat („javasolt: …, módosítsd”).

### 3.3 A konfigurációs képernyő 63 vezérlője egyszerre látszik 🟠

A 27 tesztjelölő kilenc sorban, sorszám szerint áll; a QA-csoport 15 tesztje mindegyikén
ott a „QA — ” előtag és a „QA szaktudás” címke is. A slot-paraméterek összekötött módban
a B oldalon szürkén ismétlődnek. A kezdő felhasználónak három döntése van: melyik két
modell, milyen profil, mennyi ismétlés. Ehhez képest 63 vezérlőt lát.

**Javaslat.**
- **Profilválasztó az első helyen** (Általános / Csak QA / Gyors / Saját), a 27 jelölő
  lenyitható „Feladatok testreszabása” mögé, kategóriák szerint csoportosítva, csoport
  szintű jelölővel.
- A **mintavételi és a betöltési paraméterek** egy „Haladó beállítások” lenyíló mögé,
  összefoglaló sorral: „temp 0 · top_p 1 · 4096 token · seed 42 · ctx 8192”. Eltérő
  paramétereknél a lenyíló magától kinyílik, mert ott van mit nézni.
- **Az inaktív indítógomb mondja meg, mi hiányzik**: „Válassz B modellt”, „Nincs kijelölt
  feladat”.
- **Egymodelles mód.** A parancssori futtató tud egy modellt mérni, a felület nem. A
  kapuk („megfelel-e ez az egy modell a tesztelői munkára?”) éppen ebben a módban a
  legértékesebbek.

---

## 4. Az eredmény — szerkezet és bizalom

### 4.1 A sorrend nem a döntés sorrendje 🔴

A riport ma ebben a sorrendben áll (archivált futás, 1440 × 900):

| # | Blokk | Kezdete (px) |
| --- | --- | --- |
| — | Beállítópanel (kinyitva) | 259 |
| 1 | Verdikt + 4 csempe | 1959 |
| 2 | Kategóriaprofil | 2266 |
| 3 | Minőségkapuk | 2609 |
| 4 | Futási jelentés | 3338 |
| 5 | Gép | 3770 |
| 6 | Diagramok, fej-fej tábla, pontozótábla, VRAM-napló | ~4100–7800 |
| 7 | 27 tesztrészlet | 7879–23 757 |
| 8 | Megosztható kártya | 23 783 |

A döntéshez a 3. blokkra van szükség. A 4–6. blokk függelék: provenance, ami a mérés
hitelességét adja, de olvasási sorrendben nem kell előre.

**Javaslat: Mérés | Eredmény | Történet**, három fül. Az *Eredmény* fül szerkezete:

1. **Döntés:** egy mondat a kapukból levezetve, alatta felhasználási esetenként GO /
   NO-GO, a bukott kapukkal.
2. **A különbség nagysága:** páros összevetésből (4.2), modellnévvel.
3. **Kategóriák.**
4. **Feladatok:** oldalsó, kategóriánként csoportosított tartalomjegyzékkel, „csak ahol
   eltérnek” szűrővel.
5. **Függelék:** futási jelentés, gép, VRAM-napló, diagramok, megosztható kártya.

### 4.2 A „szóráson belül” címke nagy különbségre is rákerül 🔴

![Verdikt-csempék](ux-felulvizsgalat-kepek/k06-verdikt.png)

A válaszidő 0,05 mp az egyik modellnél, 0,55 mp a másiknál, és mind a 27 feladaton az
első a gyorsabb. A csempe mégis ezt írja: „91% — a szóráson belül”. Ugyanez történik a
generált tokennél (2505 vs 20 259).

**Ok** (`verdict.ts`, `headlineMetrics`): a „zaj” itt az összes futás összes
tesztjének szórása. Ebben a feladatok közötti különbség dominál (egy Python-kód és egy
számsor hossza nagyon más), nem az ismétlések ingadozása. A sebességnél a token/mp a
feladatok között egyenletes, ezért ott a jelzés helyes, így a két szomszédos csempe
következetlennek látszik.

**Javaslat.** A minőségnél már jól működő elvet kell átvinni az időre és a tokenre:
**páros összevetés feladatonként**. Feladatonként a két modell mediánjának aránya, ezek
mértani átlaga („12× rövidebb”), és előjelpróba arra, hány feladaton gyorsabb („27/27
feladaton”). A felirat így arányt mond, és modellnévvel mondja: „qwen3 12× rövidebb”,
nem „A javára 91%”.

Ugyanitt **a százalékok alapja is egységesítendő.** A fej-fej táblában a sebesség
„+136,7%”, a teljes futásidő „+89,7%”: egyszer a kisebbhez, egyszer a nagyobbhoz
viszonyítva. Döntéshozónak az „×-szer” forma egyértelmű, a százalék nem.

### 4.3 A megszakított futás teljes eredménynek látszik 🔴

![Megszakított futás](ux-felulvizsgalat-kepek/k07-megszakitott.png)
*Leállítás 7 másodperc után: „vezet: 170/170 vs 3/11 pont”, „A javára 267%”.*

A Leállítás megerősítés nélkül azonnal megáll, és a félkész eredmény ugyanazzal a
felülettel jelenik meg, mint egy teljes futás. Három gond van vele:

- A főcím két különböző nevezőjű pontszámot hasonlít össze.
- A B modell „Kódgenerálás 0/7” sora azért 0, mert a leállításkor futó kérés is
  bekerült, sikertelen válaszként. A megszakítást a modell hibájaként pontozza.
- A kapuk ugyanott helyesen „NEM DÖNTHETŐ”-t mondanak, vagyis az oldal két blokkja két
  különböző dolgot állít.

**Javaslat.** A megszakított futás kapjon jól látható állapotot: „Megszakítva · 87/162
kérés”. Ilyenkor a hero ne vonjon le verdiktet, csak a kapuk „nem dönthető” állapota
látsszon. A megszakított kérés ne kerüljön az eredmények közé. A Leállítás kérjen
megerősítést, ha a futás már 10%-on túl van.

### 4.4 A fejléc színnel kódol, és kétféleképpen nevezi a modelleket 🟡

A csempéken a modellt csak egy indigó vagy smaragd pötty azonosítja; a főcím modellnevet,
a csempe alja „A javára”-t mond, a diagramok „A modell / B modell”-t. Színtévesztőnek és
a képernyőolvasónak a pötty nem információ.

**Javaslat.** Mindenhol modellnév (hosszú névnél rövidített, a teljes név tooltipben),
a slotbetű csak másodlagos jelölés. A sorrend legyen állandó: felül mindig az A.

### 4.5 Diagramok 🟡

![Olvashatatlan tengely](ux-felulvizsgalat-kepek/k11-tengely.png)

- **„Válaszidő tesztenként”:** 27 feliratnál a vízszintes tengely összefolyik. Fekvő
  sávdiagramként (tesztnév a függőleges tengelyen, kategóriánként csoportosítva) olvasható
  lenne, és a 4.2-es arányokat is meg lehetne mutatni benne.
- **Az idő-, sebesség- és TTFT-diagram** két oszlopot mutat, amit a csempe már egy
  számmal elmond. Ezek a függelékbe valók.
- **Az időbeli alakulás függőleges tengelye levágja a négyjegyű számokat**: „1950”
  helyett „l950” látszik (5.3-as kép).

---

## 5. Részletek, történet, összevetés

### 5.1 A tesztszintű nézet: a bizonyíték kiolvasható, de nem kényelmesen 🟠

![Pontozótábla](ux-felulvizsgalat-kepek/k08-pontozotabla.png)

- **A pontozótábla hibaüzenetei töredékek.** „6 lett, 3 lett”, „17 lett, 48210 lett”,
  „hiányzik vagy hibás, hiányzik vagy hibás, hiányzik vagy hibás” — nem derül ki, *mi*
  lett 6, és mi lett volna helyes. A mutációs tesztnél ugyanaz a mondat négyszer
  ismétlődik, és kifut a sorból:

  ![Ismétlődő üzenet](ux-felulvizsgalat-kepek/k09-mutacio-uzenet.png)

- **A tesztnév oszlopa túl keskeny**: a nevek két-három sorba törnek, miközben a sor
  jobb fele üres.
- **A modell válasza nyers szövegként jelenik meg.** A kulcsot nem látni mellette, a
  JSON- és táblás válaszok sincsenek strukturáltan megjelenítve.
- **Az A és a B kártya fejléce eltérő magasságú.** A gondolatmenet-chip miatt a B
  metrikái új sorba törnek, és a két válasz nem ugyanott kezdődik:

  ![Tesztfejléc](ux-felulvizsgalat-kepek/k10-tesztfejlec.png)

- **A metrikachipek** (⏱ ⚡ # 🧠) jelentése csak egérrel, `title`-ből derül ki;
  billentyűzettel és érintőképernyőn nem.
- **A navigációs chipek jelölése** („4 · 3/4”) magyarázat nélkül nem olvasható.

**Javaslat: „várt és kapott” táblázat** minden zárt formájú tesztnél. Soronként a
kérdés, a kulcs, a két modell válasza ✓ / ✗ jellel, és a hiba oka egy mondatban. A
validátorok ezt az információt már előállítják, csak töredékként adják át a felületnek.
A nyers válasz, a prompt és a pontozási szabály lenyíló alatt marad. Ahol metamorf
ismétlés futott, itt jelenjenek meg a változatonkénti pontok (7. pont, második kép).

### 5.2 Történet és összevetés 🟡

- Az **összevetés** csak összesítő számokat mutat. Tesztelői szemmel a kérdés az, *mi*
  romlott el: a teljesült → bukott szempontok listája, a két válasszal (augusztusi
  javaslat, ma is nyitott).
- A **sikeres import** borostyán figyelmeztetésként jelenik meg.
- A **tárhelykijelzés** egy tárolt futás mellett „0 B / 10 GB”-t mutatott; a második
  futás után már helyes értéket.
- A **kijelölő jelölőnégyzet** oszlopának nincs fejléce és felirata. Hogy két futás
  kijelölése összevetést nyit, csak a jobb felső „… kijelölve összevetéshez” számlálóból
  derül ki.

### 5.3 Tételelemzés 🟡

![Tételelemzés](ux-felulvizsgalat-kepek/k12-tetelelemzes.png)

A nézet a „Senki sem teljesíti (0)” szűrővel nyílik, vagyis üres listával. Az
alapértelmezett szűrő a legtöbbet mondó, nem üres csoport legyen. Két futásnál ez a
„Szétválasztó (43)”: ezek a szempontok döntik el a különbséget.

---

## 6. Akadálymentesség, reszponzivitás, teljesítmény

### 6.1 Kontraszt 🟠

A kis szürke segédszöveg (`text-slate-500`, #64748b) a sötét kártyaháttéren 3,8–4,2 : 1
kontrasztú. Ez a riportban 469, a publikus oldalon 1438 elemet érint. Az augusztusi
`slate-600` → `slate-500` csere nem volt elég, mert a kártyák háttere sötétebb lett.

**Javaslat:** két szemantikus szövegszín-token, `text-muted` (`slate-400`, ~7 : 1) és
`text-subtle` (`slate-500`, csak 18,66 px fölött vagy díszítő szerepben), és a
komponensek ezekre hivatkozzanak, ne közvetlenül a Tailwind színekre. Így a következő
háttérváltozás nem rontja el újra.

### 6.2 Képernyőolvasó és billentyűzet 🟠

- **11 mezőnek nincs címkéje.** A feliratok `<label>`-ként ott vannak, de `htmlFor` /
  `id` nélkül; a felolvasó csak annyit mond: „szerkesztőmező, 0”. Ugyanez igaz a
  trendválasztó legördülőre is.
- **Nincs `main`, `nav` vagy `header` tájékozódási pont,** és nincs „Ugrás az
  eredményre” hivatkozás. Billentyűzettel a verdiktig ~60 tabulátor vezet.
- **A Mérés / Történet váltó** állapotát csak a háttérszín jelzi. `aria-pressed` vagy
  `role="tablist"` kellene.
- **Az Exportálás menü** nem zárul Escape-re, és nincs `aria-expanded` /
  `aria-haspopup` attribútuma.
- **A görgethető válaszdobozok** nem kaphatnak fókuszt (`tabindex="0"` hiányzik).

### 6.3 Reszponzivitás 🟡

![Mobil](ux-felulvizsgalat-kepek/k14-mobil.png)
*390 px: a kategóriaprofil levágja a modellneveket, a dashboard futáslistája kifut.*

Az alkalmazás asztali eszköz, ezért ez nem elsőrendű, de két dolog mégis számít:

- **Tableten (820 px)** az oldal 1419 px széles. A pontozótábla hibaszövegei nem
  törnek, és az egész lapot szélesítik.
- **A publikus dashboardot** a döntéshozó jó eséllyel telefonon nyitja meg egy
  LinkedIn- vagy Teams-linkről. Ott 72 891 px hosszú, és a futáslista vízszintesen kifut.

### 6.4 Teljesítmény 🟡

A JavaScript egyetlen, 870 kB-os darab (gzip 261 kB). Helyi eszköznél ez nem szűk
keresztmetszet, de a diagramkönyvtár (Recharts) és a képexport (html-to-image) csak az
eredménynézetben kell. Két dinamikus importtal az első betöltés a felére eshet. Alacsony
prioritás.

---

## 7. Célkép

Két vázlat a javasolt irányról; az adatok az ál-szerver futásából valók.

![Javasolt eredményképernyő](ux-felulvizsgalat-kepek/k15-javaslat-eredmeny.png)

**Eredmény fül, döntéssel kezdve.** Felül a futás állapota (teljes / részleges /
megszakított / metamorf) és a két leggyakoribb művelet (Újrafuttatás, Megosztás). Bal
oldalon kategóriánként csoportosított tartalomjegyzék, modellenként állapotpöttyel, és
„csak ahol eltérnek” szűrővel. A főoszlop a 4.1-es sorrendet követi.

![Javasolt tesztrészlet](ux-felulvizsgalat-kepek/k16-javaslat-teszt.png)

**Tesztrészlet „várt és kapott” táblázattal.** A kulcs és a két válasz egy sorban, a hiba
oka mondatként. Alul az ismétlések és a metamorf változatok pontjai; minden más (nyers
válasz, prompt, pontozási szabály) lenyílóban.

### A publikus dashboardra ugyanez

A dashboard részletes nézete ma a „Determinisztikus dekódolás” technikai megjegyzéssel
kezdődik, és nincs rajta verdikt. A kategóriasávok felirata alul levágódik:

![Dashboard](ux-felulvizsgalat-kepek/k13-dashboard.png)

A dashboard olvasója nem az, aki mért, hanem akinek döntenie kell. Ugyanaz a
döntés-blokk kerüljön a tetejére, mint az Eredmény fülre; a technikai megjegyzések
menjenek a függelékbe; mobilon a futáslista kártyákká alakuljon.

---

## 8. Mikroszöveg és számformátum 🟡

| Hely | Most | Javasolt |
| --- | --- | --- |
| Kapcsolódás gomb | „Teszt” | „Kapcsolódás” |
| Tizedesjel | „0,05 mp” (hero) és „0.05s” (fej-fej), „95,1” és „95.07” | Mindenhol `hu-HU`: tizedesvessző, „mp” |
| Egész számok | „2505.00 vs 20259.00” | „2505 vs 20 259” |
| Különbség | „A javára 91%”, „+136,7%”, „+89,7%” | „12× rövidebb”, „2,4× gyorsabb” (4.2) |
| Pontozótábla hibaüzenet | „6 lett, 3 lett” | „1. lekérdezés: 6 (helyes: 7) · 3. lekérdezés: 3 (helyes: 2)” |
| Bemelegítő kérés a VRAM-naplóban | Borostyán színű, mintha figyelmeztetés volna | Semleges információ — nem hiba |
| Sikeres import | Borostyán | Zöld, pipával |
| Tesztválasztó | „· metamorf”, „· futtatható” | Ikon és rövid tooltip („a 2. ismétléstől átírt promptot kap”) |

---

## 9. Ütemterv

| Fázis | Tétel | Hatás | Ráfordítás |
| --- | --- | --- | --- |
| **P0 — bizalom** | Megszakított futás állapota, verdikt nélkül; a megszakított kérés ne kerüljön a pontozásba; megerősítés a Leállításra (4.3) | Nem állít valótlant | ~3 óra |
| | Páros összevetés a válaszidő- és a tokencsempén; arány × formában (4.2) | Nem mond ellent magának | ~4 óra |
| | Görgetéskezelés: indítás → haladás, vége / archivált → verdikt; a konfig összecsukva marad (3.1) | A válasz látszik | ~3 óra |
| | Kapcsolódási állapotsor a gomb mellett, élő régióval; „Kapcsolódás” felirat; automatikus próba (3.2) | Az első futás akadálya | ~3 óra |
| | Címkék (`htmlFor` / `id`), `main` / `nav`, ugrólink (6.2) | Kritikus akadálymentességi hibák | ~2 óra |
| **P1 — szerkezet** | Eredmény fül; döntés-blokk a kapukból; függelék (4.1, 7.) | A döntés az első képernyőn | ~1,5 nap |
| | Oldalsó, csoportosított tartalomjegyzék; a pontozótábla sorai linkek | 27 teszt navigálható | ~4 óra |
| | „Várt és kapott” táblázat; strukturált validátor-üzenetek (5.1) | A bizonyíték olvasható | ~1,5 nap |
| | Kontraszt-tokenek (6.1); x-tengely és y-tengely javítása (4.5) | AA-megfelelés, olvasható diagramok | ~4 óra |
| | Dashboard: döntés-blokk felül, mobilkártyák, levágott sávfeliratok (7.) | A megosztott oldal is döntést mutat | ~1 nap |
| **P2 — finomítás** | Profilválasztó és haladó beállítások lenyílóban; az inaktív gomb indoklása (3.3) | Kevesebb vezérlő az első képernyőn | ~1 nap |
| | Egymodelles mód a felületen | A kapuk fő használati esete | ~1 nap |
| | Szempontszintű eltérés az összevetésben; tételelemzés alapszűrője (5.2, 5.3) | Mi romlott el két futás között | ~1 nap |
| | Mikroszöveg és `hu-HU` számformátum (8.) | Egységes hang | ~4 óra |
| | Dinamikus import a diagramoknak és a képexportnak (6.4) | Gyorsabb első betöltés | ~2 óra |
| **P3 — validálás** | Használhatósági teszt (lent) és NVDA-próba | A feltevések ellenőrzése | ~1 nap |

**Állapot, november 30. délután:** a P0, a P1 és a P2 minden tétele kész (a részleteket
lásd a Második kör alatt); nyitott a P3, a használhatósági teszt és az NVDA-próba.

**Állapot, november 30. délelőtt:** a P0 minden tétele kész. A P1-ből a pontozótábla-linkek, a
kontraszt, a tengelyek és a dashboard döntés-blokkja; a P2-ből az inaktív gomb indoklása,
a szempontszintű eltérés, a tételelemzés alapszűrője és a mikroszöveg nagy része. Nyitott:
Eredmény fül, oldalsó tartalomjegyzék, „várt és kapott” táblázat, profilválasztó,
egymodelles mód, dinamikus import, használhatósági teszt.

A P0 együtt nagyjából két nap. Ez megszünteti mindazt, ami ma félrevezethet, és
visszahozza a „válasz előbb” elvet — még a nagyobb átrendezés előtt.

### Hogyan mérjük, hogy jobb lett

| Mérőszám | Most | Cél |
| --- | --- | --- |
| Görgetés a verdiktig futás után | ~1900 px | 0 (az első képernyőn) |
| „Melyik modell jó tesztelői munkára?” — idő a válaszig (használhatósági teszt) | — | < 10 mp |
| axe: súlyos és kritikus hibák | 5 szabály, ~485 elem | 0 |
| Riport hossza a döntésig | 3 blokk | 1 képernyő |
| Ellentmondó állítás az oldalon (hero vs kapuk, „szóráson belül” nagy különbségre) | 2 | 0 |

### Javasolt használhatósági teszt

Öt résztvevő: két tesztelő, egy fejlesztő, egy csapatvezető és egy, aki még nem látta az
eszközt. Egyenként 30 perc, gondolkodj-hangosan módszerrel, valódi LM Studióval.

1. „Mérd össze ezt a két modellt az alapbeállításokkal.” — Elakad-e a kapcsolódásnál,
   megtalálja-e az indítást?
2. „Melyik modellt választanád ügyfélszolgálati besorolásra, és miért?” — A döntés
   kiolvasása.
3. „Miben hibázott a vesztes modell az SQL-feladatnál?” — A bizonyíték megtalálása.
4. „Hasonlítsd össze a mai futást a múlt hetivel: mi romlott el?” — Történet és
   összevetés.
5. „Küldd el az eredményt a vezetődnek.” — Megosztás.

Feladatonként: sikeres-e, mennyi idő alatt, hány hibás kattintással, és egy
1–7-es skálán mennyire bízik az eredményben.

---

## 10. Ami jó, és maradjon

- **Az őszinteség-rendszer.** Részleges futás, eltérő paraméterek, determinisztikus
  dekódolás, „a mediánhoz legközelebbi futás látszik”. Ez az eszköz legerősebb
  tulajdonsága, és ritka.
- **A kapuk logikája.** Ha egy kapu tesztje nem futott, az eredmény „nem dönthető”, nem
  „megfelelt”. Ezt a hero-nak is át kell vennie (4.3).
- **A futás közbeni nézet.** Összecsukott konfig, körszámláló, hátralévő idő — az
  augusztusi javaslat jól valósult meg.
- **A magyarázó szövegek** tesztenként és blokkonként, közérthetően és tárgyszerűen.
- **A billentyűzetes fókusz és a csökkentett mozgás** globális, egyszerű megoldása.
- **A VRAM-napló visszaigazolása** („ezt az LM Studio vissza is igazolta”). Kevés
  benchmark mondja meg, hogy a beállítás valóban érvényesült-e.
