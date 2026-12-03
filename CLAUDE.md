# Tower Climb

Gioco platform 3D infinito (Three.js + Vite) in cui il giocatore sale lungo il perimetro di una torre quadrata attraverso 5 biomi.

## Comandi

- Avvio in sviluppo: `npm run dev`
- Build di produzione: `npm run build`
- Nota: la cartella `dist/` è generata dal build e va ricostruita con `npm run build` dopo ogni modifica.

## Struttura dei file

- `index.html`: layout guscio mobile (`#game-shell`), caricamento, HUD, Home trasparente, Pausa, Fine partita, Bottom sheet modali, Checkpoint circolare e controlli touch.
- `src/main.js`: bootstrap app, caricamento dinamico (`import()`) per `modals.js`, `chestOpener.js`, `share.js`, `leaderboard.js`, `debugPanel.js`, adattamento qualità (ignora i primi 8 s), flusso primo avvio e PWA.
- `src/style.css`: token CSS (`:root`), font locale `Lilita One` (`public/fonts/LilitaOne-Regular.woff2`), bottoni primari con bordo inferiore scuro, bottom sheet, safe area (`env(safe-area-inset-*)`), `overflow: clip` su `#game-shell`.
- `src/ui/icons.js`: set di icone SVG in linea con tratto arrotondato.
- `src/ui/modals.js`: bottom sheet per Armadio (colonna + griglia 3 colonne, sagome per skin dei bauli, un solo renderer secondario condiviso per miniature e anteprima), Dettaglio baule, Negozio, Missioni, Record e Impostazioni.
- `src/ui/chestOpener.js`: animazione 3D di apertura bauli sul renderer principale (`game.customSceneOverride`) con arrivo, carica a tocchi, esplosione, carte premio e riepilogo.
- `src/ui/tutorial.js`: tutorial in partita (max 5 parole, chiusura automatica all'azione).
- `src/game/Game.js`: loop con fisica fissa a 120 Hz (`FIXED_DT = 1/120`), camera a molla smorzata, precompilazione shader (`renderer.compile`), gestione `webglcontextlost`/`webglcontextrestored`, linea del record sulla torre e cache DOM HUD.
- `src/game/chests.js`: configurazione bauli (`CHEST_TYPES`: Legno 60 m, Argento 150 m, Oro 350 m, Cristallo 700 m), fonti (giornaliero, soglie altezza, baule raro sulla torre, traguardi oro, sfida del giorno), sblocco a metri, coda max 4, garanzia anti-sfortuna (dopo 5 bauli senza nuovi oggetti) e generatore deterministico a seed (`mulberry32`).
- `src/game/chestModel.js`: modello voxel 3D del baule per rarità con coperchio incernierato.
- `src/game/save.js`: persistenza `tower_save_v1` con **schema v2** (campo `chests` con `slots`, `queue`, `chestsSinceNewItem`, `milestonesClaimed`, `opened`, `pendingBoosts`) e migrazione automatica dalla v1.
- `src/game/skins.js` e `src/game/playerModel.js`: rarità e provenienza per skin/scie/effetti + 5 skin esclusive dei bauli (`explorer`, `knight`, `chimney`, `wizard`, `golem`) con relativi accessori voxel.
- `src/game/platforms.js`: generazione procedurale con seed (`mulberry32`), geometrie unite (`mergeGeometries`) in cache e materiali per fascia qualità.
- `src/game/collectibles.js`: monete su `InstancedMesh` (pool 72), potenziamenti e bandierine checkpoint.
- `src/game/hazards.js`: barricate, pericoli in caduta e raffiche di vento.
- `src/game/towerBuilder.js`: blocchi torre con `core+trim` uniti e finestre `InstancedMesh`.
- `src/game/ambient.js`: stelle, sole/luna, nuvole pre-unite, uccelli, droni e striature vento con materiali condivisi.
- `src/game/biomes.js`: definizione dei biomi (`Balconi`, `Tende`, `Cantiere`, `Grattacielo`, `Stratosfera`, `Tempesta`, `Vulcano`, `Giardino`).
- `src/game/playerModel.js`: modello voxel e animazione del personaggio.
- `src/game/towerMath.js`: coordinate perimetrali (`s`, `FACE_WIDTH`, `PERIMETER`) e trasformazioni 3D.
- `src/game/pixelTextures.js`: texture procedurali su canvas (`NearestFilter`, `generateMipmaps = false`).
- `src/game/audio.js`: sintetizzatore Web Audio API (max 8 voci simultanee, dedup < 40 ms, scheduler musica con lookahead, `suspend`/`resume`).

## Costanti di fisica e camera (`src/game/Game.js`)

- `GRAVITY = -32.0`, `FIXED_DT = 1 / 120`
- `JUMP_VEL = 13.8` (altezza max ≈ 2,98 m)
- `MOVE_SPEED = 7.2`
- `CORNER_KICK_VEL = 12.8`
- `AWNING_BOUNCE_VEL = 17.8` (14,0 senza tenere premuto salta in Classico; sempre 17,8 in Un pollice)
- `FAN_BOOST_VEL = 20.5`
- `ONETHUMB_HAZARD_SCALE = 0.9`
- **Camera continua a molla smorzata**:
  - `ANGLE_ZERO = -(3 / PERIMETER) * Math.PI * 2` (`baseAngle` lineare lungo il perimetro)
  - `CAMERA_LATERAL_BIAS = 0.18`
  - `CAMERA_LOOK_AHEAD = 0.22` (proporzionale alla velocità filtrata `smoothVs`)
  - `CAMERA_SPRING_K = 8.0`, `CAMERA_Y_SPRING_K = 6.0`, `CAMERA_MAX_ANG_VEL = Math.PI` (180°/s)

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

- Il pulsante di debug **⏭ FASE** (`#debug-zone-btn` in `index.html`, `cycleDebugBiome` in `Game.js`, listener in `main.js`) **deve restare funzionante e visibile**: serve allo sviluppo e al test rapido dei biomi.
