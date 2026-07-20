# CURRENT STATE

- Il repository è un monorepo pnpm con web React/Vite, API Fastify/Mongo e pacchetto contratti condiviso.
- Il player richiede PIN, legge solo snapshot pubblicati e presenta la storia come libro-regalo guidato: una copertina apre una sequenza di aperture capitolo e scene editoriali, con indice discreto, navigazione da tastiera/swipe e progressione per capitoli. Il layout `text-letter` presenta una busta sigillata con cera “30” che estrae un foglio a righe leggibile al click. Su TV la presentazione fullscreen conserva l'autoplay; su mobile resta lo stesso racconto a pagine.
- La schermata di unlock distingue PIN errato, rate limit e indisponibilità backend/rete, evitando falsi "PIN non corretto" quando l'API non è raggiungibile.
- L'editor owner-only include autosave della bozza, anteprima protetta, impostazioni storia/PIN, capitoli e scene ordinabili/cancellabili, blocchi testo/immagine, upload e cancellazione foto dalla libreria e dalle scene in bozza; quando il layout passa a `text-letter` le immagini residue vengono rimosse automaticamente per mantenere la scena pubblicabile; resta disponibile la pubblicazione versionata validata.
- La V1 include solo foto e testi; audio e video sono espansioni future.
- Il tema editor usa palette chiara con accento rosa antico; il player pubblico mantiene ancora la scena visiva scura.
- CI esegue lint, typecheck, contratti API e build; la verifica TV/Auth0 resta manuale.
- Il deploy di produzione previsto è `capitolo30.tommasoberti.com`.
- Lo script `corepack pnpm --filter @capitolo30/api seed` crea la storia base `capitolo-30` e, se la bozza è vuota, inserisce capitoli e scene mock non distruttivi.
