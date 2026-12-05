# UX/UI felülvizsgálat

> **Folytatás:** a második kör (2026. november 30.) és ennek a dokumentumnak a megvalósulási
> állapota: [UX-FELULVIZSGALAT-2026-11.md](UX-FELULVIZSGALAT-2026-11.md).

*Készült: 2026. augusztus 21. — a teljes felület átnézése a hideg indítástól az
eredményekig, komponensenként.*

A vezérfonal: ez az alkalmazás egy **döntéstámogató mérőműszer**. A felület
akkor jó, ha (1) az első futásig vezető út rövid, (2) futás után a *válasz* jön
szembe először, nem az adat, és (3) a hosszú riport navigálható. A jelenlegi
felület erős az őszinteségben (jelvények, figyelmeztetések, magyarázatok), de
mindhárom fenti ponton van strukturális adóssága.

---

## 1. Az első élmény — a hideg indítás 🔴

**Megállapítás.** Új felhasználóként az első képernyő egy ~20 vezérlős
konfigurációs panel: URL, ismétlés, statisztika-kapcsoló, paraméter-összekötés,
két slot-kártya mintavételi és betöltési mezőkkel, 12 jelölőnégyzet, VRAM-panel.
A „mit kell tennem?" válasza a lap *alján* van, az üres-állapot szövegben. A
kognitív terhelés pont ott a legnagyobb, ahol a felhasználó még semmit sem tud.

**Javaslat — vezetett út, nem varázsló.** Nem kell külön wizard; elég a meglévő
panelt vizuális lépcsőbe rendezni:

- számozott lépésfejlécek a meglévő blokkok fölé: **1. Kapcsolat** (URL + gomb),
  **2. Modellek** (a két slot), **3. Futtatás** (feladatok + gomb);
- automatikus kapcsolódás-próba betöltéskor — ha az LM Studio fut, a
  modell-lista magától feltöltődik, és az 1. lépés zölden kipipálódik;
- a futtatás gomb *mondja meg, miért* inaktív: „Válassz B modellt” — most csak
  szürke.

**A „Teszt" gomb átnevezése.** A gomb a kapcsolatot próbálja, de a „teszt" szó
ebben az alkalmazásban mást jelent — 12 másik dolgot. Legyen **„Kapcsolódás"**.

## 2. Az eredmény-nézet sorrendje — a válasz előzze meg az adatot 🔴

**Megállapítás.** Futás után a sorrend: összegző kártya (fix 1200px, laptopon
vízszintesen görgethető!), futási jelentés, gépadat, diagramok, pontozótábla,
VRAM-napló, majd a 12 részletes teszt. Két gond:

- **A verdikt — az egyetlen mondat, amiért az egész fut — csak a kártyán
  létezik**, ami elsősorban export-műtárgy. A képernyőn olvasó felhasználónak
  nincs „tehát?" pillanata.
- A kártya fix szélessége miatt az *első* dolog, amit egy laptopos felhasználó
  lát, egy vízszintes görgetősáv. Rossz első benyomás egy amúgy gondos oldalon.

**Javaslat.**

- **Verdikt-hero a riport tetejére:** a `buildVerdict` már kiszámolja a
  mondatot — jelenjen meg nagyban, natív (nem fix szélességű) elemként, alatta
  a 4 vezérszám csempesorban. Ez ugyanaz a tartalom, mint a kártyán, de a
  képernyő szélességéhez igazodva.
- **A kártya költözzön lenyitható „Megosztható kártya (előnézet)" szekcióba**
  a riport aljára, egy közvetlen „PNG mentése" gombbal. Aki exportálni akar,
  megtalálja; aki dönteni, azt nem egy görgetősáv fogadja.

## 3. A hosszú riport navigálhatatlan 🟠

**Megállapítás.** 12 tesztszekció + 5 összesítő blokk egyetlen görgetésben,
tartalomjegyzék nélkül. A „hogy szerepelt a Kalibráción?" kérdéshez görgetni és
szkennelni kell.

**Javaslat — ragadós tesztnavigáció.** Egy vékony, felül ragadó chip-sor a
riport fölött: tesztenként egy chip (sorszám + pont/maxpont, zöld/borostyán/
piros státusszal), kattintásra odagörget. A pontozótábla sorai is legyenek
kattintva-ugró linkek ugyanoda. ~60 sor kód, a leggyakoribb olvasási feladatot
gyorsítja.

## 4. Futás közben a képernyő nagy része holt 🟠

