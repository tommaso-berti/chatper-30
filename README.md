# Capitolo 30

Album narrativo privato per un compleanno, pensato per TV, desktop e smartphone.

## Struttura

- `apps/web`: player pubblico e editor protetto.
- `apps/api`: API Fastify, sessioni, pubblicazione e gestione media.
- `packages/shared`: contratti e validazione condivisa.
- `project-docs`: architettura, ambienti e stato del progetto.
- `deploy`: asset VPS, Caddy e backup.

## Avvio locale

1. Copia `apps/api/.env.example` in `apps/api/.env` e `apps/web/.env.example` in `apps/web/.env`.
2. Avvia MongoDB locale e imposta `MONGODB_URI` in `apps/api/.env`.
3. Installa le dipendenze: `corepack pnpm install`.
4. Avvia: `corepack pnpm dev`.

In sviluppo l'admin usa l'utente demo configurato nell'env. In produzione usa Auth0.

## Verifiche

```bash
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm build
corepack pnpm test
```
