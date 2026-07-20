# ARCHITECTURE

## Componenti

- SPA React con due aree: player `/story/:slug` e editor `/admin` (galleria media in `/admin/galleria`, anteprima in `/admin/preview/:storyId`).
- API Fastify sotto `/api/v1`.
- MongoDB per contenuti, sessioni, utenti e snapshot pubblicati.
- Media su filesystem VPS in `storage/media`; in locale la root speculare consigliata è `local-storage/chapter30/storage/media`. I file restano sempre fuori dalle release e sono serviti solo dall'API dopo autorizzazione. Le foto generano varianti WebP (`thumbnail`/`medium`/`large`); i video restano come originale e si servono da `/media/:id/file` con Range requests.

## Flusso viewer

1. Il browser invia il PIN a `POST /viewer/unlock`.
2. L'API salva il grant viewer nella sessione Mongo; dopo troppi tentativi consecutivi il rate limit blocca temporaneamente nuovi unlock.
3. Il player richiede il playback dell'ultimo snapshot pubblicato.
4. Le varianti media vengono autorizzate verificando il grant e la pubblicazione.
5. Con PIN valido ma nessuno snapshot pubblicato, il player informa che il capitolo deve essere pubblicato dall'editor.

## Flusso admin

1. Auth0 completa il code flow e l'API controlla email verificata e policy owner-only.
2. L'editor autosalva `stories`, `chapters` e `scenes` in bozza; le cancellazioni modificano solo la bozza e non gli snapshot esistenti. Foto e video di scena sono associati alla scena di upload (`media_assets.sceneId`) e nella libreria dell'editor risultano selezionabili solo in quella scena. La foto di apertura del regalo (`story.coverImage`) si carica dalle impostazioni storia senza `sceneId`. La galleria `/admin/galleria` elenca i media raggruppati per capitolo/scena (e quelli senza scena), consente la cancellazione e il deep-link all'editor (`/admin?chapter=&scene=`). Cancellare un media lo rimuove dalla libreria, da tutte le scene della bozza e dall’eventuale `coverImage`; se è referenziato da uno snapshot pubblicato viene archiviato internamente per continuare a servirlo, altrimenti vengono rimossi record, originale e varianti.
3. L'anteprima admin legge la composizione corrente owner-only, mentre il player pubblico legge esclusivamente snapshot pubblicati.
4. La pubblicazione valida i layout e i media, poi compone un documento immutabile in `story_publications`; l'inserimento dello snapshot è il cambio atomico visibile al player.
