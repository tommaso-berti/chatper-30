# Ambienti

| Ambiente | Auth | Database | Uso |
| --- | --- | --- | --- |
| locale | demo owner | `chapter30_local` | sviluppo quotidiano |
| test | demo/stub | `chapter30_test_<run>` | test isolati |
| Auth0 smoke | Auth0 `local-smoke` | database non-prod | callback e policy manuali |
| produzione | Auth0 `production` | `chapter30_prod` | `capitolo30.tommasoberti.com` |

- Profilo: `personal-owner-only`.
- In locale `apps/api/.env` configura MongoDB, sessione, Auth demo e PIN viewer; `apps/web/.env` punta a `http://localhost:4000/api/v1`.
- Il viewer non è un utente Auth0: usa soltanto un PIN hashato e una sessione limitata.
- L'admin usa Auth0 con `AUTH_ACCESS_POLICY=owner_only`; backend e Action Auth0 devono negare le identità non autorizzate.
- Test e reset non devono mai ricevere la URI del database produttivo.
