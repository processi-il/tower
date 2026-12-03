# Tower Climb

Gioco platform 3D infinito (Three.js + Vite) in cui il giocatore sale lungo il perimetro di una torre quadrata attraverso 5 biomi.

## Comandi

- Avvio in sviluppo: `npm run dev`
- Build di produzione: `npm run build`
- Nota: la cartella `dist/` è generata dal build e va ricostruita con `npm run build` dopo ogni modifica.

## Struttura dei file

- `index.html`: layout pagina, HUD, overlay menu/game-over/pausa e controlli touch.
- `src/main.js`: bootstrap dell'app, riferimenti DOM e persistenza stato audio (`localStorage`).
- `src/style.css`: stili HUD, banner, overlay e pulsanti touch.
- `src/game/Game.js`: loop principale, fisica, camera, input, vite, pausa e luci.
- `src/game/platforms.js`: generazione procedurale con seed (`mulberry32`), tipi di piattaforma e aggiornamento.
- `src/game/hazards.js`: barricate, pericoli in caduta e raffiche di vento.
- `src/game/towerBuilder.js`: blocchi della torre con finestre `InstancedMesh` e cache materiali.
- `src/game/ambient.js`: stelle, sole/luna, nuvole, uccelli, droni e striature del vento.
- `src/game/biomes.js`: definizione dei 5 biomi (`Balconi`, `Tende`, `Cantiere`, `Grattacielo`, `Stratosfera`).
- `src/game/playerModel.js`: modello voxel e animazione del personaggio.
- `src/game/towerMath.js`: coordinate perimetrali (`s`, `FACE_WIDTH`, `PERIMETER`) e trasformazioni 3D.
- `src/game/pixelTextures.js`: texture procedurali su canvas.
- `src/game/audio.js`: sintetizzatore Web Audio API per gli effetti sonori.

## Costanti di fisica e controllo (`src/game/Game.js`)

- `GRAVITY = -32.0`
- `JUMP_VEL = 13.8` (altezza max ≈ 2,98 m)
- `MOVE_SPEED = 7.2`
- `CORNER_KICK_VEL = 12.8`
- `AWNING_BOUNCE_VEL = 17.8` (14,0 senza tenere premuto salta in Classico; sempre 17,8 in Un pollice)
- `FAN_BOOST_VEL = 20.5`
- `ONETHUMB_HAZARD_SCALE = 0.9` (riduzione del 10% frequenza pericoli/barricate in modalità Un pollice)

## Modalità di controllo

- **Un pollice (`onethumb`, predefinita su touch)**: salto automatico a ogni atterraggio (0,4 s all'avvio, sospeso 1 s sulle piattaforme di riposo ogni 25–35 m), trascinamento relativo sul canvas (zona morta 6 px, max 40 px medio, riancoraggio oltre 80 px), calcio da spigolo automatico assistito (o secondo dito / spento dalle impostazioni). Record salvato in `tower_climb_best_m_onethumb`.
- **Classico (`classic`, predefinita su desktop)**: pulsanti ◀ ▶ / SALTA o tastiera con salto variabile. Record salvato in `tower_climb_best_m`.
- Flag debug memoria: aggiungere `?debug=1` all'URL per loggare `renderer.info.memory` e `drawCalls` ogni 5 s.

## Regola importante

- Il pulsante di debug **⏭ FASE** (`#debug-zone-btn` in `index.html`, `cycleDebugBiome` in `Game.js`, listener in `main.js`) **deve restare com'è**: serve allo sviluppo e al test rapido dei biomi.
