# Deploy VPS

Target: `capitolo30.tommasoberti.com`. Profilo fullstack come Logra/one-place: release versionate, symlink `current`, Caddy e systemd di sistema.

API in produzione su porta **4200** (locale resta 4000).

## Bootstrap VPS

```bash
sudo mkdir -p /srv/webapps/capitolo30.tommasoberti.com/{frontend/releases,backend/releases,backend/shared}
sudo mkdir -p /srv/webapps/capitolo30.tommasoberti.com/storage/media/{originals,web}
sudo chown -R deploy:deploy /srv/webapps/capitolo30.tommasoberti.com
sudo chmod -R 2775 /srv/webapps/capitolo30.tommasoberti.com
```

Crea `/srv/webapps/capitolo30.tommasoberti.com/backend/shared/.env` da `deploy/backend.shared.env.example` con `PORT=4200`, poi:

```bash
sudo install -m 644 deploy/systemd/capitolo30-backend.service /etc/systemd/system/capitolo30-backend.service
sudo systemctl daemon-reload
sudo systemctl enable --now capitolo30-backend.service
```

Assicura che `deploy` possa riavviare il servizio senza password:

```bash
# /etc/sudoers.d/capitolo30-deploy
deploy ALL=(root) NOPASSWD: /bin/systemctl reload caddy, /bin/systemctl restart capitolo30-backend.service
```

Copia il file Caddy (proxy `127.0.0.1:4200`), valida e ricarica Caddy.

In locale usa `apps/api/.env` con `MEDIA_ROOT=../../local-storage/chapter30/storage/media`. Upload media fino a 100 MB.

Auth0 produzione: callback `https://capitolo30.tommasoberti.com/api/v1/auth/callback`, logout `https://capitolo30.tommasoberti.com/admin`, Action owner-only su `OWNER_EMAILS`.

## GitHub Actions

Segreti: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY_CHAPTER30`.

Variabili:

- `VPS_SITE_DOMAIN=capitolo30.tommasoberti.com`
- `VPS_API_SERVICE_NAME=capitolo30-backend.service`
- `VPS_WEB_SERVICE=caddy` (opzionale)
- `BACKEND_SEED_CMD=corepack pnpm --filter @capitolo30/api seed` (opzionale; c’è già un default nel workflow)

Environment `production` con approval. Primo deploy con `run_seed=true`, poi PIN definitivo nell’editor. Con migrazione dati: `run_seed=false`.

## Migrazione dati da locale

Per portare bozza/pubblicazioni e media da un ambiente locale già popolato (senza seed):

1. `mongodump` selettivo di `stories`, `sections`, `chapters`, `scenes`, `media_assets`, `story_publications` (escludi `sessions` e `users`).
2. `mongorestore` su Atlas (`MONGODB_DB_NAME` di produzione) con remap namespace e `--drop`.
3. Riscrivi i path assoluti in `media_assets` (`originalPath` + `variants.*`) dal `MEDIA_ROOT` locale a `/srv/webapps/capitolo30.tommasoberti.com/storage/media`.
4. `rsync` di `local-storage/chapter30/storage/media/` verso la stessa cartella sulla VPS.
5. Non eseguire seed dopo la migrazione: il PIN resta quello hashato nella storia migrata (`VIEWER_PIN` nel `.env` non è un fallback a runtime).

## Backup

Pianifica `deploy/scripts/backup.sh` ogni notte. Conserva almeno una copia cifrata fuori dalla VPS.
