# Money Magic

Dansk PWA der importerer kontoudtog fra CSV og giver et overblik over udgifter med AI.

- Import af CSV-eksporter fra banken (semikolon, danske tal/datoer, dubletter springes over)
- Kategorier som i Luksusfælden: Hus, Transport, Dagligvarer, Faste udgifter, Gældsafvikling, Opsparing, Diverse
- Drill-down: kategori → underkategori → enkelte posteringer
- Flyt posteringer mellem kategorier; tilføj/slet kategorier (posteringer genfordeles automatisk)
- Periodevælger (standard: hittil i år)
- AI-kategorisering og AI-budget med ChatGPT, Gemini eller Claude (egen API-nøgle, eller "Log ind med Google" til Gemini)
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
(ikke kontonumre eller saldo) til den valgte AI-udbyder; til budgettet sendes beløb pr. kategori pr. måned.
Brug "Download backup" under Import til at sikkerhedskopiere data.
## Log ind med Google (Gemini)

Opret et OAuth-klient-ID (type *Web application*) i Google Cloud, aktivér *Generative Language API*, og tilføj appens URL som autoriseret omdirigerings-URI. Indtast klient-ID'et under Indstillinger (eller sæt `VITE_GOOGLE_CLIENT_ID` ved build). Adgangstokenet gemmes lokalt og udløber efter ca. 1 time; log ind igen ved behov. API-nøgle kan stadig bruges som alternativ.
