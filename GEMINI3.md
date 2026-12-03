# Tower Climb — Fase 3: ultime correzioni + modalità "Un pollice"

Leggi prima `GEMINI.md` (regole di lavoro) e `CLAUDE.md`. Valgono le stesse regole: italiano ovunque, **una modifica alla volta**, `npm run build` dopo ognuna, e **il pulsante di debug "⏭ FASE" resta com'è**. `GEMINI2.md` (progressione, monete, ecc.) viene **dopo** questo file.

Questo file ha due parti:
- **PARTE 1** — correzioni rimaste dalla verifica di `GEMINI.md`. Da fare per prime.
- **PARTE 2** — modalità di controllo "Un pollice" (salto automatico + trascinamento), da tenere accanto a quella "Classico".

---

## PARTE 1 — Correzioni rimaste

### 1.1 Avviso delle barricate (`hazards.js`, `Game.js`)
Oggi `warnTime: 0.6` parte nel momento dello spawn, ~28 m sopra il giocatore e fuori schermo: quando la barricata arriva in vista è già pericolosa e non lampeggia più.
- La barricata nasce **inattiva e semitrasparente** (nessuna collisione).
- L'avviso (lampeggio emissive + piccolo suono `hazardWarn`) parte solo quando il giocatore è a **meno di 9 m sotto** la barricata (`h.y - player.y < 9`) e dura 0,8 s; poi diventa solida e pericolosa.
- Se il giocatore la supera senza che sia mai stata attivata (es. razzo, caduta), resta innocua.
- Verifica che il lampeggio sia visibile a schermo (non fuori inquadratura) e che nessuna barricata sia mai letale senza aver lampeggiato prima.
- Le piattaforme **mobili** oscillano: nella validazione della posizione (`isBarricadePosValid`) considera la loro escursione (`baseS ± range`), non solo la `s` attuale.

### 1.2 Piattaforme a senso unico (`Game.js` righe ~589–605)
Il punto 7 di `GEMINI.md` non è stato fatto: da sotto si sbatte ancora la testa.
- **Elimina** il blocco di collisione con la parte inferiore (`if (p.vy > 0) { ... platBottom ... }`). Si può salire attraverso qualsiasi piattaforma e si atterra solo scendendo (`vy <= 0`).
- Mantieni la collisione laterale e l'aiuto sui bordi già presenti.
- Dopo la modifica controlla che:
  - non si possa atterrare su una piattaforma salendo (solo in discesa);
  - le tende non facciano più "sbattere" il rimbalzo contro le piattaforme sopra;
  - la regola "nessuna piattaforma sopra una tenda entro 5,5 m" in `platforms.js` resti (serve ancora a non far atterrare subito il giocatore su qualcosa che non ha scelto), ma puoi allentarla a ±1,2.

### 1.3 Memoria: nuvole, uccelli, droni (`ambient.js`)
Nuvole, uccelli e droni vengono tolti dalla scena (`scene.remove`, righe ~70 e ~260) senza liberare le risorse.
- Condividi **una geometria per tipo** (nuvola, ala, drone) e pochi materiali in cache; non crearne di nuovi a ogni spawn.
- Se resta un materiale per istanza, chiama `dispose()` alla rimozione.
- Fai lo stesso per le meshes di polvere (`Game.js` `spawnLandingDust`): usano già geometria/materiale condivisi, ok, ma verifica che non vengano ricreati.
- Aggiungi una voce di debug (solo con `?debug=1`) che stampa `renderer.info.memory` e `renderer.info.render.calls` ogni 5 s, e verifica che dopo 5 minuti di gioco non crescano.

### 1.4 Camera che oscilla al cambio direzione (`Game.js` `updateCamera`)
L'offset della camera cambia segno (`0.34 * facing`) a ogni cambio di direzione: con scivolate rapide sinistra/destra la camera può oscillare.
- Cambia il lato dell'offset **solo se la nuova direzione dura da almeno 0,3 s** (isteresi), altrimenti mantieni l'offset precedente.
- Riduci la velocità di interpolazione dell'offset (`dt * 2.5`) e tienila più lenta di quella dell'angolo.
- Prova a scivolare rapidamente a destra e a sinistra per 10 secondi: la camera deve restare stabile e il personaggio sempre ben visibile.

