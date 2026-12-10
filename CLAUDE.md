# Tower Climb

Gioco platform 3D infinito (Three.js + Vite) in cui il giocatore sale lungo il perimetro di una torre quadrata attraverso 5 biomi.

## Comandi

- Avvio in sviluppo: `npm run dev`
- Lint (`no-undef`): `npm run lint`
- Build di produzione: `npm run build` (esegue `eslint src && vite build`)
- Verifica piattaforme (200 torri fino a 720 m, margine di volo ≥ 1,5 m, salti ≤ 90% dell'apice, monete/potenziamenti fuori dalle piattaforme, fase principiante; esce con codice 1 se un contatore non è 0): `node scripts/verifica-piattaforme.mjs`
- Simulazione bauli (rese, garanzie, collezione): `node scripts/simula-bauli.mjs`
- Verifica velocità 3D allo spigolo: `node scripts/verifica-spigolo.mjs`
- Nota: la cartella `dist/` è generata dal build e va ricostruita con `npm run build` dopo ogni modifica.

## Struttura dei file

- `index.html`: layout guscio mobile (`#game-shell`), caricamento, HUD, Home trasparente, Pausa, Fine partita, Bottom sheet modali, Checkpoint e avviso orientamento.
- `src/main.js`: bootstrap app, caricamento dinamico (`import()`) per `modals.js`, `chestOpener.js`, `share.js`, `leaderboard.js`, `debugPanel.js` (attivo solo con `import.meta.env.DEV`), contatore leggero `?fps=1` (attivo anche in produzione), adattamento qualità (ignora i primi 8 s di partita), flusso primo avvio e PWA.
- `src/style.css`: token CSS (`:root`), font locale `Lilita One` (`public/fonts/LilitaOne-Regular.woff2`), bottoni primari con bordo inferiore scuro, bottom sheet, safe area (`env(safe-area-inset-*)`), `overflow: clip` su `#game-shell`, accessibilità (`:focus-visible`, aree ≥ 44 px, `.large-text`, `.large-hud`, `.reduced-motion`).
- `src/ui/icons.js`: set di icone SVG in linea con tratto arrotondato.
- `src/ui/adattaTesto.js`: nei menu nessun testo va a capo; le etichette elencate in `SELETTORE_UNA_RIGA` restano su una riga e, se non entrano, il carattere scende fino al 72% (`adattaTesti(radice)` dopo ogni disegno: Home, pannelli via `MutationObserver`, Pausa, Seconda chance, Fine partita, ridimensionamento).
- `src/ui/a11yDialog.js`: gestione `inert`, trappola del focus da tastiera, `resetDialogStack()` e ripristino focus per tutti i dialoghi modali.
- `src/ui/modals.js`: bottom sheet per Armadio (colonna + griglia 3 colonne, sagome per skin dei bauli, spunta selezione, un solo renderer secondario condiviso per miniature e anteprima), Dettaglio baule, Potenzia (ex Negozio: solo potenziamenti, aperto con `open('shop')`), Missioni (serie a 7 giorni, baule giornaliero, sfida del giorno), Record e Impostazioni (inclusa sezione Accessibilità); un tocco su una skin posseduta la indossa; chiusura animata (classe `closing` sul `#modal-overlay`).
- `src/ui/chestOpener.js`: animazione 3D di apertura bauli sul renderer principale (`game.customSceneOverride`) su sfondo pieno, usabile con tocco o Invio/Spazio.
- `src/ui/tutorial.js`: tutorial in partita in 3 passi senza pulsanti (trascinamento 1 m, atterraggio sulla 2ª piattaforma, spigolo in discesa).
- `src/game/Game.js`: loop con fisica fissa a 120 Hz (`FIXED_DT = 1/120`) e interpolazione render (`prevS`/`prevY`), generazione torre una volta per frame (`generaTorreAvanti()`), un solo controllo (trascinamento touch/mouse + salto automatico; frecce ←/→ e A/D attive per accessibilità), camera a molla smorzata unica in salita/discesa (con preset `attuale`/`B`/`C` e momento di vertigine), fascia avvisi compatta con coda a priorità, minaccia lava unica che sale in ogni bioma in `updatePhysics()`, modalità **Furia** (5 perfetti di fila con tacche/barra nell'HUD: salto ×1,08 escluso Rifugio, monete ×2, combo ×2, aura additiva e strato musicale 3), ripartenza rapida per partite < 20 m, `chiudiTuttiGliOverlay()`, `ricostruisciMondoDa`, protezione Rifugio (`alRiparo` con isteresi 0,1 s e altezza `altezzaRifugio(gravityScale)`), atterraggio guidato per il Razzo, riscaldamento completo degli shader (`precompileShaders()` con `compileAsync`), canvas opaco (`alpha: false`), tone mapping `ACESFilmicToneMapping`, `PMREMGenerator`, ombre agganciate a passi di texel, linea del record e cache DOM HUD (`hudCache`). Camera con `near = 0.5` (precisione del depth buffer). Vetro `ice_glass` scivoloso per 0,45 s dopo l'atterraggio (`ghiaccioTimer`), attesa di partenza 0,4 s (0,35 al checkpoint), partita sospesa salvata in pausa/pagina nascosta (`salvaPartitaSospesa`) e recuperata all'avvio (`recuperaPartitaSospesa`), partite abbandonate sotto 10 s e 10 m che non contano, Continua pagabile anche con le monete della partita, con anello di 6 s (`TEMPO_SECONDA_CHANCE`, tempo reale fermo con l'app nascosta) che allo scadere vale come "No"; in Pausa compare la missione più vicina (`mostraMissioneInPausa`).
- `src/game/telemetria.js`: statistiche anonime (nessun identificativo persistente, nessun cookie/dato personale, URL/chiave da `VITE_TELEMETRIA_URL` e `VITE_TELEMETRIA_CHIAVE`, buffer in memoria max 200 eventi, invio `keepalive` solo fuori partita, disattivabile dalle Impostazioni).
- `src/game/varianti.js`: interruttori delle novità (`camera`, `avvisiCompatti`, `minaccia`, `furia`, `bersaglio`, `ripartenzaRapida`, `spigoloCostante`, `zonaPerfettaLarga`, `tettoRifugioElastico`); in produzione valgono i predefiniti, in sviluppo sono sovrascrivibili da `?debug=1` (`tower_varianti_debug`).
- `src/ui/debugPanel.js`: pannello `?debug=1` (solo sviluppo) con teletrasporto al Rifugio, visualizzazione zona protetta, simulazione morte sopra il checkpoint (`+10/+30/+45 m`), pioggia di oggetti e test suoni.
- `src/game/chests.js`: configurazione bauli (`CHEST_TYPES`: Legno 60 m, Argento 150 m, Oro 350 m, Cristallo 700 m), fonti (giornaliero, soglie altezza, baule raro sulla torre, traguardi oro, sfida del giorno), sblocco a metri (i metri in eccesso passano al baule successivo non pronto), coda max 4, garanzia anti-sfortuna (dopo 5 bauli senza nuovi oggetti), garanzia leggendaria (`sinceLegendary`: al 6° Oro/Cristallo senza leggendario), un Cristallo in regalo ogni 4° Oro aperto, apertura immediata a 1 moneta per metro mancante (min 30), `bauliPieni()` e generatore deterministico a seed (`mulberry32`).
- `src/game/chestModel.js`: modello voxel 3D del baule per rarità con coperchio incernierato.
- `src/game/save.js`: persistenza `tower_save_v1` con **schema v3** (record unificati per tipo di partita `normal`/`suddendeath`/`zen`, opzioni di accessibilità `reducedFlashes`, `reducedMotion`, `largeText`, `gameSpeed`, `jumpAssist`, `colorblindMode`, `visualSoundCues`, `hudSize`, `vibrationLevel`) e migrazione automatica dalla v2 (mantiene il massimo tra `classic` e `onethumb`). Campi aggiunti con default: `pendingRun`, `chests.sinceLegendary`, `missions.seenDate`, `missions.ultimoRitiroAutomatico`. Un salvataggio illeggibile viene copiato in `tower_save_v1_corrotto` prima di essere sostituito; una scrittura fallita emette `tower:salvataggio-fallito`.
- `src/game/missions.js`: missioni giornaliere (obiettivi in metri scalati sulla media del giocatore), serie, baule giornaliero, ritiro automatico a mezzanotte (`prendiRitiroAutomatico()`), novità (`ciSonoMissioniNuove()`/`segnaMissioniViste()`).
- `public/sw.js`: cache `tower-climb-<__VERSIONE__>-<__BUILD__>` (cambia a ogni build), pulizia delle cache vecchie, HTML dalla rete con timeout di 3 s.
- `src/game/skins.js` e `src/game/playerModel.js`: rarità e provenienza per skin/scie/effetti, modello voxel ×1,15 con contorno inverted-hull, rim light Fresnel e battito d'occhi.
- `src/game/platforms.js`: generazione procedurale con seed (`mulberry32`), tenda garantita tra 14 e 22 m e tende possibili da 12 m, principianti (`gamesPlayed < 2`) con soli balconi fino a 40 m e balconi/tende fino a 60 m (`tipoPerFase`), larghezze che stringono fino a 700 m (`ultraDiff`), uscita dal Rifugio ≤ 2,6 m × gravità, mantovana delle tende davanti al rullo e a tinta unita (niente facce complanari: causa dello sfarfallio), `distanzaMassimaSalto()`, `spazioLibero()` e contenimento in faccia per evitare sovrapposizioni/sporgenze, lista sempre ordinata per quota, fascia perfetta `InstancedMesh` (pool 32) al centro delle piattaforme (`perfetto.js`), piattaforma **Rifugio** (`isRest`, larga 3,4 m) a veranda tematizzata per bioma con emblema sul muro e tetto elastico a telo (`tettoRifugioElastico`), volume riservato (`volumeRifugioOccupato`) e distanza minima di 12 m tra Rifugi, balconi con mensole, tende da sole a braccia (dritta e d'angolo), ventole a bocchetta per bioma con pool striature d'aria `InstancedMesh` (pool 24), lastre fragili intere per bioma che si spaccano al salto (`rompiFragile`), montacarichi su rotaia (`moving`), piattaforme `blink` con cornice fissa, pool ombre di contatto sul muro `InstancedMesh` (pool 48), geometrie unite (`mergeGeometries`) in cache, Fresnel su `ice_glass` e materiali per fascia qualità.
- `src/game/perfetto.js`: calcolo della metà larghezza della zona perfetta (`raggioPerfetto(plat)`).
- `src/game/minaccia.js`: `MinacciaLava` unica per tutti i biomi (superficie opaca animata, cresta gialla alla base della torre, bagliore verticale e braci `InstancedMesh` in Media/Alta).
- `src/game/collectibles.js`: monete su `InstancedMesh` (pool 72), potenziamenti con sprite additivi e bandierine checkpoint triangolari con strisce e targa metri.
- `src/game/hazards.js`: barricate, pericoli in caduta, trave gigante con avviso 1,5 s e raffiche di vento con seed deterministico.
- `src/game/towerBuilder.js`: pool riutilizzabile di blocchi torre con cantonali e decorazioni per bioma uniti (`mergeGeometries`), targhe di transizione bioma e finestre `InstancedMesh`.
- `src/game/ambient.js`: cielo shader a gradiente (cupola centrata sulla camera, altrimenti finisce oltre il piano lontano), skyline parallasse a 2 strati, mare di nuvole, particelle ambientali `InstancedMesh` per bioma, stelle, sole/luna, nuvole pre-unite, uccelli, droni e striature vento.
- `src/game/biomes.js`: definizione dei biomi (`Balconi`, `Tende`, `Cantiere`, `Grattacielo`, `Stratosfera`, `Tempesta`, `Vulcano`, `Giardino`), inclusi `hintCorto` per la fascia avvisi (niente più campi `minaccia`: la minaccia è sempre lava unica).
- `src/game/towerMath.js`: coordinate perimetrali (`s`, `FACE_WIDTH`, `PERIMETER`, `OFFSET_GIOCATORE`, costanti `RIFUGIO_*` incluso `RIFUGIO_SBALZO_TETTO`), `fattoreVelocitaSpigolo(s)` e trasformazioni 3D.
- `src/game/pixelTextures.js`: texture procedurali 64×64 su canvas (`magFilter: NearestFilter`, `minFilter: LinearMipmapLinearFilter`, `generateMipmaps = true`, `anisotropy` fino a 4× in Media/Alta, `SRGBColorSpace`), normal map procedurali per qualità Alta e gradienti radiali per ombre/bagliori.
- `src/game/audio.js` e `src/game/audio/` (`motore.js`, `sintesi.js`, `effetti.js`, `musica.js`): motore Web Audio API con `DynamicsCompressorNode`, bus Musica/Effetti/Interfaccia, riverbero generato, ducking, pre-rendering `OfflineAudioContext` per gli effetti e musica procedurale originale a 3 strati adattivi.

## Costanti di fisica e camera (`src/game/Game.js`)

- `GRAVITY = -32.0`, `FIXED_DT = 1 / 120`
- `JUMP_VEL = 13.8` (altezza max ≈ 2,98 m)
- `MOVE_SPEED = 7.2`
- `CORNER_KICK_VEL = 12.8`
- `AWNING_BOUNCE_VEL = 17.8`
- `FAN_BOOST_VEL = 20.5` (scalata con `sqrt(gravityScale)` nei biomi a bassa gravità)
- **Camera continua a molla smorzata**:
  - `ANGLE_ZERO = -(3 / PERIMETER) * Math.PI * 2` (`baseAngle` lineare lungo il perimetro)
  - `CAMERA_LATERAL_BIAS = 0.18`
  - `CAMERA_LOOK_AHEAD = 0.22` (proporzionale alla velocità filtrata `smoothVs`)
  - `CAMERA_SPRING_K = 8.0`, `CAMERA_Y_SPRING_K = 6.0`, `CAMERA_MAX_ANG_VEL = Math.PI` (180°/s)
  - Preset `C` predefinito: raggio `18.5`, altezza `5.5`, mira `2.4`, FOV `52` (+2,5 m vertigine in 0,6 s su tenda/ventola/razzo)
- **Minaccia e Furia**:
  - Minaccia che sale da 30 m (esclusi principiante, tutorial, Zen, Giardino): `v = (0.55 + 0.95 * clamp((quota - 30)/470, 0, 1)) * 0.25` m/s (`×0.5` al Rifugio, `×0.6` con Rallentatore), rincorsa a `8.2` m sotto `cameraY`
  - Furia: attiva a 5 perfetti di fila, durata 6 s (si spegne con atterraggio non perfetto, colpo o scadenza timer); salto `×1.08` (escluso Rifugio), monete `×2`, combo `×2`

## Preset di qualità e regole di prestazione

- **Preset (`Bassa` / `Media` / `Alta`)**:
  - **Bassa**: DPR `1`, no antialias, no ombre, materiali `MeshLambertMaterial`, niente linee di velocità, densità ridotta particelle/nuvole.
  - **Media**: DPR `min(dpr, 1.5)`, no antialias, `PCFShadowMap` 512×512 aggiornata ogni 2 frame, `MeshLambertMaterial`.
  - **Alta**: DPR `min(dpr, 2)`, antialias attivo, `PCFShadowMap` 1024×1024 ogni frame, `MeshStandardMaterial`, linee di velocità attive.
- **Regole di prestazione**:
  - Nessuna allocazione (`new THREE.Vector3/Color`, array/oggetti temporanei) nel loop di gioco.
  - Nessun `backdrop-filter: blur` sugli elementi visibili durante la partita.
  - DOM aggiornato solo quando il valore effettivamente cambia (`hudCache`).
  - Menu/pausa renderizzati a ~30 FPS; loop e `AudioContext` fermati quando la pagina è nascosta.
  - **Un solo renderer secondario**: miniature e anteprima Armadio condividono un unico `WebGLRenderer` offscreen in `modals.js`; l'apertura bauli usa il renderer principale (`customSceneOverride`).
  - `three` separato in chunk dedicato in `vite.config.js` (`manualChunks`).

## Regola importante

- **⏭ FASE** esiste solo in sviluppo (`import.meta.env.DEV`); nella build pubblica viene rimosso dal DOM e le partite di debug (`isDebugRun`) non salvano il record.
