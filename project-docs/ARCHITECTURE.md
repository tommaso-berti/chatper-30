# ARCHITECTURE

## Componenti

- SPA React con due aree: player `/story/:slug` e editor `/admin`.
- API Fastify sotto `/api/v1`.
- MongoDB per contenuti, sessioni, utenti e snapshot pubblicati.
- Media su filesystem VPS in `backend/shared/media`, serviti solo dall'API dopo autorizzazione.

## Flusso viewer

1. Il browser invia il PIN a `POST /viewer/unlock`.
2. L'API salva il grant viewer nella sessione Mongo.
3. Il player richiede il playback dell'ultimo snapshot pubblicato.
4. Le varianti media vengono autorizzate verificando il grant e la pubblicazione.

## Flusso admin

1. Auth0 completa il code flow e l'API controlla email verificata e policy owner-only.
2. L'editor modifica `stories`, `chapters` e `scenes` in bozza.
3. La pubblicazione compone un documento immutabile in `story_publications`.
4. Il player continua a leggere la versione precedente fino al completamento atomico della pubblicazione.
