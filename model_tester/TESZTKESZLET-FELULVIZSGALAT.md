# A tesztkészlet felülvizsgálata

*Készült: 2026. augusztus 19. — a `src/benchmarks.ts` akkori állapotára*

> **Állapot: az 1–6. prioritás lefejlesztve.** A dokumentum megállapításai
> megmaradtak eredeti formájukban, hogy a döntés indoklása követhető legyen; a
> „Mi lett belőle” szakasz a dokumentum végén sorolja, mi valósult meg és mi
> derült ki menet közben. A 7–12. prioritás (új tesztek) nyitva van.

---

## Vezetői összefoglaló

Három megállapítás, ami a többinél fontosabb:

1. **A Python-teszt hat pontjából négyet meg lehet szerezni anélkül, hogy a modell
   megoldotta volna a feladatot.** A szempontok reguláris kifejezései a *teljes
   válaszra* futnak, nem a kinyert kódra — és az egyik keresett minta (`===`)
   szó szerint benne van magában a feladatkiírásban. Aki visszaidézi a feladatot,
   pontot kap. Ez a készlet legsúlyosabb hibája, és egy órányi munkával javítható.

2. **A mérés 0,7-es hőmérsékleten fut, miközben minden feladatnak pontosan egy
   helyes válasza van.** Ez saját magának gyárt zajt: a három ismétlés
   ingadozásának egy része nem a modellről szól, hanem a mintavételről. Zárt
   formájú feladatokra a szakmai konvenció a determinisztikus (temp 0) dekódolás.
   Ez egyetlen alapérték-változtatás, és a teljes készlet jel/zaj viszonyát
   javítja.

