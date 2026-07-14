# AGENTS.md

## Always read first

- `AGENTS.md`
- `project-docs/INDEX.md`

## Repository map

- `apps/web`: React player ed editor.
- `apps/api`: Fastify, Auth0, PIN viewer, MongoDB e media privati.
- `packages/shared`: contratti API e validazione Zod.
- `deploy`: configurazione e runbook VPS.
- `project-docs`: memoria tecnica compatta.

## Working rules

1. Mantieni le modifiche allineate con `project-docs` e `deploy` quando cambiano struttura, ambienti, API o runtime.
2. La storia pubblica legge solo snapshot pubblicati; bozze e media non pubblicati restano admin-only.
3. Le foto non entrano mai nelle directory di release o nel repository.
4. Non introdurre i18n, light mode o funzioni media non approvate per la V1.
5. Aggiungi `data-qa` a controlli e contenitori principali dell'interfaccia.
