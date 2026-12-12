# Money Magic

Dansk PWA der importerer kontoudtog fra CSV og giver et overblik over udgifter med AI.

- Import af CSV-eksporter fra banken (semikolon, danske tal/datoer, dubletter springes over)
- Kategorier som i Luksusfælden: Hus, Transport, Dagligvarer, Faste udgifter, Gældsafvikling, Opsparing, Diverse
- Drill-down: kategori → underkategori → enkelte posteringer
- Flyt posteringer mellem kategorier; tilføj/slet kategorier (posteringer genfordeles automatisk)
- Periodevælger (standard: hittil i år)
- AI-kategorisering og AI-budget med ChatGPT, Gemini eller Claude (egen API-nøgle)
- AI-assistent: beskriv ændringer i data på dansk (flyt posteringer, omdøb/slet kategorier, budgetter m.m.); søg i posteringer med naturligt sprog; du godkender en forhåndsvisning og kan fortryde
- Installerbar PWA, virker offline. Al data ligger lokalt i browseren (IndexedDB)

## Udvikling

```
npm install
npm run dev      # udviklingsserver
npm test         # enhedstests
npm run build    # produktionsbuild i dist/
npm run preview  # servér dist/ (service worker kræver build)
```

## Privatliv

Der er ingen server. AI-nøglen gemmes kun i browseren. Til kategorisering sendes forhandlernavne
(ikke kontonumre eller saldo) til den valgte AI-udbyder; til AI-assistenten sendes din instruktion, kategorinavne, kontonavne og de hyppigste forhandlernavne; til budgettet sendes beløb pr. kategori pr. måned.
Brug "Download backup" under Import til at sikkerhedskopiere data.