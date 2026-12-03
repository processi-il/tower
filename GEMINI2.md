# Tower Climb — Fase 2: farlo diventare un gioco che crea dipendenza

Leggi prima `GEMINI.md` (regole di lavoro, costanti di fisica, **il pulsante di debug "⏭ FASE" resta com'è**). Le correzioni di giocabilità sono già state fatte. Ora il gioco "funziona": questo documento lo rende **coinvolgente, rigiocabile e condivisibile**, pensato per sessioni brevi da telefono (30–90 secondi per partita, "ancora una!").

## Principi (rispettali in ogni punto)

1. **Partita → riprova in meno di 1 secondo.** Nessun menu in mezzo: dopo il game over un tocco e si riparte.
2. **Ogni partita deve dare qualcosa**, anche una brutta: monete, progresso, uno sblocco più vicino.
3. **Sempre un obiettivo vicino:** "ti mancano 12 m per battere il record", "ancora 80 monete per la skin".
4. **Il feedback fa il gioco ("game feel"):** ogni azione ha suono, movimento e piccola esplosione di effetti.
5. **Niente dark pattern aggressivi:** niente pubblicità a schermo intero a metà partita, niente timer punitivi, niente acquisti obbligatori. Il gioco deve restare onesto.
6. **Niente dati personali:** tutto in `localStorage`; nessun invio a server senza conferma di Federico (vedi sezione Classifica).
7. Si lavora **una funzione alla volta**; dopo ognuna `npm run build` e prova su emulazione mobile. Testo e UI in italiano.
8. Dati di test inventati. Non inventare contenuti "reali" (nomi di giocatori, classifiche finte).

Ordine consigliato: Blocchi **A → B → C → D → E**. Ogni blocco è utile da solo.

---

## BLOCCO A — "Game feel" (si nota subito, costa poco)

### A1. Effetti al salto, all'atterraggio e ai rimbalzi
- Sistema di **particelle** leggero (piccoli cubi, riutilizzati con un pool da ~120 elementi, nessuna allocazione a runtime): polvere all'atterraggio, scintille al calcio da spigolo, cerchi di vento al rimbalzo su tenda/ventola, frammenti quando la tenda fragile si rompe.
- **Strisce di velocità** dietro il personaggio durante un rimbalzo potente.
- Piccolo **screen shake** (0,15 s) agli atterraggi dopo una caduta lunga, ai colpi e alle rotture; intensità regolabile (vedi accessibilità).
- Breve **hit-stop** (40 ms di fermo) quando si perde una vita.
- **Ombra a terra** del personaggio sulla piattaforma sottostante (un cerchio scuro proiettato con raycast verticale), fondamentale per capire dove si atterra.

### A2. Sensazione di velocità e altezza
- Il campo visivo (FOV) aumenta leggermente (48 → 54) durante i rimbalzi forti e torna normale in 0,4 s.
- Il fondale cambia con la quota: nuvole più rapide, stelle più visibili, linee di velocità ai bordi sopra i 150 m.

### A3. Audio che crea ritmo
- Aggiungi una **musica di sottofondo generata con WebAudio** (loop di 16 battute, arpeggio + basso + percussione semplice), diversa per ogni bioma, che accelera di un 5–8% ogni 50 m e ha un filtro che si "apre" salendo. Volume separato dagli effetti, disattivabile.
- **Combo musicale:** ogni atterraggio perfetto (vedi B1) alza di un semitono una nota-bonus ("ding" ascendente), fino a una scala completa.
- Jingle breve all'entrata in un nuovo bioma e al nuovo record.
- Mute e volume musica/effetti separati nelle impostazioni (E3).

---

## BLOCCO B — Il "ciclo" del gioco (il motivo per cui si riprova)

### B1. Combo e atterraggi perfetti (cuore della "dipendenza")
- **Atterraggio perfetto:** si atterra entro 0,35 m dal centro della piattaforma → +1 combo, effetto luminoso, "ding" crescente, moltiplicatore sul punteggio.
- **Salti concatenati senza fermarsi** (meno di 0,25 s a terra tra un atterraggio e il salto successivo) mantengono la combo; fermarsi troppo, cadere o prendere un colpo la azzera.
- Il **punteggio** non è più solo l'altezza: `punteggio = metri × 10 + bonus combo + monete`. Mostra l'altezza come "metri" e il punteggio totale come numero grande a fine partita. Il record viene salvato per entrambi.
- Contatore combo in HUD (scritta "×7" grande che pulsa); a 5/10/20 combo scatta una piccola animazione e un suono speciale.

### B2. Monete e oggetti da raccogliere
- Generazione deterministica (stesso `seed` delle piattaforme): **monete** a mezz'aria lungo le traiettorie di salto, a gruppi da 3–5 sul percorso suggerito, qualcuna in posizione rischiosa (vicino a un pericolo) per premiare il coraggio.
- **Potenziamenti temporanei** (rari, ogni ~60 m, con colore e icona chiari):
  - 🧲 **Magnete** (8 s): attira le monete vicine.
  - 🛡️ **Scudo**: assorbe un colpo senza perdere vita.
  - 🚀 **Razzo** (3 s): sale da solo di ~25 m, invulnerabile, poi ti lascia su una piattaforma sicura.
  - ⏱️ **Rallentatore** (5 s): pericoli e piattaforme mobili al 60% di velocità.
  - ❤️ **Cuore**: +1 vita (massimo 3, 4 con potenziamento permanente).
- Le monete raccolte nella partita si sommano al **portafoglio** persistente (`localStorage`).
- Evita il "pay to win": tutto si può sbloccare giocando.

### B3. Checkpoint e seconda chance
- Ogni **50 m** compare una piattaforma-checkpoint (bandierina). Con 0 vite, il gioco offre **una sola volta per partita** un "Continua da ultimo checkpoint" con 3 secondi di conto alla rovescia, che costa un certo numero di monete (es. 100) **oppure** un'opzione "Continua guardando una pubblicità" **solo se Federico decide in seguito di aggiungerla** (non implementarla ora, lascia solo il pulsante nascosto dietro una costante `ADS_ENABLED = false`).
- La partita ripartita dal checkpoint conserva punteggio e monete ma azzera la combo.

### B4. Missioni giornaliere e di sessione
- 3 **missioni** attive alla volta, generate a seme dalla data (stesse per tutti i giocatori nello stesso giorno), esempi: "Raggiungi 100 m", "Fai 15 atterraggi perfetti di fila", "Raccogli 40 monete in una partita", "Usa 3 calci da spigolo", "Non farti colpire fino a 60 m".
- Completarne una dà monete e riempie una **barra di progresso verso un baule** giornaliero (premio a sorpresa: monete, skin temporanea, potenziamento).
- Missioni nuove ogni giorno a mezzanotte (ora locale); mostra "nuove missioni tra 4 h 12 m".
- **Serie giornaliera (streak):** giocare ogni giorno dà un bonus crescente (monete, fino al 7° giorno), con avviso chiaro e senza punire chi salta un giorno (la serie si riduce, non si azzera di colpo).

### B5. Sfida giornaliera (stesso seme per tutti)
- Modalità "Sfida del giorno": il seme della generazione è derivato dalla data, quindi la torre è identica per tutti. Un solo tentativo "ufficiale" al giorno (poi si può rigiocare per allenamento senza ricompensa).
- Salva il miglior risultato del giorno e confrontalo con quello di ieri.
- Questa modalità è la base per condividere e confrontare con gli amici anche senza server.

---

## BLOCCO C — Progressione e collezione (il motivo per tornare domani)

### C1. Personaggi e skin
- Il gioco ha già un personaggio voxel articolato (`playerModel.js`). Crea **8–12 skin** cambiando i colori e gli accessori (cappello, zaino, scia, occhiali): pompiere, astronauta, ninja, robot, fantasma, cuoco, ecc.
- Ogni skin ha un modo di sbloccarla (monete, missioni, altezza raggiunta, serie giornaliera) mostrato con una barra di avanzamento nel negozio. **Niente skin con contenuti di marchi o personaggi esistenti:** tutto originale.
- Schermata **"Armadio"** con anteprima 3D che ruota.

### C2. Scie e effetti equipaggiabili
- 5–6 **scie** (arcobaleno, scintille, fumo, neon) e 3–4 **effetti di atterraggio**; sbloccabili con monete o traguardi.

### C3. Potenziamenti permanenti (leggeri)
- Negozio con 4 miglioramenti a livelli (3–5 livelli ciascuno): durata magnete, probabilità del cuore, monete +10%, durata scudo. Il prezzo cresce progressivamente. Devono dare **piccoli vantaggi**, mai cambiare la difficoltà di base né bloccare il progresso di chi non compra.

### C4. Traguardi (achievement)
- 20–30 traguardi con tre livelli (bronzo/argento/oro): metri totali, partite giocate, combo massima, monete raccolte, biomi visitati, partite senza colpi, ecc. Notifica in alto (toast) quando si completa, premio in monete.
- Pagina "Traguardi" con barra di avanzamento per ognuno, ordinati per vicinanza al completamento.

### C5. Nuovi biomi e contenuto che cresce
- Oltre i 220 m aggiungi **2 biomi nuovi** (es. "Nuvole di tempesta" con fulmini telegrafati; "Cuore del vulcano" con lava che sale lentamente dal basso come pressione costante) e un bioma **bonus** raro (il "Giardino Segreto": nessun pericolo, solo monete a pioggia, 20 s) che compare a sorpresa.
- **Lava/acqua che sale** (opzionale, su un bioma o come modalità): crea una pressione ad avanzare e riduce le soste, tipica dei giochi più avvincenti di questo genere.
- **Boss/ostacolo gigante** ogni 100 m (es. gru che oscilla, un gabbiano gigante che attraversa): breve evento da superare, non un nemico da combattere.

### C6. Modalità extra
- **Modalità "Morte improvvisa":** una sola vita, punteggio ×2.
- **Modalità "Zen":** niente pericoli né vite, ma solo piattaforme e monete (rilassante, ottima per il pubblico occasionale).
- Si scelgono dalla schermata iniziale; i record sono separati per modalità.

---

## BLOCCO D — Interfaccia e primo impatto (conversione dei nuovi giocatori)

### D1. Schermata iniziale e menu
- Il personaggio **salta in loop** nella schermata iniziale, con la torre che gira in sottofondo. Un solo grande pulsante **GIOCA** (il comando di avvio resta sul tocco/Invio), con sotto: monete, missioni (con puntino se ci sono premi da ritirare), armadio, sfida del giorno, impostazioni.
- Dopo il game over: **riepilogo veloce** (punteggio, metri, monete guadagnate, combo massima, avanzamento missione) con grande pulsante **RIPROVA** e un secondo pulsante "Condividi". Il numero "mancano X m al record" deve essere ben visibile.
- Animazioni di entrata/uscita brevi (150–250 ms) per i pannelli; nessuna schermata deve bloccare più di un tocco.

### D2. Tutorial interattivo (primi 30 secondi)
- Al primo avvio: **tutorial guidato dentro il gioco** (non un blocco di testo): "Premi ◀ ▶ per muoverti", poi "Salta!", poi "Vicino a uno spigolo, salta ancora per il calcio!". Si salta con un tocco e non si ripete più. Salva il flag in `localStorage`.
- Mostra una piccola **icona di aiuto** per rivederlo.

### D3. Impostazioni
- Volume musica, volume effetti, vibrazione on/off, **riduzione degli effetti** (niente screen shake né flash: accessibilità e batteria), sensibilità dei controlli, **cambio posizione dei pulsanti** (mancini), qualità grafica (Bassa/Media/Alta: ombre, particelle, numero di nuvole).
- Salva tutto in `localStorage`. Rispetta `prefers-reduced-motion`.

### D4. Qualità della grafica per il telefono
- Rileva le prestazioni: se gli FPS medi scendono sotto 45 per 3 secondi, abbassa automaticamente la qualità (ombre off, meno particelle, `pixelRatio` più basso) e ricordalo.
- Verifica **notch/safe area**, modalità verticale bloccata (non cambiare orientamento a metà partita), niente zoom accidentale, nessuno scroll elastico della pagina (`overscroll-behavior: none`).
- Obiettivo: **60 FPS su un telefono di fascia media**, caricamento iniziale sotto i 3 secondi (controlla la dimensione del bundle: Three.js completo è pesante, importa solo ciò che serve se possibile).

---

## BLOCCO E — Condivisione, rientro e distribuzione

### E1. Condividi il risultato
- Pulsante **Condividi** a fine partita: crea **un'immagine** (canvas) con altezza, punteggio, skin, bioma raggiunto e il nome del gioco, e usa `navigator.share()` se disponibile (altrimenti scarica l'immagine o copia il testo). Testo breve e leggero tipo "Ho scalato 187 m! Riesci a battermi? 🗼".
- Condividi la **sfida del giorno** con un link che contiene il seme (`?seed=...`), così un amico gioca la stessa torre.

