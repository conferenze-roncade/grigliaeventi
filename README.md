# Agenda Istituzionale — Applicazione Web Autonoma (Pronta per Netlify)

Applicazione web completa e autonoma per la raccolta, catalogazione automatica tramite OCR + Intelligenza Artificiale, gestione cronologica, archiviazione automatica ed esportazione ufficiale in **Word (.docx)** e **PDF** degli appuntamenti istituzionali.

Questa versione è **100% indipendente da Claude Artifacts**: non utilizza `window.storage` né API interne legate a una conversazione Claude, garantendo un link pubblico stabile e persistenza illimitata nel tempo.

---

## 1. Struttura Completa del Progetto

```text
agenda-istituzionale/
├── index.html                              # Entry point HTML5 in lingua italiana
├── package.json                            # Dipendenze React, Vite, Tailwind, docx, jsPDF, PDF.js, Supabase
├── vite.config.js                          # Configurazione build produzione Vite
├── tailwind.config.js                      # Tema grafico istituzionale
├── postcss.config.js                       # PostCSS / Autoprefixer
├── netlify.toml                            # Configurazione automatica deploy + Serverless Functions su Netlify
├── .env.example                            # Modello variabili ambiente per Netlify
├── supabase-schema.sql                     # Script SQL per Database PostgreSQL + Bucket locandine (>= 1 GB)
├── public/
│   └── favicon.svg                         # Icona vettoriale Agenda Istituzionale
├── netlify/
│   └── functions/
│       └── analyze-flyer.js                # Funzione serverless OCR + AI (supporta Gemini Vision o Claude Vision)
└── src/
    ├── main.jsx                            # Bootstrap React 18
    ├── index.css                           # Stili globali Tailwind CSS
    ├── App.jsx                             # Dashboard, Drag&Drop, Verifica, Griglia 9 Colonne, Archivio, Filtri
    ├── utils/
    │   └── dateUtils.js                    # Fuso orario Europe/Rome, calcolo giorno settimana, regole RSVP
    ├── services/
    │   ├── aiService.js                    # Rendering PDF -> Immagini HD, hash SHA-256 anti-duplicati, OCR AI
    │   ├── storageService.js               # Cloud Supabase + IndexedDB locale + Import/Export JSON migrazione
    │   └── exportService.js                # Generazione Word (.docx) e PDF A4 Orizzontale con link cliccabili
    └── components/
        ├── EventFormModal.jsx              # Inserimento manuale, modifica campi e sostituzione locandina
        ├── FlyerPreviewModal.jsx           # Visualizzatore locandina originale (JPG/PNG/PDF) e scheda dettagli
        ├── ExportPreviewModal.jsx          # Anteprima fedele del documento prima del download Word/PDF
        └── SettingsAndMigrationModal.jsx   # Configurazione Cloud, Password/PIN e Migrazione Dati JSON
```

---

## 2. Pubblicazione su Netlify (Link Personale e Stabile)

### Metodo A — Pubblicazione con GitHub + Netlify (Consigliato per aggiornamenti continui)
1. Estrai questo archivio ZIP sul tuo computer.
2. Carica la cartella su un repository GitHub privato.
3. Accedi a [Netlify](https://app.netlify.com/) → **Add new site** → **Import an existing project** → seleziona il repository.
4. Netlify leggerà automaticamente `netlify.toml` (`Build command: npm run build`, `Publish directory: dist`, `Functions: netlify/functions`).
5. Vai in **Site configuration → Environment variables** e imposta:
   - `GEMINI_API_KEY`: la tua chiave API Google AI Studio (gratuita su https://aistudio.google.com/apikey) — *oppure* `ANTHROPIC_API_KEY` se preferisci usare l'API di Claude.
   - `VITE_SUPABASE_URL`: URL del tuo progetto Supabase (per sincronizzazione tra PC, smartphone e tablet).
   - `VITE_SUPABASE_ANON_KEY`: chiave pubblica `anon` del tuo progetto Supabase.
6. Clicca **Deploy site**: otterrai immediatamente un link stabile `https://nome-tua-agenda.netlify.app`.

### Metodo B — Esecuzione o Build sul tuo Computer
```bash
npm install
npm run dev      # Avvia in locale su http://localhost:5173
npm run build    # Genera la cartella dist/ pronta per il caricamento
```

---

## 3. Configurazione Database Permanente (>= 1 GB) e Accesso Riservato

Per sincronizzare eventi e locandine tra computer, tablet e smartphone con autenticazione email/password:
1. Crea un progetto gratuito su [Supabase](https://supabase.com) (include Database PostgreSQL permanente + **1 GB di Storage file gratuito**, espandibile a 100 GB+).
2. Apri **SQL Editor** su Supabase, incolla il contenuto del file `supabase-schema.sql` incluso nello ZIP e premi **Run**.
3. Copia **Project URL** e **anon public key** da *Project Settings → API* nelle variabili ambiente di Netlify (o direttamente nella finestra **Impostazioni** dell'app).
4. Al primo accesso dal tuo link Netlify potrai creare la tua utenza riservata con email e password.

*(Nota: anche prima di collegare Supabase, l'applicazione salva automaticamente eventi e locandine ad alta capacità in `IndexedDB` nel browser, senza perdere nulla alla chiusura).*

---

## 4. Differenze rispetto a Claude Artifacts e Migrazione dei Dati Salvati

### Dipendenze da Claude rimosse e sostituite
- **`window.storage` / Stato effimero conversazione Claude** → Sostituito con **Supabase PostgreSQL + Storage (`locandine`)** e **IndexedDB** locale ad alta capacità.
- **Chiamate AI vincolate alla chat Claude** → Sostituite dalla Serverless Function `netlify/functions/analyze-flyer.js`, compatibile sia con **Google Gemini 2.5 Flash** (`GEMINI_API_KEY`) sia con **Anthropic Claude** (`ANTHROPIC_API_KEY`).

### Come trasferire eventuali dati salvati nell'artefatto Claude
1. Se nell'artefatto Claude hai già eventi inseriti, chiedi a Claude: *"Esporta tutti gli eventi attualmente salvati in un file JSON scaricabile"*.
2. Apri la nuova applicazione pubblicata su Netlify → clicca sull'icona **Impostazioni (ingranaggio)** in alto a destra.
3. Nella sezione **Trasferimento Dati & Backup Completo (JSON)** clicca su **Importa Dati JSON** e seleziona il file scaricato: tutti gli appuntamenti verranno normalizzati, ordinati cronologicamente e salvati in modo permanente.
