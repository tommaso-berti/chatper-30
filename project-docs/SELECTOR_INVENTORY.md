# Selector inventory

| Area | `data-qa` | Scopo |
| --- | --- | --- |
| viewer | `viewer-unlock-screen` | Schermata unlock a piena viewport |
| viewer | `viewer-unlock` | Form PIN privato |
| viewer | `unlock-pin` | Campo PIN |
| viewer | `unlock-submit` | Invio del PIN |
| player | `story-player` | Contenitore player pubblicato |
| player | `player-previous` / `player-next` | Navigazione scene |
| player | `book-cover` / `book-open-gift` | Copertina e apertura del regalo |
| player | `book-closing` / `book-reread` / `book-closing-index` | Pagina finale, rileggi e indice |
| player | `book-chapter-opener` / `book-chapter-continue` | Apertura capitolo (anche senza scene / senza «CAPITOLO N») e CTA Continua/Apri |
| player | `book-collage-page` / `book-collage-grid` / `book-collage-cell` / `book-collage-caption` / `book-collage-lightbox` / `book-collage-lightbox-close` | Collage (fino a 5×5, testo overlay opzionale): hover zoom desktop, lightbox tap mobile, thumbnail su griglie dense |
| player | `book-video-page` / `book-video` / `book-video-caption` | Scena video fullscreen, elemento `<video>` e testo overlay opzionale |
| player | `book-diptych-page` / `book-diptych-caption` | Due foto con annotazione opzionale in basso |
| player | `book-caption-page` / `book-caption-image` / `book-caption-text` | Foto e annotazione |
| player | `book-index-toggle` / `book-index` | Indice discreto: titolo; numero solo se il capitolo ha scene |
| player | `book-index-chapter` / `book-index-year` / `book-index-place` | Voci indice: capitolo normale, header anno viaggio, luogo indentato |
| player | `book-progress-chapter` / `book-progress-pages` | Avanzamento del percorso guidato |
| admin | `admin-login` | Avvio login Auth0 |
| admin | `story-editor` | Contenitore editor |
| admin | `publish-story` | Pubblicazione snapshot |
| admin | `preview-draft` | Anteprima owner-only della bozza |
| admin | `admin-settings` | Impostazioni storia, foto apertura e PIN |
| admin | `story-cover-image` / `upload-story-cover` / `remove-story-cover` | Foto della pagina “Apri il tuo regalo” |
| admin | `create-chapter` / `create-scene` | Creazione contenuti |
| admin | `chapter-title` / `chapter-subtitle` / `chapter-travel-toggle` / `chapter-travel-year` / `chapter-travel-place` / `save-chapter` | Modifica capitolo e metadati viaggio (anno + luogo opzionale) |
| admin | `confirm-delete` | Conferma cancellazione bozza |
| admin | `scene-editor` / `media-library` / `add-media-{id}` | Composizione e media della scena; con 2+ foto selezionate si trascinano nella stessa griglia per riordinarle |
| admin | `upload-image` / `upload-video` | Upload foto o video nella scena |
| admin | `video-block-editor` / `video-block-preview` | Blocco video selezionato in editor |
| admin | `open-gallery` / `admin-gallery` | Apertura e contenitore galleria media |
| admin | `gallery-chapter-{id}` / `gallery-scene-{id}` / `gallery-media-{id}` | Raggruppamento foto in galleria |
| admin | `gallery-go-scene-{id}` / `back-to-editor` | Deep-link alla scena e ritorno all’editor |
| admin | `delete-media-{id}` / `confirm-delete-media` | Rimozione foto da libreria e bozza |
