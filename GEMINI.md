# Tower Climb — istruzioni di correzione per Gemini

Gioco platform 3D infinito (Three.js + Vite) in cui si sale una torre quadrata camminando lungo il perimetro. Il codice è in `src/` (`main.js`, `style.css`, `game/*.js`). Scritto in italiano: commenti, UI, identificatori e messaggi restano **in italiano**.

## Regole di lavoro

- **Una correzione alla volta.** Dopo ognuna esegui `npm run build` e verifica che non dia errori; poi passa alla successiva.
- Non cambiare l'aspetto generale, i colori o la struttura dei file se non serve alla correzione.
- Non inventare contenuti: solo correzioni di giocabilità e stabilità.
- Non cancellare né modificare il **pulsante di debug "⏭ FASE"** (`#debug-zone-btn` in `index.html`, `cycleDebugBiome` in `Game.js`, il listener in `main.js`): serve a chi sviluppa il gioco e **deve restare com'è**. Non aggiungere protezioni al record per quel pulsante.
- Alla fine ricostruisci `dist/` con `npm run build`.
- Alla fine di ogni punto scrivi una riga di riepilogo di cosa hai cambiato.

## Costanti di riferimento (non cambiarle senza motivo)

Gravità −32, salto 13,8 (altezza max ≈ 2,98), velocità 7,2. Dislivello tra piattaforme 1,65–2,6 (× `gravBoost` nella Stratosfera). Ogni piattaforma deve restare **sempre raggiungibile** con un salto pieno.

---

## FASE 1 — Gravi (da fare per primi)