### 1.5 HUD senza sovrapposizioni (`style.css`, `index.html`)
Il banner di zona (`top: 66px`), il badge del vento (`top: 72px`) e il badge pericolo in caduta (`top: 108px`) possono sovrapporsi tra loro e all'anello di avviso.
- Metti i badge in una **colonna unica** sotto l'HUD, con spaziatura fissa, uno sotto l'altro (se più d'uno è visibile non si coprono).
- Il banner di zona deve restare compatto (max 3 s) e non coprire la zona centrale dello schermo.
- Controlla su 360×640, 390×844 e 412×915 (emulazione Chrome): nessuna sovrapposizione, nessun elemento sotto la notch (`env(safe-area-inset-top)`).

### 1.6 Pulsante di pausa su telefono (`index.html`, `main.js`, `Game.js`)
Oggi la pausa esiste solo con Esc/P e quando la finestra perde il focus: sul telefono non c'è modo di mettere in pausa.
- Aggiungi un pulsante **⏸** nell'HUD (accanto al mute), con area di tocco di almeno 40×40 px, che chiama `pause()`.
- Nella schermata di pausa: **Riprendi**, **Ricomincia**, **Mute**.
- Dopo la ripresa, **conto alla rovescia 3-2-1** (1 secondo ciascuno) prima di rimettere la fisica in moto, così non si cade subito.

### 1.7 Dimensione del pacchetto
La build segnala un file JavaScript da ~591 kB (≈149 kB compressi).
- Importa da `three` solo ciò che serve (`import { Scene, ... } from 'three'`) invece di `import * as THREE`, se riduce la dimensione; misura prima e dopo.
- Se il guadagno è piccolo, lascia stare e riportalo. Non spendere ore su questo.

### 1.8 Piccole verifiche finali
- La difficoltà iniziale: giocando da 0 a 40 m, il giocatore nuovo deve poter fare almeno 40 m al primo-secondo tentativo senza colpi ingiusti. Se serve, allarga ancora le piattaforme nei primi 40 m.
- Il messaggio di game over per caduta deve restare "Sei caduto giù dalla torre." (nessuna morte laterale: già tolta).
- Aggiorna `CLAUDE.md` con tutto ciò che cambia.

---

## PARTE 2 — Modalità "Un pollice" (salto automatico + trascinamento)

### Obiettivo
Giocare con **una sola mano e un solo dito**: il personaggio salta da solo a ogni atterraggio e si guida **trascinando il dito sinistra/destra** ovunque sullo schermo. È la modalità **predefinita su telefono**. La modalità attuale resta come **"Classico"** (pulsanti ◀ ▶ e SALTA), scelta dalle impostazioni e dalla schermata iniziale. Il gioco ricorda la scelta in `localStorage` (`tower_control_mode`: `"onethumb"` o `"classic"`; predefinito `"onethumb"` se il dispositivo è touch, `"classic"` altrimenti).

Nessuna regola di base della fisica cambia: gravità, velocità e salto restano quelli di `CLAUDE.md`.

### 2.1 Controllo relativo con il dito (`Game.js`)
- Su tutto il canvas (non solo sui pulsanti): `pointerdown` ancora il punto di partenza; lo spostamento orizzontale rispetto a quel punto decide la direzione e la velocità.
  - **Zona morta** di 6 px (nessun movimento).
  - La velocità cresce con lo spostamento fino a **piena a 40 px** (`vs = MOVE_SPEED * clamp(dx / 40, -1, 1)`), con una leggera curva (esponente 1,2) per la precisione fine.
  - Se il dito si ferma ma resta premuto, il personaggio **si ferma**: la direzione dipende dallo spostamento dal punto di ancoraggio, non dalla velocità del dito.
  - **Riancoraggio morbido:** se il dito va oltre 80 px dal punto di partenza, sposta l'ancoraggio di conseguenza (così non si finisce fuori schermo con il pollice).
- Un solo dito alla volta (`pointerId` attivo); gli altri tocchi sono ignorati, tranne il tocco per il calcio da spigolo (2.3).
- Solo in modalità "Un pollice" i pulsanti ◀ ▶ SALTA sono **nascosti**. Resta visibile un piccolo indicatore (cerchietto + freccia) vicino al dito che mostra direzione e intensità.
- `touch-action: none` sul canvas e sull'overlay; nessuno scroll né zoom.
- Mantieni il supporto tastiera (frecce/A-D) anche in questa modalità per i test sul computer, con salto automatico attivo.

### 2.2 Salto automatico (`Game.js` `updatePhysics`)
- Quando il giocatore **atterra** su una piattaforma normale (balcone, tenda fragile, mobile, ghiaccio, blink, angolo), salta **subito** con `JUMP_VEL` (salto pieno, `isBoosted = false`), con la stessa animazione e lo stesso suono di oggi.
- Tende e ventole non cambiano: rimbalzano da sole come adesso (con la tenda sempre a 17,8, perché non c'è più "tieni premuto").
- Il salto automatico parte **un frame dopo l'atterraggio** (non a metà del frame stesso, per evitare che salti due volte): usa `jumpBuffer`.
- Il **salto variabile** non serve più in questa modalità: ignora `jumpHeld` (salto sempre pieno).
- Controlla che con salto automatico **ogni piattaforma resti raggiungibile**: i dislivelli massimi (2,6 m, o più in bassa gravità) sono tutti sotto 2,98 m, quindi sì. Verifica anche la Stratosfera.
- All'avvio della partita il personaggio parte dal balcone iniziale e salta da solo dopo 0,4 s.

### 2.3 Calcio da spigolo senza pulsante
Senza il pulsante SALTA serve un altro modo:
- **Automatico "assistito":** se il giocatore è in aria, entro 0,8 m da uno spigolo, sta **scendendo** (`vy < 0`) e sta **ancora premendo** nella direzione dello spigolo, il calcio scatta da solo **una volta per atterraggio**, con anello azzurro, suono e vibrazione come oggi. In questo modo si riesce a "rimbalzare sugli spigoli" senza alcun pulsante.
- **In alternativa (da offrire nelle impostazioni):** tocco rapido con un secondo dito = calcio. Non è obbligatorio.
- Scegli la prima soluzione come predefinita e verifica che **non scatti per sbaglio** (la direzione deve coincidere con il movimento verso lo spigolo e il calcio deve valere solo se il giocatore sta scendendo sotto la piattaforma successiva, non quando sale).

### 2.4 Ribilanciamento: ciò che il salto automatico cambia
Ora il giocatore **non sta mai fermo**. Va compensato, altrimenti alcune meccaniche perdono senso:

1. **Tende fragili:** il tempo di rottura (0,32 s) non fa più paura, perché si salta subito. Falle rompere **0,15 s dopo l'atterraggio** e rendile **visivamente più scure/rotte**: restano utili come "piattaforma usa e getta" che impedisce di tornare indietro. Non serve altro.
2. **Ghiaccio:** oggi l'inerzia vale solo a terra, quindi con il salto automatico non si sente più. Nel bioma ghiaccio applica l'**inerzia anche in aria** (`vs` si avvicina al valore voluto con `dt * 3.6` anche quando `!grounded`), solo in questa modalità e solo quando la piattaforma d'atterraggio precedente era `ice_glass` o si è nel bioma Grattacielo/Stratosfera. Controlla che sia giocabile.
3. **Piattaforme a intermittenza (blink):** la tolleranza dopo l'atterraggio (0,6 s) non serve più perché si salta subito; mantieni solo l'avviso lampeggiante prima di sparire. Controlla che ci sia sempre una piattaforma solida raggiungibile.
4. **Barricate e pericoli in caduta:** non si può più aspettare né saltare più basso. Aumenta l'avviso (punto 1.1) e allarga la zona sicura di ±0,3 m. **Non** aumentare il numero di pericoli per compensare: già con il salto automatico il gioco è più impegnativo.
5. **Vento:** vale come sempre; in aria spinge ancora e ora il personaggio è quasi sempre in aria, quindi **riduci la spinta del 30%** (2,1 → ~1,5; con lateDiff fino a ~2,1).
6. **Momenti di calma:** il giocatore non si ferma mai, quindi inserisci **ogni 25–35 m** una **piattaforma di riposo larga** (larghezza 4,5, tipo balcone, senza pericoli nei 6 m attorno) dove il salto automatico è **sospeso per 1 s** (il personaggio riprende fiato, ricarica una piccola barra di "energia" cosmetica) e poi riprende. Il giocatore può anche fermarsi finché tiene il dito fermo, per poi ripartire con un nuovo trascinamento. Valuta se è meglio così o con una pausa breve automatica; scegli la più semplice e riporta la decisione.
7. **Faccia nascosta e camera:** con il salto automatico non si guarda con calma avanti. Mantieni la camera orientata nella direzione di movimento (con l'isteresi del punto 1.4) e controlla che ci siano sempre visibili almeno **3 piattaforme sopra** il giocatore.
8. **Velocità di crescita della difficoltà:** gioca 0–100 m in modalità "Un pollice". Se risulta più difficile del Classico, riduci di un 10% la frequenza di pericoli e barricate **solo** in questa modalità (costante `ONETHUMB_HAZARD_SCALE = 0.9`).

### 2.5 Interfaccia
- Alla schermata iniziale: due pulsanti chiari **"UN POLLICE"** (predefinito su telefono) e **"CLASSICO"**, con una riga di spiegazione ciascuno; la scelta resta salvata.
- Il **tutorial** del primo avvio (vedi `GEMINI2.md`, punto D2) cambia con la modalità: in "Un pollice" mostra "Trascina il dito a destra e sinistra per muoverti" con una piccola animazione della mano, senza pulsanti.
- Nelle impostazioni: cambio modalità, soglia di sensibilità del trascinamento (3 livelli), calcio da spigolo (Auto / Secondo dito / Spento).
- I record sono **separati per modalità** (`tower_climb_best_m` per Classico, `tower_climb_best_m_onethumb` per Un pollice) e il riepilogo di fine partita indica quale modalità si è giocata.

### 2.6 Test della modalità "Un pollice" (obbligatori)
1. Emulazione mobile (Chrome DevTools, touch): 0–60 m senza usare altro che il trascinamento.
2. Salto automatico: nessun doppio salto, nessun salto saltato, nessun comportamento strano sulle piattaforme mobili, a ghiaccio, a intermittenza e sulle tende.
3. Il calcio da spigolo scatta solo quando deve; mai per errore.
4. Nel bioma 90–150 (vento): il personaggio resta controllabile.
5. Con il pulsante FASE: provare tutti i biomi in "Un pollice", compresa la bassa gravità della Stratosfera.
6. Passaggio da "Un pollice" a "Classico" e viceversa durante la partita (dalle impostazioni, in pausa): nessun input bloccato.
7. 10 minuti di gioco: memoria stabile, nessun rallentamento.
8. `npm run build` senza errori; `CLAUDE.md` aggiornato con la nuova modalità e le nuove costanti.

---

## Consegna

Per ogni punto: cosa hai fatto, come l'hai verificato (comando o prova), cosa **non** hai potuto verificare (ad esempio "non provato su telefono reale"). Segnala onestamente ciò che non funziona. Se una scelta di design è dubbia (es. punto 2.4.6, piattaforme di riposo), spiega in due righe cosa hai scelto e perché.
