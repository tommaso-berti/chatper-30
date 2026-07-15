# CURRENT STATE

- Il repository è un monorepo pnpm con web React/Vite, API Fastify/Mongo e pacchetto contratti condiviso.
- Il player richiede PIN, legge solo snapshot pubblicati e offre una timeline minimale popolata automaticamente dai capitoli: su desktop la timeline resta completa in viewport sul lato sinistro, senza scroll di pagina, il segmento selezionato si ingrandisce e apre il contenuto in un pannello a destra con foto singole o doppie; su mobile resta una lettura verticale più tollerante. La presentazione TV fullscreen conserva l'autoplay.
- L'editor owner-only include autosave della bozza, anteprima protetta, impostazioni storia/PIN, capitoli e scene ordinabili/cancellabili, blocchi testo/immagine, upload e cancellazione foto dalla libreria e dalle scene in bozza; quando il layout passa a `text-letter` le immagini residue vengono rimosse automaticamente per mantenere la scena pubblicabile; resta disponibile la pubblicazione versionata validata.
- La V1 include solo foto e testi; audio e video sono espansioni future.
- Il tema editor usa palette chiara con accento rosa antico; il player pubblico mantiene ancora la scena visiva scura.
- CI esegue lint, typecheck, contratti API e build; la verifica TV/Auth0 resta manuale.
- Il deploy di produzione previsto è `capitolo30.tommasoberti.com`.
- Lo script `corepack pnpm --filter @capitolo30/api seed` crea la storia base `capitolo-30` e, se la bozza è vuota, inserisce capitoli e scene mock non distruttivi.
