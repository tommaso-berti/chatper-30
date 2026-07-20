# Deploy VPS

Target: `capitolo30.tommasoberti.com`. Il deploy segue il profilo fullstack di Logra: release versionate, symlink `current`, Caddy e systemd.

## Bootstrap VPS

```bash
sudo mkdir -p /srv/webapps/capitolo30.tommasoberti.com/{frontend/releases,backend/releases,backend/shared}
sudo mkdir -p /srv/webapps/capitolo30.tommasoberti.com/storage/media
sudo chown -R deploy:deploy /srv/webapps/capitolo30.tommasoberti.com
sudo chmod -R 2775 /srv/webapps/capitolo30.tommasoberti.com
```

Installa `systemd/capitolo30-backend.service`, crea `/srv/webapps/capitolo30.tommasoberti.com/backend/shared/.env` dai valori in `apps/api/.env.example`, poi abilita il servizio. Copia il file Caddy in `sites-enabled`, valida e ricarica Caddy.

In locale usa `apps/api/.env` con `MEDIA_ROOT=../../local-storage/chapter30/storage/media` per rispecchiare la struttura VPS senza mescolare i file di `chapter30` con altri applicativi e senza salvare foto nelle release del repository. Upload media fino a 100 MB (foto e video).

Auth0 produzione deve usare callback `https://capitolo30.tommasoberti.com/api/v1/auth/callback`, logout `https://capitolo30.tommasoberti.com/admin` e una Action che nega utenti non presenti in `OWNER_EMAILS`.

## GitHub Actions

Segreti: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY_CHAPTER30`.

Variabili: `VPS_SITE_DOMAIN=capitolo30.tommasoberti.com`, `VPS_API_SERVICE_NAME=capitolo30-backend.service`.

Configura l'ambiente GitHub `production` con approvazione obbligatoria. Il primo deploy va eseguito con `run_seed=true`, poi imposta subito il PIN definitivo nell'editor.

## Backup

Pianifica `deploy/scripts/backup.sh` ogni notte come root o deploy con permessi minimi. Conserva almeno una copia cifrata fuori dalla VPS: i backup locali non proteggono dal guasto del server.