### E2. Classifiche (decisione da prendere con Federico: NON implementare senza conferma)
- **Passo 1 (subito, senza server):** classifica locale dei **migliori 10 risultati** del dispositivo, per modalità, con data.
- **Passo 2 (solo dopo conferma esplicita di Federico):** classifica online. Ipotesi: Supabase con una tabella `punteggi` (nickname scelto liberamente, punteggio, modalità, seme, data) e una funzione server che valida i risultati. Va prima discusso: protezione anti-cheat (il client si può manipolare), moderazione dei nickname, privacy (nessun dato personale, **soprattutto di minorenni**), costi e conformità GDPR. **Non creare tabelle né inviare dati reali finché non c'è l'ok.** Prepara solo l'interfaccia in modo che si possa collegare in seguito.

### E3. Rientro nel gioco
- Mostra al rientro: "Bentornato! Hai 2 missioni nuove e il baule è pronto."
- **App installabile (PWA):** `manifest.webmanifest` (nome, icone 192/512, `display: standalone`, `orientation: portrait`, colore tema) e un **service worker** per funzionare offline. Mostra un invito "Aggiungi alla schermata Home" dopo la terza partita (una sola volta, rifiutabile).
- Notifiche push: **non implementarle** ora; nel caso, solo su richiesta e con consenso esplicito.