**Megállapítás.** Futáskor a teljes konfigpanel nyitva marad (de minden mezője
tiltva), alatta jelenik meg a haladás — a hasznos tartalom a hajtás alá szorul.
A haladás-csempék ráadásul az első kör után „késznek" mutatnak egy tesztet,
pedig még két kör hátravan (a körökre bontás óta a csempe-logika elavult).

**Javaslat.**

- Futás alatt a konfigpanel **csukódjon össze egy összefoglaló sorrá**
  (modellek, ismétlés, feladatszám + „Beállítások" gomb) — a haladás kerüljön
  felülre.
- A csempék mutassák a **kör-számlálót**: `2/3 kör` a pipa helyett, amíg nem
  teljes.
- **Becsült hátralévő idő:** az eddigi kérések átlagidejéből triviálisan
  számolható; egy 25 perces folyamatnál ez az egyetlen szám, amit a felhasználó
  tényleg tudni akar.

## 5. Apróbb, de valós súrlódások 🟡

| Hely | Megállapítás | Javaslat |
| --- | --- | --- |
| Futás vége | Nincs „újrafuttatás ugyanígy” gomb — a gyors ismételt méréshez le kell görgetni a konfighoz | „Újrafuttatás” gomb a riport fejlécébe |
| Történet-fül | A fül fut közben is elérhető, és átváltva elveszik a haladás vizuális kontextusa | fut közben a fül tiltása vagy „futás folyamatban” jelvény |
| Hibaüzenetek | A `connectionError` egyetlen sávba megy, a történet-hibák (`historyError`) sikeres importnál is borostyán „hibaként” jelennek meg | siker-üzenetnek zöld tónus; a kettő szétválasztása |
| Export menü | A menü ikonja letöltést sugall, de a „Publikus dashboard” a Történet-fülön van — a két exportfelület szét van szakadva | egy közös „Megosztás” menü, ami mindkét helyről elérhető |
| VRAM-napló | Fontos, de a riportban a pontozótábla *fölött* áll — az olvasási sorrendben előrébb, mint a lényeg | a riport aljára, lenyithatóként |

## 6. Akadálymentesség 🟠

- **Kontraszt:** a `text-slate-600` (#475569) a `slate-950` (#020617) háttéren
  ~4,0:1 — apró betűn a WCAG AA (4,5:1) alatt. Minden folyószöveg-szerepű
  `slate-600` menjen `slate-500`-ra (~5,9:1); a `slate-600` maradhat dísz-
  szerepben (elválasztók, ikonok).
- **Fókusz:** az űrlapmezőknek van fókuszgyűrűje, a gomboknak és a
  jelölőnégyzet-kártyáknak nincs `focus-visible` állapota — billentyűzettel a
  felület gyakorlatilag vakon navigálható. Egy globális
  `focus-visible:ring-2 ring-indigo-500` szabály rendezi.
- **Ikon-gombok:** a történet-tábla szem/kuka gombjain `title` van, de
  `aria-label` nincs — felolvasónak némák.
- **Mozgás:** az `animate-fade-in` és a pörgettyűk mellé `motion-reduce`
  variánsok.

## 7. Ami kifejezetten jó, és maradjon 🟢

A figyelmeztetés-rendszer (részleges futás, eltérő paraméterek, zajon belüli
különbség) következetes és mindenhová elér; a magyarázó bekezdések a megfelelő
helyen vannak; a kategória-színek a választótól a publikus oldalig azonosak; a
számok mono betűvel, jobbra zárva állnak a táblázatokban; az üres állapotok
mindenhol mondanak valamit. Ezekhez nem nyúlnék.

---

## Prioritási sorrend

| # | Mit | Hatás | Ráfordítás |
| --- | --- | --- | --- |
| 1 | Verdikt-hero + kártya hátraköltöztetése (2.) | A leggyakoribb kérdésre azonnali válasz | ~2 óra |
| 2 | Futás közbeni összecsukott konfig + kör-számláló + ETA (4.) | A leghosszabb ideig látott képernyő rendbe tétele | ~2,5 óra |
| 3 | Ragadós tesztnavigáció (3.) | A riport olvashatósága | ~1,5 óra |
| 4 | Kontraszt + fókusz + aria menet (6.) | Akadálymentesség, jogi minimum | ~1,5 óra |
| 5 | Vezetett út + „Kapcsolódás” + auto-próba (1.) | Első élmény | ~2 óra |
| 6 | Apróságok táblázata (5.) | Súrlódáscsökkentés | ~2 óra |