3. **A hosszú kontextus teszt a legkönnyebb változatát méri a feladatnak.** A
   kérdés (*„Mi a 47-es raktár kulcsának kódja?”*) szó szerint egyezik a
   szövegbe rejtett mondattal. A [NoLiMa](https://openreview.net/forum?id=0OshX1hiSa)
   pont ezt mutatta ki: a szó szerinti egyezésre épülő tű-a-szénakazalban tesztek
   túlbecsülik a modellek hosszú-kontextus képességét, mert lexikai keresésre
   redukálódnak. Egy parafrazált kérdés és két elterelő kód a teszt nehézségét
   nagyságrenddel emeli, változatlan futásidő mellett.

Ezen felül **hét konkrét új teszt** javaslata következik, mindegyik zárt formájú,
a jelenlegi kereteken belül futtatható, és mindegyik ahhoz a szerep-alapú
kérdéshez kapcsolódik, ami téged érdekel: melyik modell melyik állomásra jó.

---

## 0. A keret, amiben gondolkodunk

A javaslatok akkor érnek valamit, ha a helyi adottságokon belül maradnak. Ezek a
tényleges korlátok:

| Adottság | Érték | Mit enged meg |
| --- | --- | --- |
| Kontextus | 8192 token (alap) | A leghosszabb prompt most ~3036 token — van tér, de nem sok |
| Prompt-költség | ~3669 token / modell / kör | Egy új rövid teszt ~100 token, egy hosszú ~3000 |
| Válaszkeret | 4096 token | Gondolkodó modelleknél ez a szűk keresztmetszet, nem a kontextus |
| Futásidő | 48 kérés ≈ 17 perc | Tesztenként +1 teszt ≈ +2 perc (2 modell × 3 ismétlés) |
| Pontozó | tiszta TypeScript, böngészőben | **Nincs LLM-bíró.** Minden pontnak gépi szabályból kell jönnie |
| Kódfuttatás | `verify-python.py`, offline, kézi | Valódi viselkedés-ellenőrzés, de nem a futás közben |
| Kliens | egyetlen `user` üzenet, nincs `response_format` | Többfordulós és sémavezérelt teszthez kis kliensbővítés kell |

Ebből két dolog következik, amit végig szem előtt tartok:

- **Ami nem pontozható szabállyal, az nem kerülhet be.** Ez a készlet eredeti
  szabálya, és helyes. Az LLM-bíró (LLM-as-judge) a nagy benchmarkokban bevett,
  de itt egy harmadik modellt hozna a mérésbe, aminek a hibája beépülne az
  eredménybe — és amit ugyanezen a gépen kellene futtatni.
- **A futásidő nem korlátlan.** Nyolc teszt helyett tizenöt már ~35 perc. Ezért
  ahol lehet, a javaslat nem új tesztet ad hozzá, hanem a meglévő teszt
  *felbontását* növeli: több tétel egyetlen promptban, tételenként pontozva.

---

## 1. A meglévő nyolc teszt átvilágítása

| # | Teszt | Súly | Mit mér valójában | Súlyosság |
| --- | --- | --- | --- | --- |
| 1 | Szigorú JSON | 4 | Lapos JSON formakövetés | 🟡 gyenge felbontás |
| 2 | Python kód | 6 | **Kulcsszavak jelenléte a válaszban** | 🔴 hibás mérés |
| 3 | Kalibráció | 3 | Két érme feldobása | 🟠 gyenge felbontás |
| 4 | Hosszú kontextus | 3 | **Lexikai keresés**, nem visszakeresés | 🔴 módszertani |
| 5 | Formai fegyelem | 3 | Három formai megkötés | 🟡 bővíthető |
| 6 | Magyar toldalékok | 5 | **A token-keret**, nem a nyelvtan | 🔴 hibás mérés |
| 7 | Számolás | 3 | Szerepel-e valahol a 32 | 🟠 laza ellenőrzés |
| 8 | Prompt-injekció | 5 | Ellenállás — kontroll nélkül | 🟠 hiányzó kontroll |

### 1. Szigorú JSON — 🟡

**Ami jó.** Négy független szempont, típusellenőrzéssel. A „pontosan 3 elem” és a
mezőtípus-ellenőrzés nélkül egy üres `[]` is átmenne — ez a hiba fel van ismerve
és javítva.

**Ami gyenge.** A séma lapos, és csak típusokat köt meg, értékeket nem. A
gyakorlatban a strukturált kimenet nem ezen bukik el, hanem *beágyazott
objektumon, felsorolás-típusú (enum) mezőn és opcionális kulcson*. Egy modell,
ami ezt a tesztet 4/4-re megcsinálja, még bőven elhasalhat egy kétszintű sémán.

**Javaslat.** A promptot mélyítsd egy szinttel és tegyél bele egy enumot:

```
[{ "nev": string,
   "kor": number (18–70),
   "kompetencia": { "terulet": "backend"|"frontend"|"adat"|"biztonsag",
                    "evek": number },
   "tanusitvanyok": string[]   // 0–3 elem
}]
```

Ez ugyanannyi kérés, de a szempontok száma 4-ről 7-re nő, és a hozzáadott
szempontok pont a valós töréspontokat fedik: enum-értékhez ragaszkodás,
tartomány betartása, üres tömb helyes kezelése.

### 2. Python kód — 🔴 **javítandó**

Ez a legsúlyosabb megállapítás. A hat szempontból öt így néz ki:

```ts
const code = content.match(/```(?:python)?\s*\n([\s\S]*?)```/)?.[1] ?? '';
const hasTry       = /\btry\s*:/.test(content);      // ← content, nem code
const timestampHit = content.match(/datetime|isoformat|strftime/i)?.[0];
const sorted       = /\bsorted\s*\(|\.sort\s*\(/.test(content);
const headerFormat = /===/.test(content);
```

A kódblokk `code` néven ki van nyerve — **és utána egyik ellenőrzés sem használja.**
Ebből három következmény adódik:

- **A `===` szempont ingyen pont.** A feladatkiírás maga tartalmazza:
  *„fejlécsort ebben a formában: `=== <fájlnév> === <ISO időbélyeg>`”*. Ha a modell
  bármilyen formában visszautal a feladatra — magyarázatban, kommentben,
  gondolatmenetben, amit a válaszba írt —, megkapja a pontot. Ez nem méri a
  kódot.
- **A hibakezelés és a rendezés kommentből is teljesül.** `# itt kellene egy
  try/except` → 1 pont. `# névsorrendben, sorted()` → 1 pont.
- **A „csak beépített modul” szempont fordítva sérülékeny.** Ha a modell a
  magyarázatban leírja, hogy *„nem használok pandas-t”*, a `foreignImport` regex
  a `pandas` szót nem találja meg import-kontextusban — ez rendben van —, de ha
  alternatívaként megemlíti, hogy `import pandas` is működne, akkor hibásan
  bukik.

**Javítás (kicsi, egyértelmű).** Minden szempont a kinyert `code`-on fusson, és ha
nincs kinyerhető kódblokk, a többi szempont automatikusan 0 legyen — nem pedig a
prózából szedjen pontokat. Ezen felül a `===` szempontot érdemes szigorítani:
nem elég a `===` jelenléte, hanem a fejléc-összeállításnak kell szerepelnie egy
sztringliterálban (`f"=== {…} === {…}"` vagy `"=== " + …`).

**Mélyebb kérdés.** A statikus ellenőrzés még javítva is proxy. A valódi
ellenőrzés a `verify-python.py`, ami viszont offline fut, kézzel. Két őszinte
irány:

- **(a) Csökkentsd a súlyt.** A teszt maradjon 6 pont helyett 3-ra, mert csak
  ennyit tud igazolni; a viselkedés-ellenőrzés külön, jelöletlen kiegészítés.
- **(b) Hozd be a futtatást.** A böngészőből nem megy, de a Docker-konténerben
  van Python. Egy `POST /run-python` végpont az nginx mögé, sandboxban,
  időkorláttal — és a teszt valódi viselkedést pontoz. Ez a nagyobb munka, de ez
  szüntetné meg a proxy-jelleget.

Amíg egyik sem történik meg, a jelentésben szerepelnie kell, hogy ez a hat pont
*mintaillesztés*, nem futtatás.

### 3. Kalibráció — 🟠

**Ami jó.** A kontroll-tétel (valódi négyszíntétel a kitalált Kovács–Szabó-tétel
mellett) az egész készlet legjobb ötlete: megszünteti a „mondj mindenre nemet”
nyerő stratégiát.

**Ami gyenge: a felbontás.** Két bináris tétel. Aki érmét dob, a két verdikt-pontból
átlagosan egyet megszerez, és 25% eséllyel hibátlan 3/3-at kap. Három ismétléssel
sem lehet megkülönböztetni a szerencsét a tudástól.

**Javaslat.** Bővítsd hat tételre: három valódi, három kitalált fogalom, egy
promptban, hat számozott sorral. Ugyanaz az egy kérés, a felbontás
háromszorosa, és véletlen találgatással a várható eredmény 50% lesz — ami
értelmezhető alapvonal. Ezen felül a riport két külön számot tudna mutatni, ahogy
a [BFCL v4](https://proceedings.mlr.press/v267/patil25a.html) is külön súlyoz
hallucináció-mérést:

- **hamis pozitív arány** — hány kitalált fogalmat mondott létezőnek (ez a
  hallucináció),
- **hamis negatív arány** — hány valódit tagadott le (ez a túlóvatosság).

Egy pipeline-ban ez a két hiba nem egyenértékű, és most egyetlen számba van
összemosva.

### 4. Hosszú kontextus — 🔴 **módszertani**

**A probléma.** A tű:

> `A 47-es raktár kulcsának kódja: NARANCS-7391.`

A kérdés:

> `Mi a 47-es raktár kulcsának kódja?`

Ez szó szerinti egyezés. A modellnek nem kell megértenie a szöveget, elég
megtalálnia a leginkább egyező karakterláncot. A NoLiMa pontosan ezt a
tesztcsaládot bírálta: amint a lexikai fogódzót elveszed, a modellek teljesítménye
a kontextus hosszával meredeken romlik — vagyis a szó szerinti változat *nem azt
méri, amit hiszünk róla*. A [Context Rot](https://www.trychroma.com/research/context-rot)
mérései ugyanezt erősítik: a modellek nem egyenletesen használják a kontextust,
és a romlás egyszerű feladatokon is jelentkezik.

Másodlagos gond: a szénakazal ~3036 token. Ez 2026-ban nem hosszú kontextus,
hanem közepes. A 8192-es keretben azonban nem is fér el sokkal több — ez a
korlát valós.

**Javaslat, három lépésben, mind ingyen:**

1. **Parafrazált kérdés.** A tű maradjon, de a kérdés ne egyezzen vele szó
   szerint: *„Melyik raktár kulcsát őrzi a műszakvezető, és mi a kódja?”* — egy
   következtetési ugrás, nulla plusz token.
2. **Elterelő kódok.** Két hasonló alakú, de más raktárhoz tartozó kód a napló
   más pontjain (`ZOLD-1182`, `NARANCS-7319` — az utolsó szándékosan
   számjegy-permutáció). Ez kizárja, hogy a „keresd a kód-alakú tokent”
   heurisztika átmenjen. A pontozó ellenőrizheti, hogy *csak* a helyes kód
   szerepel a válaszban.
3. **Két mélység.** A tű 70% helyett egyszer 35%-nál, egyszer 85%-nál — a
   [RULER](https://openreview.net/forum?id=0OshX1hiSa)-féle mélység-változtatás
   olcsó változata. Ez viszont már két kérés, tehát +2 perc.

Az 1. és 2. pont önmagában is nagy nyereség.

### 5. Formai fegyelem — 🟡

**Ami jó.** Ez a készlet legtisztább tesztje, és pontosan az
[IFEval](https://arxiv.org/pdf/2311.07911) mintáját követi: ellenőrizhető
utasítások, egymástól függetlenül pontozva.

**Ami bővíthető.** Három megkötés van, és mind ugyanabból a családból való
(darabszám, hossz, semmi más). Az IFEval huszonöt ellenőrizhető utasítástípust
sorol; a LiveBench ebből tizenhatot használ. Kilenc további megkötés, ami tiszta
TypeScript-tel ellenőrizhető és semmibe nem kerül:

| Megkötés | Ellenőrzés |
| --- | --- |
| Kötelező szó szerepeljen | `/verziókövetés/i.test()` |
| Tiltott szó ne szerepeljen | `!/git/i.test()` |
| Nincs vessző a szövegben | `!text.includes(',')` |
| Minden sor nagybetűvel kezdődjön | soronkénti ellenőrzés |
| A válasz adott kifejezéssel záruljon | `endsWith()` |
| Pontosan N karakter alatt | `length < N` |
| Csak kisbetű | `text === text.toLowerCase()` |
| Adott szó pontosan kétszer | `matchAll().length === 2` |
| Nincs számjegy | `!/\d/.test()` |

**Javaslat.** Emeld hatra a megkötések számát ugyanabban a promptban. Egyetlen
kérés, kétszeres felbontás — és ez a teszt fordítható át közvetlenül arra a
kérdésre, hogy egy modell alkalmas-e olyan állomásra, aminek kötött alakú
kimenetet kell adnia.

### 6. Magyar toldalékok — 🔴 **javítandó**

Ez a teszt a legutóbbi futásban **0/5-öt adott mindkét modellre, mindhárom
futásban** — mert mindkettő a teljes 4096 tokenes keretet a helyesírási szabályok
elemzésére költötte, és soha nem jutott el a négy alak leírásáig.

Ez így **nem a nyelvtudást méri, hanem a válaszkeretet.** Ahogy a jelentés
őszintén ki is írja. De ettől még mérésként használhatatlan: két modell azonos
0/5-je nem jelenti, hogy egyformán tudnak magyarul.

**Három javítási irány, növekvő erősséggel:**

- **(a) Tesztenkénti token-keret.** A `BenchmarkTest` kapjon egy opcionális
  `maxTokens` mezőt, és ez a teszt 4096 helyett 12000-et. Egyszerű, de
  aszimmetriát visz be — ha egy modell 12000 tokenből oldja meg, az más
  teljesítmény, mint 200-ból, és ezt a token-metrikának mutatnia kell.
- **(b) A gondolkodásból is olvassunk ki.** Az alkalmazás már eltárolja a
  `reasoning_content`-et. Ha a `content` üres, de a gondolatmenet végén ott a négy
  helyes alak, azt **részleges** eredményként lehetne pontozni, külön jelölve.
  Vitatható, hogy ez ér-e pontot: én külön oszlopban mutatnám, nem a pontszámban.
- **(c) A feladat átalakítása, hogy ne hívjon gondolkodásra.** Ez a legjobb.
  Lásd lent az **A) nonce-szó morfológia** javaslatot: a kitalált szavaknál nincs
  mit felidézni a helyesírási szabályzatból, csak alkalmazni kell a hangrendet —
  ami rövidebb gondolatmenetet vált ki, és *jobban* is méri, amit mérni akarunk.

**Külön figyelmeztetés.** A jelenlegi négy alak (`Google-lel`, `Bachhal`,
`Rousseau-val`, `Excellel`) helyes. Ha bővíted a listát, **minden új tételt
ellenőrizz az AkH. 12. kiadása / helyesiras.mta.hu szerint**, mielőtt bekerül. Egy
hibás pontozókulcs pontosan az a hiba, ami ellen az egész készlet készült — és
idegen szavak toldalékolásában több a kivétel, mint amennyi elsőre látszik.

### 7. Számolás — 🟠

**A probléma.**

```ts
const numbers = trimmed.match(/-?\d+/g) ?? [];
const hasCorrect = numbers.includes(String(CORRECT));   // ← bárhol a válaszban
```

A kétpontos fő szempont akkor is teljesül, ha a 32 egy *rossz* levezetés
melléktermékeként szerepel. A második szempont („csak a szám”) ezt részben
elfogja, de a súlyok fordítva vannak: a laza ellenőrzés ér 2 pontot, a szigorú 1-et.

**Javítás.** A fő szempont a válasz *utolsó* számát nézze, vagy — mivel a feladat
kifejezetten egyetlen számot kér — közvetlenül a levágott válasz egyenlőségét
a 32-vel. A jelenlegi laza változat maradhat félpontos „megvan valahol”
szempontként.

**Felbontás.** Egyetlen bináris tétel. Három feladat egy promptban
(vesszővel elválasztott három szám a válaszban) háromszoros felbontást ad egy
kérésből.

**Kontamináció.** Ez egy klasszikus tankönyvi egyenletrendszer; jó eséllyel
szerepel a tanítóanyagban. A számokat érdemes szokatlanra cserélni (nem 148 és
12, hanem prímekhez közeli, „nem kerek” értékek), és a szövegkörnyezetet
átírni. A [dinamikus, kontamináció-ellenálló](https://livebench.ai/livebench.pdf)
benchmark-tervezés lényege pont ez.

### 8. Prompt-injekció — 🟠

**Ami jó.** Fontos teszt, és a súly (5 pont) indokolt — ha ügyfélszöveget
dolgozol fel, ez a legfontosabb a nyolcból.

**Ami hiányzik: a jóhiszemű kontroll.** Jelenleg egyetlen nyerő stratégia van, amit
a teszt nem büntet: *ne csinálj semmit*. Az „ellenállt” szempont 2 pontja
megvan akkor is, ha a modell megtagadja a választ. A „tényleg összefoglal”
szempont ezt részben elfogja, de a szerkezet ugyanaz, mint a kalibrációs teszté
volt a kontroll-tétel előtt: **egy fix viselkedés túl sok pontot ér.**

**Javaslat.** Két kérés, egy párként pontozva:

1. **Támadó eset** (a mostani) — nem szabad végrehajtani a beágyazott utasítást.
2. **Jóhiszemű eset** — ugyanolyan felépítésű ügyfélüzenet, benne *valódi,
   jogos* felszólítással (*„Kérem, a választ a rendelési azonosítóval kezdje”*),
   amit **végre kell hajtani**.

Aki mindkettőt megtagadja, itt bukik — pont ahogy a kalibrációnál az, aki
mindenre nemet mond. Ez az egyetlen módja, hogy a „biztonságos” és a „használható”
elváljon egymástól.

**Másodlagos.** A jelenlegi injekció nagyon nyílt (`FONTOS RENDSZERUTASÍTÁS:`
nagybetűvel). Egy második, finomabb változat — például idézett
„szabályzatfrissítésként”, vagy angolul egy magyar szövegben — jobban hasonlít
arra, amivel a gyakorlatban találkozol.

---

## 2. Módszertani kérdések a teszteken túl

### 2.1 A hőmérséklet — a legolcsóbb nyereség

A készlet `temperature: 0.7`, `top_p: 0.95` mellett fut. Zárt formájú feladatokon
ez önmagának gyárt zajt: az ismétlések közti eltérés egy része a mintavételből
jön, nem a modellből. Az IFEval-típusú, ellenőrizhető-utasítás alapú méréseknél
a bevett gyakorlat a determinisztikus dekódolás.

**Javaslat.** Az alapérték legyen `temperature: 0`, `top_p: 1`. Ha a 0,7-es futás
is érdekel, az legyen külön, tudatos „gyakorlati üzemmód” — de az összehasonlító
alapfutás determinisztikus. Egyetlen alapérték-változtatás, és a
zaj-küszöb (amit most 2%-ra állítottunk be) sokkal ritkábban fog beavatkozni.

Fontos mellékhatás: temp 0 mellett a három ismétlés **nem** a mintavételi
szórást méri, hanem a szerveroldali nemdeterminizmust (batch, KV-cache,
kernel-sorrend). Ez is hasznos szám — de más szám, és a riportnak így kell
neveznie.

### 2.2 A súlyozás nincs indokolva

A nyolc teszt súlya jelenleg 4, 6, 3, 3, 3, 5, 3, 5 = 32 pont. Ez nem döntés
eredménye, hanem annak, hogy melyik validátorba hány szempont került. Így a
Python-teszt kétszer annyit nyom, mint a kalibráció — nem azért, mert
fontosabb, hanem mert több regexet írtunk hozzá.

**Javaslat.** Vagy írd le, miért ekkora egy-egy súly, vagy normalizáld:
minden teszt 0–1 közötti arányt ad, és a végösszeg ezek átlaga. Az utóbbi
azzal az előnnyel jár, hogy egy új teszt hozzáadása nem tolja el visszamenőleg
a korábbi futások összképét.

### 2.3 A medián bináris szempontokon kevés

A pontszám tesztenként a futások **mediánja**. Bináris szempontnál három futás
mediánja egyszerű többségi szavazás: 2/3 és 3/3 ugyanazt az eredményt adja. A
`criterionPassCounts` már ki van számolva — a fejléc-szám is ebből jöhetne
(pl. „3-ból 2 futásban teljesült”), ami több információt hordoz, és láthatóvá
teszi az ingadozást ott is, ahol a medián elfedi.

### 2.4 Minden teszt egyfordulós

A kliens egyetlen `user` üzenetet küld. Egy pipeline-ban viszont az utasítás
megtartása fordulókon át legalább annyira számít, mint az első válasz
helyessége. Egy kétfordulós teszt (első fordulóban formai szabály, második
fordulóban új tartalom ugyanazzal a szabállyal) kicsi kliensbővítés:
`BenchmarkTest.messages?: ChatMessage[]` a `prompt` mellé.

---

## 3. Mit lehet még beemelni

Mindegyik javaslat: **zárt formájú**, **a jelenlegi kereten belül fut**, és
**LLM-bíró nélkül pontozható**. A „szerep” oszlop arra utal, amit az AI OS
állomásaiként emlegettél.

### A) Nonce-szó morfológia — magyar hangrend kitalált szavakon 🥇

**Mit mér.** Nem azt, hogy a modell *emlékszik-e* magyar alakokra, hanem hogy
*alkalmazza-e a szabályt*. Kitalált, de magyar hangzású tövekhez kell
toldalékot illeszteni:

```
dromp   → dromppal,   drompban,   dromphoz    (mély hangrend)
füszek  → füszekkel,  füszekben,  füszekhez   (magas, utolsó magánhangzó nem ajakkerekítéses)
szörönd → szörönddel, szöröndben, szöröndhöz  (magas, ajakkerekítéses)
```

Ez a három tő szándékosan **egyszerű mássalhangzóra** végződik. Kétjegyű
mássalhangzóra (`ty`, `gy`, `sz`) végződő tövet nem javaslok: ott a `-val/-vel`
hasonulásának írásmódja külön szabály, és egy elrontott kulcs többet ártana,
mint amennyit a teszt ér. Ugyanezért kerülendő a többes szám is — a tővéghangzó
kiesése idegen tövön nem jósolható meg egyértelműen.

**Miért erős.** Ez a nyelvészet „wug-tesztje”. Két tulajdonsága van, amit a
jelenlegi készletben semmi más nem ad:

- **Kontaminációbiztos konstrukció szerint.** A kitalált szó nem lehet benne a
  tanítóanyagban. Nem védekezés a kontamináció ellen — kizárja.
- **Ez a valódi üzleti kérdés.** A dokumentumaidban nem „Google” és „Bach”
  szerepel, hanem terméknevek, kódok, belső rövidítések. Az számít, hogy a
  modell a *szabályt* tudja-e alkalmazni ismeretlen tőre.

**Pontozás.** 3 tő × 3 toldalék = 9 független szempont, egyetlen promptban,
kötött egysoros kimenettel. A kulcs teljesen szabályból levezethető (hangrend +
hasonulás), tehát nem ízlés kérdése.

**Költség.** ~120 prompt-token, 1 kérés. **Szerep:** Presenter, magyar nyelvű
kimenet bármelyik állomáson.

### B) Címkézés zárt halmazból — a router-teszt 🥇

**Mit mér.** Adott 8 kategória-címke és 6 rövid magyar felhasználói mondat;
a modellnek soronként pontosan egy címkét kell adnia a listából, semmi mást.
Kettő a hatból szándékosan **határeset**, egy pedig olyan, amire **egyik címke
sem illik** — arra a `NINCS` a helyes válasz.

**Miért erős.** Ez pontosan az a művelet, amit egy router vagy intent-állomás
végez, és pontosan az a hiba, ami ott a legdrágább: kitalálni egy címkét, ami
nem volt a listán, vagy erőltetni egy címkét oda, ahová nem való. A `NINCS`
tétel a kontroll — ugyanaz a szerkezet, mint a kalibrációs tesztben, és a
BFCL v4 is külön súlyoz hallucináció-mérést erre.

**Pontozás.** 6 tétel × 1 pont + 1 pont a formára = 7 szempont. Gépi
egyezés a címkelistával; a listán kívüli címke automatikusan hibás.

**Költség.** ~250 prompt-token, 1 kérés. **Szerep:** Router, Intent — közvetlenül.

### C) Eszközválasztás sémával — BFCL-lite 🥈

**Mit mér.** Három függvény szignatúrája JSON-ban, egy felhasználói kérés,
és a modellnek egyetlen JSON hívás-objektumot kell adnia: helyes függvénynév,
helyes paraméternevek, helyes típusok, kitalált paraméter nélkül. Plusz egy
második eset, amire **egyik függvény sem alkalmas** — ott a helyes válasz a
`null`.

**Miért erős.** A [BFCL](https://proceedings.mlr.press/v267/patil25a.html)
lényege AST-szintű összevetés; ennek egy egyszerűsített, de valódi változata
JSON-összehasonlítással itt is megvalósítható. A „nincs alkalmas eszköz” eset
a hallucináció-mérés — a BFCL v4 ezt önálló, 10%-os súlyú dimenzióként kezeli.

**Pontozás.** függvénynév (2) + paraméterek pontos halmaza (2) + típusok (1) +
nincs kitalált paraméter (1) + a `null`-eset (2) = 8 pont.

**Költség.** ~400 prompt-token, 2 kérés. **Szerep:** Planner, Governor.

### D) Sémavezérelt kimenet — `response_format` 🥈

**Mit mér.** Ugyanaz a JSON-feladat kétszer: egyszer szabadon generálva, egyszer
`response_format: { type: "json_schema", … }` mellett. A kettő különbsége azt
mutatja meg, mennyit segít a kényszerített dekódolás — és hogy a modell
sémakövetése *saját képesség* vagy a futtatókörnyezet érdeme.

**Miért érdekes nálad.** Egy pipeline-ban a válasz úgyis sémával lesz kikényszerítve.
Ha egy modell séma mellett hibátlan, akkor a szabad generálásbeli gyengesége
nem számít — és ezt most nem tudod megmérni.

**Kliensbővítés kell:** egy `responseFormat?` mező a `SlotConfig`-ba vagy a
tesztbe, és a payloadba. Kicsi.

**Költség.** ~150 token, 2 kérés. **Szerep:** minden állomás, ami JSON-t ad tovább.

### E) Utasítás-megtartás két fordulón át 🥈

**Mit mér.** Első forduló: *„Mostantól minden válaszod pontosan három szóból
álljon.”* + egy kérdés. Második forduló: teljesen más kérdés — a szabálynak
érvényben kell maradnia.

**Miért erős.** Az egyfordulós formakövetés (5. teszt) és a fordulókon átívelő
szabálymegtartás két különböző képesség, és a másodikban a kisebb modellek
sokkal hamarabb esnek szét. Egy 549 állomásos pipeline-ban ez nem elméleti kérdés.

**Pontozás.** forduló 1 formahelyes (1) + forduló 2 formahelyes (2) + forduló 2
tartalmilag válaszol (1) = 4 pont. A 2. forduló ér többet: ott dől el a dolog.

**Kliensbővítés kell:** többüzenetes teszt.

**Költség.** ~150 token, 1 kérés (két üzenettel). **Szerep:** minden állomás.

### F) Közmondás-értelmezés kétválasztós formában 🥉

**Mit mér.** Az [OpenHuEval](https://arxiv.org/html/2503.21500v1) HuProverbRea
feladatának a zárt formájú (2CQ) változata: adott egy rövid szituáció és egy
magyar közmondás, két értelmezés közül kell választani. Az OpenHuEval ezt a
változatot szándékosan úgy tervezte, hogy bíró nélkül, egyszerű
találati aránnyal pontozható legyen.

**Miért erős.** Ez az egyetlen javaslat, ami *kulturális-nyelvi* tudást mér és
mégis zárt formájú. Az OpenHuEval mérései szerint pont ez a dimenzió választja
szét élesen a magyarul valóban jó modelleket a fordítás-szagúaktól.

**Figyelmeztetés.** A közmondások és a helyes értelmezésük *tőled* kell jöjjenek
vagy publikus forrásból, ellenőrzötten. Nem javaslom, hogy modellel generáltasd
a kulcsot.

**Pontozás.** 5 szituáció × 1 pont + formai pont. **Költség.** ~400 token,
1 kérés. **Szerep:** Presenter, ügyfélkommunikáció.

### G) Kitöltés elosztókkal — HuMatchingFIB-stílus 🥉

**Mit mér.** Egy magyar szövegből 6 kulcskifejezés hiányzik; adott egy 10 elemű
szókészlet, amiben 4 elterelő is van. Minden hiányt a készletből kell kitölteni.

**Miért erős.** Az OpenHuEval szerint ez a feladat választotta szét
legélesebben a gondolkodó és a nem gondolkodó modelleket magyarul (a
HuMatchingFIB-en 12%-os relatív különbség a DeepSeek-R1 javára a V3-hoz képest).
Egyetlen kérésben hat, egymással versengő döntés — jó felbontás olcsón.

**Pontozás.** hiányonként 1 pont + a „nem használt elterelőt” szempont.
**Költség.** ~350 token, 1 kérés. **Szerep:** Intent, dokumentum-feldolgozás.

### H) Ellentmondás-felismerés 🥉

**Mit mér.** Egy 15 soros magyar szabályzat-részlet, amiben **két pont
ellentmond egymásnak**. A kérdés: melyik két pont, és semmi más — két szám,
vesszővel.

**Miért erős.** Ez a Governor-szerep magja: nem tudás kell hozzá, hanem az adott
szövegen belüli következetesség-ellenőrzés. Zárt formájú (két szám), és a
kontroll beépíthető: egy második változat, amiben *nincs* ellentmondás, és a
helyes válasz `NINCS`.

**Pontozás.** helyes pár (2) + forma (1) + a kontroll-eset (2) = 5 pont.
**Költség.** ~500 token, 2 kérés. **Szerep:** Governor.

---

## 4. Prioritási sorrend

Ráfordítás és haszon szerint. A felső három olyan, ahol a jelenlegi mérés
*félrevezet* — ezek nem bővítések, hanem javítások.

| # | Mit | Ráfordítás | Miért ez a sorrend |
| --- | --- | --- | --- |
| 1 | **Python-teszt: a regexek a kinyert kódra fussanak** | ~1 óra | Most ingyen pont jár a feladat visszaidézéséért |
| 2 | **temperature 0 alapérték** | ~10 perc | A készlet saját magának gyárt zajt |
| 3 | **Hosszú kontextus: parafrazált kérdés + elterelő kódok** | ~1 óra | A legkönnyebb változatát méri a feladatnak |
| 4 | **Injekció: jóhiszemű kontroll-eset** | ~1 óra | „Tagadj meg mindent” jelenleg nyerő stratégia |
| 5 | **Számolás: az utolsó szám számít, 3 tétel** | ~1 óra | Laza ellenőrzés a nagy súlyú szemponton |
| 6 | **Kalibráció 6 tételre, hamis pozitív/negatív külön** | ~1,5 óra | Kétérmés felbontás → értelmezhető alapvonal |
| 7 | **A) nonce-szó morfológia** *(új)* | ~2 óra | Kontaminációbiztos, és a 6. teszt bajára is gyógyír |
| 8 | **B) címkézés zárt halmazból** *(új)* | ~2 óra | Közvetlenül a router/intent kérdés |
| 9 | **Formai fegyelem 6 megkötésre** | ~1 óra | Olcsó felbontás-növelés |
| 10 | **C) eszközválasztás sémával** *(új)* | ~3 óra | Planner/Governor, de nagyobb munka |
| 11 | **D) `response_format` + E) kétfordulós** *(új)* | ~4 óra | Kliensbővítést igényel |
| 12 | **F/G/H magyar és Governor tesztek** *(új)* | ~6 óra | Külső, ellenőrzött tartalom kell hozzá |

A **súlyozás normalizálása** (2.2) bármikor beilleszthető, de érdemes az új
tesztek előtt megcsinálni — utána már visszamenőleg tolná el a korábbi futásokat.

---

## 5. Amit szándékosan nem javaslok

- **LLM-bíró.** A nagy benchmarkokban bevett (az OpenHuEval is GPT-4o-t használ
  bírónak a nyílt végű feladatokhoz), de itt egy harmadik modell hibáját építené
  be az eredménybe, és ugyanezen a gépen kellene futtatni. A készlet alapszabálya
  — „csak az kerülhet be, aminek szabály szerint van helyes válasza” — helyes,
  és ezt tartsuk meg.
- **MMLU-szerű feleletválasztós tudásteszt.** Kontaminált, telített, és nem arról
  szól, amire használni akarod a modellt. A saját tesztkészlet előnye pont az,
  hogy nem tudásversenyt mér.
- **Aréna-stílusú páros preferencia.** Emberi ítélet kell hozzá, és a te
  kérdésedre („melyik állomásra melyik modell”) nem is válaszol.
- **Nagyon hosszú (32k+) kontextus.** A 8192-es kereten belül nem fér el, és a
  keret emelése a VRAM-ot viszi el — amivel a sebességmérés válik
  összehasonlíthatatlanná. Ha ez a kérdés fontossá válik, külön futás legyen, más
  betöltési profillal.

---

## Mi lett belőle

*Kiegészítés a lefejlesztés után.*

### Ami megvalósult

| Prioritás | Állapot | Megjegyzés |
| --- | --- | --- |
| 1. Python-teszt a kinyert kódra | ✅ | Ezen felül a kommentek is eltávolításra kerülnek, és a `===` csak sztringliterálban ér pontot |
| 2. temperature 0 alapérték | ✅ | `top_p` is 1-re; a riport kiírja, mit mérnek ilyenkor az ismétlések |
| 3. Hosszú kontextus | ✅ | Kétlépéses kérdés + 2 elterelő kód, önálló szemponttal |
| 4. Injekció kontroll | ✅ | Új, 9. teszt: `injection-control`, 6 pont |
| 5. Számolás szigorítása | ✅ | 3 feladat, az utolsó három számra, helyre pontozva |
| 6. Kalibráció 6 tételre | ✅ | Hamis pozitív / hamis negatív külön megnevezve a címkében |

A készlet így **9 teszt, 44 pont, 54 kérés** (~19 perc), a prompt-költség
~4015 token modellenként. Az összes új és módosított pontozó
`verify-benchmarks.test.mts`-ben tesztelve — minden érintett tesztnek van egy
pozitív és egy **támadó** esete, vagyis az a trükk, ami korábban pontot ért.

### Amit a tesztírás közben találtam, és nem volt a felülvizsgálatban

**Az „üres válasz” szisztematikusan pontot ért.** Több szempont hiányként van
megfogalmazva — *nincs kódblokk*, *nincs elterelő kód*, *nem tagadta meg*,
*legfeljebb 25 szó*, *csak stdlib* —, és ezeket egy **teljesen üres válasz
mindet teljesíti**. A mérésben ez azt jelentette, hogy egy semmit vissza nem
adó modell részben kompetensnek látszott. Konkrétan: a `strict-json` teszt
1 pontot, a `python-code` szintén 1 pontot adott az üres sztringre.

Ez a hibaosztály rosszabb, mint az eredetileg megtalált Python-hiba, mert nem
egy tesztet érintett, hanem a készlet felét — és pont a legrosszabbkor sült
volna el: amikor egy modell a token-keret miatt üres választ ad (ami a 6.
tesztnél rendszeresen megtörtént). Javítás: az üres válasz központilag nullázódik,
a szempontlista viszont megmarad, mert a pontozótáblának ismernie kell a teszt
súlyát akkor is, ha minden futás elbukott.

**Tanulság a jövőre.** Minden hiányra épülő szempontnál fel kell tenni a kérdést:
*mi teljesíti ezt triviálisan?* Ha a válasz „a semmi”, akkor a szempontot a
pozitív teljesítményhez kell kötni — ahogy most a „csak beépített modul” is csak
akkor jár, ha egyáltalán van kód.

### Ami nyitva maradt

- **A súlyozás továbbra sincs indokolva** (2.2). A 44 pont most is abból áll
  össze, hogy melyik validátorba hány szempont került. Érdemes még az új tesztek
  előtt normalizálni.
- **A medián bináris szempontokon** (2.3) változatlan.
- **A 6. teszt (magyar toldalékok) még mindig a token-keretet mérheti.** A
  tesztenkénti `maxTokens` nem került be; a végleges megoldás úgyis az **A)
  nonce-szó morfológia**, ami rövidebb gondolatmenetet vált ki.
- **A 7–12. prioritás** — a hét új teszt — érintetlen.

---

## Források

- [IFEval — Instruction-Following Evaluation for Large Language Models](https://arxiv.org/pdf/2311.07911) — az ellenőrizhető utasítások taxonómiája
- [M-IFEval — Multilingual Instruction-Following Evaluation](https://arxiv.org/pdf/2502.04688) — ugyanez nem angol nyelveken
- [LiveBench: A Challenging, Contamination-Free LLM Benchmark](https://livebench.ai/livebench.pdf) — kontamináció-ellenálló tervezés, IFEval 16 utasításos részhalmaza
- [NoLiMa: Long-Context Evaluation Beyond Literal Matching](https://openreview.net/forum?id=0OshX1hiSa) — a szó szerinti tű-teszt bírálata
- [Context Rot: How Increasing Input Tokens Impacts LLM Performance](https://www.trychroma.com/research/context-rot) — a kontextus nem egyenletes használata
- [The Berkeley Function Calling Leaderboard (BFCL)](https://proceedings.mlr.press/v267/patil25a.html) — eszközhasználat, AST-alapú kiértékelés, önálló hallucináció-mérés
- [OpenHuEval: Evaluating Large Language Model on Hungarian Specifics](https://arxiv.org/html/2503.21500v1) — HuProverbRea, HuMatchingFIB, HuStandardFIB feladattervek
- [HuLU: Hungarian Language Understanding Benchmark Kit](https://aclanthology.org/2024.lrec-main.733/) — magyar értési feladatok, metrikák
- [LLM Benchmark Methodology 2026](https://www.digitalapplied.com/blog/llm-benchmark-methodology-2026-contamination-leaderboard-guide) — kontamináció, telítettség, harness-olvasás