### E4. Statistiche di gioco (solo locali)
- Pagina "Statistiche": partite giocate, tempo totale, altezza media, record per bioma, combo massima, percentuale di atterraggi perfetti. Utile al giocatore e a Federico per bilanciare.
- Nessun invio a server, nessuna analisi di terze parti senza conferma.

---

## Bilanciamento e controllo qualità (obbligatorio)

1. Aggiungi un **pannello di debug** (solo con `?debug=1` nell'indirizzo, non toccare il pulsante FASE esistente) con: FPS, numero di oggetti in scena, `renderer.info.memory`, seme corrente, forzare un potenziamento, aggiungere monete di prova.
2. **Misura la durata media della partita** (target: 45–90 s per il giocatore medio, 3–5 min per uno bravo). Se i primi 40 m si superano in meno di 20 s, riduci la monotonia (vedi `GEMINI.md`, punto 12).
3. **Curva di difficoltà:** i primi 3 tentativi devono far arrivare almeno a 40–60 m a chi non ha mai giocato; la difficoltà cresce senza picchi bruschi; ogni nuova meccanica viene introdotta con un breve momento "sicuro" per impararla.
4. **Test su telefono reale** (o emulazione Chrome con throttling CPU 4×): FPS, tocchi, notch, rotazione bloccata.
5. Ogni nuova funzione salva i dati con una **versione dello schema** (`tower_save_v1`) e una migrazione, così futuri aggiornamenti non azzerano i progressi.
6. Tutto il codice nuovo in file separati (`src/game/particles.js`, `economy.js`, `missions.js`, `skins.js`, `ui/…`, `save.js`), senza rendere `Game.js` ancora più lungo; `Game.js` coordina soltanto.

## Cose da NON fare

- Nessuna pubblicità, acquisto in-app o login reale senza decisione esplicita di Federico.
- Nessun conto alla rovescia che spinge all'ansia, nessun "perdi tutto se non torni oggi".
- Nessun contenuto con marchi, personaggi o musiche di terzi.
- Nessun invio di dati fuori dal dispositivo.
- Non cambiare la fisica di base (gravità, salto, velocità) senza segnalarlo.

## Consegna

Alla fine di ogni blocco: elenco di cosa è stato fatto, cosa è stato testato (e come), cosa **non** è stato verificato (es. "non provato su telefono reale"), nuovi file creati, e le decisioni che spettano a Federico (classifica online, pubblicità, nome definitivo del gioco, icone, grafica dello store).
