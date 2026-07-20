# Schema MongoDB

## Collezioni runtime

- `users`: profilo Auth0 owner-only.
- `sessions`: sessioni server-side admin e viewer.
- `stories`: metadati dell'album, durata di default e hash bcrypt del PIN.
- `chapters`: contenitori ordinati per story; campo opzionale `travel: { year, place }` per raggruppare l’indice Anno → Luogo (`place: null` = apertura anno).
- `scenes`: layout, blocchi e ordine per capitolo.
- `media_assets`: metadati e percorsi privati di originale/varianti WebP.
- `story_publications`: snapshot immutabili usati dal player, con media autorizzati.

`media_assets` non contiene binari: i file stanno in `backend/shared/media` sulla VPS e non vengono mai gestiti dalle release. Ogni snapshot include i soli id media pubblicati, così una foto in bozza non può essere richiesta da un viewer con PIN.
