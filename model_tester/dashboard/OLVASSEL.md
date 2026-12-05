# A publikus dashboard mappája

Ide kerül a két fájl, amit az alkalmazás **Megosztás → Publikus dashboard** menüpontja (vagy a
**Történet** fülön a **Publikus dashboard** gomb) letölt:

```
dashboard/
├── .nojekyll     ← már itt van, ne töröld
├── index.html    ← ide másold a letöltött fájlt
└── runs.json     ← ide másold a letöltött fájlt
```

A `.nojekyll` azért kell, mert a GitHub Pages alapból végigfuttatja a tartalmat a
Jekyll nevű generátoron. Ez a mi esetünkben csak kockázat és nulla haszon — az üres
`.nojekyll` fájl kikapcsolja, és a fájlok pontosan úgy jelennek meg, ahogy vannak.

## Helyi megtekintés

```bat
serve-dashboard.bat
```

Duplakattintásra az `index.html` **üres marad**: a böngésző nem engedi, hogy egy
`file://` oldal beolvassa a mellette lévő `runs.json`-t. Feltöltve ez nem probléma.

## Feltöltés GitHub Pages-re

Röviden: publikus repó → a három fájl feltöltése → Settings → Pages → Deploy from
a branch → `main` / `/ (root)`. A részletes lépések a projekt README-jében, a
*Publishing the results* szakaszban vannak.

**A repónak publikusnak kell lennie** az ingyenes GitHub-fiókon. Ez azt jelenti,
hogy a `runs.json`-ben lévő minden válasz és minden gondolatmenet nyilvánossá
válik. Ha ezt nem akarod, generáld újra a dashboardot csak a kiválasztott
futásokkal.

## Frissítés

Csak a `runs.json`-t kell kicserélni — az `index.html` nem tartalmaz adatot, tehát
azt elég egyszer feltölteni.

Kivétel, ha az alkalmazás frissül: a 2026. novemberi változat új `index.html`-t ad
(döntés-blokk a részletes nézet tetején, mobilbarát futáslista, javított kontraszt) —
ezt egyszer töltsd fel újra.