### 1. Barricate legate alle piattaforme (`Game.js` ~riga 455, `hazards.js`)
Oggi le barricate compaiono a una quota casuale al centro di una faccia, senza guardare le piattaforme, e uccidono a contatto: possono bloccare il percorso o stare dentro una piattaforma.
- Dopo la generazione, una barricata deve essere piazzata **solo** in una posizione che non invada nessuna zona utile: nessuna piattaforma attiva a meno di 1,6 m in verticale e meno di 2,5 in `s` (distanza sul perimetro con `shortestSDiff`), e **non nella zona sopra la superficie di una piattaforma** (0–1,3 m sopra `plat.y + topOffset`).
- Se la posizione non è valida, riprova con un'altra faccia/quota (max 6 tentativi), altrimenti salta quella barricata.
- Aggiungi sempre una via libera: nello stesso `y` la barricata copre una sola faccia, quindi il giocatore deve poter aggirarla (non farla spuntare sulla faccia dove c'è la piattaforma di passaggio obbligato).
- Aggiungi un breve **avviso visivo** (lampeggio emissive per 0,6 s prima che diventi pericolosa) così non nasce già letale davanti al giocatore.

### 2. Piattaforme "blink" leggibili (`platforms.js` ~riga 463)
Oggi spariscono per ~38% del tempo con cambio di opacità secco, senza preavviso.
- Ciclo con **tre fasi**: solida (≈1,8 s) → avviso (≈0,5 s, lampeggio rapido dell'opacità ma ancora **solida**) → non solida (≈0,8 s).
- La piattaforma è solida fino alla fine dell'avviso.
- Se il giocatore è sopra e la piattaforma sta per sparire, deve avere **almeno 0,4 s di avviso** visibile.
- Non iniziare mai uno stato non solido nei 0,6 s dopo che il giocatore è atterrato (tolleranza).
- Sfasa le fasi delle piattaforme consecutive per evitare che due blink obbligatorie siano entrambe "off" nello stesso momento di passaggio.

### 3. Morte laterale dallo schermo e camera agli spigoli (`Game.js` ~riga 485 e 511)
La camera segue gli angoli con ritardo (`dt * 4.5`) e in formato 9:16 il personaggio può uscire dai lati ed essere ucciso ingiustamente.
- Rimuovi la morte per `pos.x < -1.12 || pos.x > 1.12`: resta **solo la morte per caduta** sotto lo schermo.
- Aumenta la reattività della camera agli spigoli (es. `dt * 7`) oppure limita la differenza angolare massima per frame, così il personaggio resta sempre visibile.
- Verifica visivamente (anche con `npm run dev`) correndo intorno a tutti e 4 gli spigoli in entrambe le direzioni.
- Aggiorna il messaggio di game over: "Sei caduto giù dalla torre." (non "scivolato" se non c'entra).

### 4. Colpo non letale subito (`Game.js`, `hazards.js`)
Ogni ostacolo uccide all'istante. Aggiungi **3 vite visibili** nell'HUD (icone a cuore o contatore):
- Un colpo toglie una vita, fa un piccolo rimbalzo verso l'alto (`vy = 9`), dà **1,5 s di invulnerabilità** con il personaggio che lampeggia, e un suono dedicato.
- Con 0 vite: game over "COLPITO!".
- Le vite si ripristinano a ogni nuova partita. Caduta fuori schermo = game over diretto (non toglie solo una vita).
- Aggiorna `index.html` e `style.css` per le vite, nello stile dell'HUD esistente.

### 5. Piattaforme alternative sulla faccia nascosta (`platforms.js` ~riga 105)
La camera guarda in avanti verso +s, quindi la faccia a sinistra è dietro la torre e il 50% delle piattaforme "alternative" è invisibile.
- Generale le alternative **solo sulla faccia successiva (+1)**, visibile dalla camera; oppure sulla faccia precedente solo se la camera è già ruotata.
- Per i salti all'indietro: rendi più visibile la zona a sinistra spostando leggermente l'offset della camera (`+0.34`) in funzione della direzione di movimento (`p.facing`) con interpolazione morbida, così si vede sempre la direzione verso cui si va.

---

## FASE 2 — Giocabilità

### 6. Salto da spigolo (`Game.js` ~riga 353)
Il calcio agli spigoli imposta `vy = 12.8` e **riduce** la velocità se il giocatore stava salendo più veloce (es. dopo una tenda).
- Usa `p.vy = Math.max(p.vy, CORNER_KICK_VEL)`.
- Aggiungi un **segnale visivo** nella zona dello spigolo quando il calcio è disponibile (un piccolo anello/particella sul personaggio o sullo spigolo) e disattivalo dopo l'uso. La regola del calcio resta quella di oggi.

### 7. Rimbalzi e testa (`Game.js` ~righe 376–436)
- Piattaforme **a senso unico**: si può saltare attraverso da sotto (togli il blocco `vy > 0` dello scontro con la parte inferiore) e si atterra solo scendendo. Elimina il suono `crack` della testa.
- **Aiuto sui bordi** (ledge assist): se il giocatore sale e i piedi sono entro 0,3 m sotto la superficie di una piattaforma e c'è sovrapposizione orizzontale vicina al bordo, spingilo sopra senza fermarlo. Se resta una collisione laterale con una piattaforma subito sopra, non bloccare il movimento orizzontale.
- Le tende devono rimbalzare più in alto se si **tiene premuto** salta (17,8) e meno se non lo si tiene (14,0), così l'altezza si controlla. Le ventole restano fisse a 20,5.

### 8. Salto variabile utile (`Game.js` ~riga 365)
Oggi il salto più corto arriva a ~1,7 m, quasi uguale al pieno.
- Riduci il taglio: quando si rilascia, `vy` va al massimo a 3 con un decremento maggiore, in modo che il salto corto sia ≈1,0 m e il pieno ≈2,98 m.
- Verifica che **tutte le piattaforme restino raggiungibili con salto pieno** e che il salto corto permetta di scendere su una piattaforma poco sotto.

### 9. Piattaforme fragili, blink e mobili senza combinazioni impossibili (`platforms.js` ~riga 53)
- Non generare due piattaforme "a rischio" (`fragile_awning`, `blink`, `moving`) di fila nel percorso principale: dopo una di queste la successiva deve essere `balcony`/`awning` stabile.
- Fai in modo che il dislivello dopo una `awning`/`fan` non superi la distanza che il rimbalzo permette di coprire, e che sopra la tenda non ci sia un'altra piattaforma a meno di 5,5 m nella stessa zona `s` (±1,6), per non sbatterci contro.
- Usa un generatore con **seed** (es. `mulberry32`) al posto di `Math.random()` per le piattaforme, così le partite sono riproducibili in debug. Un nuovo seed a ogni partita.

### 10. Vento leggibile (`hazards.js` ~riga 186)
- **Preavviso di 1,2 s** prima della raffica (badge "VENTO IN ARRIVO →" nell'HUD, suono breve) e solo poi inizia la spinta.
- Durante la spinta il giocatore fermo **non** deve scivolare via dalla piattaforma: applica il vento solo quando è in aria o in movimento, oppure riducilo a 1,0 quando è a terra.
- Su ghiaccio il vento va sommato prima dell'inerzia.
- Aggiungi un suono di raffica.

### 11. Pericoli telegrafati meglio (`hazards.js`, `style.css`)
- Sposta l'anello di avviso dei pericoli in caduta in modo che non finisca sotto il banner di zona (`top: 76px`): metti il banner in alto più compatto o sposta l'anello più in basso (es. `cameraY + 5.0`) e mostralo anche con un'icona a bordo schermo.
- Aggiungi un suono d'allarme breve quando compare un avviso.
- Tieni le nuvole **fuori dalla linea di vista**: spawna le nuvole e gli uccelli a raggio ≥ 24 (dietro la torre) oppure a quota ≥ `cameraY + 7`; riduci l'opacità a 0,45.

### 12. Difficoltà progressiva (`platforms.js`, `hazards.js`, `biomes.js`)
- Dopo i 220 m la difficoltà deve **continuare a crescere** lentamente fino a 500 m: larghezza minima 1,3, più barricate (intervallo da 13–21 a 9–15), pericoli in caduta più frequenti (min 1,6 s), vento più forte (max 3,0).
- Inizio meno monotono: nel primo bioma introduci le piattaforme mobili dai 15 m e un primo pericolo in caduta lento ai 25 m.

### 13. Biomi coerenti (`Game.js`)
La gravità usa la quota attuale (`p.y`), mentre grafica, vento e banner usano `maxHeight`. Usa la stessa fonte per tutto (la quota attuale `p.y`), tranne il record che resta `maxHeight`. Non rimostrare il banner se si ricade in un bioma già visitato.

---

## FASE 3 — Stabilità, input e prestazioni

### 14. Input e pausa (`Game.js`, `main.js`)
- Su `window.blur` e `document.visibilitychange` azzera `input.left/right/jumpHeld`.
- Aggiungi la **pausa** con `Esc` e `P` (stato `'paused'`, overlay "PAUSA", tasto Riprendi). Pausa automatica quando la finestra perde il focus durante la partita.
- Evita il doppio avvio: se l'evento `keydown` Invio arriva con il focus sul pulsante, ignoralo. Dopo il game over, ignora Invio/Spazio per **0,6 s** per evitare riavvii accidentali.
- Salva anche lo stato mute in `localStorage`.

### 15. Touch (`Game.js`, `style.css`)
- Permetti di cambiare direzione senza sollevare il dito: usa un'area unica per ◀ ▶ con `pointermove` e `setPointerCapture` sul contenitore, e assegna sinistra/destra in base alla posizione orizzontale.
- Distanzia i pulsanti (gap 16 px) e ingrandiscili a 72 px.
- Aggiungi `navigator.vibrate(15)` ai salti e `navigator.vibrate(40)` ai colpi dove disponibile.

### 16. Feedback (`audio.js`, `Game.js`)
- Suono di **atterraggio** (breve, basso) e polvere/squash.
- Piccola animazione di morte (0,6 s: il personaggio cade o gira) prima dell'overlay di game over.
- Suoni distinti: `crack` solo per le tende fragili; nuovo suono per colpo, vento, avviso pericolo.

### 17. Luci e ombre (`Game.js` `updateCamera`)
La luce direzionale sale con la camera ma il suo bersaglio resta in `(0,0,0)`, e il frustum delle ombre è quello predefinito.
- Imposta `dirLight.target.position.set(0, cameraY, 0)`, aggiungi `scene.add(dirLight.target)` e aggiorna `target.updateMatrixWorld()`.
- Configura `dirLight.shadow.camera` (left/right/top/bottom ≈ ±14, near 1, far 60) e `shadow.bias`.
- Verifica che il personaggio e le piattaforme proiettino ombre leggibili a 0, 100 e 250 m.

### 18. Memoria e prestazioni (`platforms.js`, `towerBuilder.js`, `hazards.js`, `ambient.js`)
- **Libera le risorse** quando si rimuove un oggetto dalla scena: `geometry.dispose()`, `material.dispose()` (le texture condivise in cache **no**). Fallo per piattaforme, blocchi della torre, pericoli, nuvole, uccelli, droni, striature del vento e anelli di avviso.
- Condividi geometrie e materiali uguali (una `BoxGeometry` e un materiale per tipo di piattaforma/finestra, con cache) invece di ricrearli a ogni spawn. Nei blocchi della torre usa `InstancedMesh` o una geometria unica per le 16 finestre.
- Evita le allocazioni a ogni frame: riusa `THREE.Color` e `THREE.Vector3` (`applyBiomeVisuals`, `checkOffScreenDeath`); aggiorna lo sfondo CSS solo se il colore cambia in modo apprezzabile.
- Verifica nel pannello prestazioni che `renderer.info.memory` (geometries/textures) non cresca oltre i primi minuti di gioco.

### 19. Pulizia progetto
- Compila `package.json` (descrizione, nome del gioco, rimuovi `main`).
- Aggiungi un `CLAUDE.md` breve con: come avviare (`npm run dev`), costruire (`npm run build`), struttura dei file, costanti di fisica e la regola "il pulsante di debug resta".
- Nota nel `README` o nel `CLAUDE.md` che `dist/` è generata e va ricostruita.

---

## Test manuale finale (da eseguire e riportare l'esito)

1. Partenza da 0 m: giocare almeno 60 m senza morti ingiuste, in portrait e landscape.
2. Correre tutti e 4 gli spigoli in entrambe le direzioni: personaggio sempre visibile.
3. Con il pulsante FASE: provare ogni bioma (40, 90, 150, 220 m) e verificare piattaforme, ostacoli, vento, gravità.
4. Bloccare la finestra a metà salto: il personaggio non deve continuare a correre.
5. Touch (emulazione mobile): cambio direzione fluido senza sollevare il dito.
6. Dieci minuti di gioco: memoria stabile.
7. `npm run build` senza errori.

Riporta in modo onesto cosa funziona, cosa no, e cosa non hai potuto verificare.
