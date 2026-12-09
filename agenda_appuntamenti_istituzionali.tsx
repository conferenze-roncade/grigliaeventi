import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot
} from 'firebase/firestore';
import {
  Calendar,
  Upload,
  FileText,
  Archive,
  Download,
  Plus,
  Search,
  Filter,
  Eye,
  Edit3,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Lock,
  Unlock,
  Settings,
  RefreshCw,
  Clock,
  MapPin,
  Building2,
  UserCheck,
  X,
  FileDown,
  Printer,
  CheckSquare,
  Square,
  Shield,
  Database,
  Code,
  Sparkles,
  ChevronRight,
  Image as ImageIcon
} from 'lucide-react';

// ============================================================================
// INIZIALIZZAZIONE FIREBASE (Regole rigorose per persistenza multi-dispositivo)
// ============================================================================
const firebaseConfig = typeof __firebase_config !== 'undefined' && __firebase_config
  ? JSON.parse(__firebase_config)
  : null;

const app = firebaseConfig ? initializeApp(firebaseConfig) : null;
const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
const appId = typeof __app_id !== 'undefined' ? __app_id : 'agenda-istituzionale-app';

// ============================================================================
// COSTANTI E UTILITÀ FUSO ORARIO EUROPE/ROME
// ============================================================================
const TIPOLOGIE_EVENTO = [
  'Conferenza',
  'Convegno',
  'Inaugurazione',
  'Cerimonia',
  'Incontro istituzionale',
  'Presentazione',
  'Visita istituzionale',
  'Manifestazione',
  'Spettacolo',
  'Tavola rotonda'
];

const GIORNI_SETTIMANA = [
  'domenica',
  'lunedì',
  'martedì',
  'mercoledì',
  'giovedì',
  'venerdì',
  'sabato'
];

/**
 * Restituisce la data odierna nel formato YYYY-MM-DD calcolata rigorosamente
 * secondo il fuso orario italiano (Europe/Rome).
 */
function getTodayRomeISO() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return formatter.format(new Date()); // YYYY-MM-DD
}

/**
 * Calcola il giorno della settimana per esteso in minuscolo a partire da YYYY-MM-DD
 */
function calcolaGiornoSettimana(isoDate) {
  if (!isoDate || isoDate === 'Non indicato' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return 'Non indicato';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (isNaN(dateObj.getTime())) return 'Non indicato';
  return GIORNI_SETTIMANA[dateObj.getUTCDay()];
}

/**
 * Converte YYYY-MM-DD in GG/MM/AAAA per la visualizzazione istituzionale
 */
function formattaDataItaliana(isoDate) {
  if (!isoDate || isoDate === 'Non indicato' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate || 'Non indicato';
  }
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Normalizza l'orario per il confronto cronologico
 */
function normalizzaOrarioPerSort(orario) {
  if (!orario || orario === 'Non indicato') return '23:59';
  const match = String(orario).match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return '23:59';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

/**
 * Calcola SHA-256 hash di un ArrayBuffer per rilevare locandine duplicate
 */
async function calcolaHashFile(arrayBuffer) {
  const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Comprime un'immagine (o pagina renderizzata) per rispettare il limite 1MB di Firestore
 * mantenendo un'ottima leggibilità della locandina originale.
 */
async function comprimiImmagineBase64(fileOrDataUrl, maxWidth = 1150, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let width = img.width;
      let height = img.height;
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
      resolve(compressedDataUrl);
    };
    img.onerror = (e) => reject(e);
    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl;
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
}

/**
 * Converte File in Base64 puro (senza prefisso data:...)
 */
function fileToRawBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result);
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      resolve({ base64, dataUrl: res });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Estrae URL cliccabili o email da una stringa RSVP per renderli cliccabili
 */
function RenderRsvpConLink({ text, linkUrl }) {
  if (!text && !linkUrl) return <span className="text-slate-300 select-none"></span>;

  const urlRegex = /(https?:\/\/[^\s,;)]+|www\.[^\s,;)]+)/gi;
  const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;

  const parts = String(text || '').split(/(https?:\/\/[^\s,;)]+|www\.[^\s,;)]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi);

  return (
    <div className="space-y-1 text-xs leading-relaxed">
      <div>
        {parts.map((part, i) => {
          if (!part) return null;
          if (part.match(urlRegex)) {
            const href = part.startsWith('http') ? part : `https://${part}`;
            return (
              <a
                key={i}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-blue-700 underline font-medium hover:text-blue-900 break-all"
              >
                {part}
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            );
          }
          if (part.match(emailRegex)) {
            return (
              <a
                key={i}
                href={`mailto:${part}`}
                onClick={(e) => e.stopPropagation()}
                className="text-blue-700 underline font-medium hover:text-blue-900 break-all"
              >
                {part}
              </a>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </div>
      {linkUrl && (!text || !text.includes(linkUrl)) && (
        <div>
          <a
            href={linkUrl.startsWith('http') ? linkUrl : `https://${linkUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 font-medium break-all"
          >
            <ExternalLink className="w-3 h-3 shrink-0" />
            Apri link iscrizione
          </a>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// CHIAMATA GEMINI VISION / MULTIMODAL OCR CON EXPONENTIAL BACKOFF
// ============================================================================
async function analizzaLocandinaConGemini(base64Data, mimeType, fileName) {
  const apiKey = '';
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

  const systemPrompt = `Sei un assistente istituzionale esperto di segreteria di Sindaci, Prefetture ed Enti Pubblici italiani.
Il tuo compito è leggere tramite OCR e comprensione visiva una locandina o invito ufficiale ed estrarre con precisione assoluta i metadati dell'appuntamento istituzionale.

REGOLE TASSATIVE E INDEROGABILI:
1. NON INVENTARE MAI INFORMAZIONI non presenti esplicitamente nella locandina.
2. Quando un dato non è presente o non è ricavabile con certezza dalla locandina, scrivi esattamente "Non indicato" (ECCEZIONE UNICA: il campo "rsvpTesto" deve essere stringa completamente vuota "" se non è prevista alcuna conferma/iscrizione).
3. DATA: Restituisci "dataISO" in formato YYYY-MM-DD (es. "2026-12-15"). Se manca l'anno nella locandina ma il mese/giorno sono presenti, segnala l'ambiguità in "avvisiVerifica" e ipotizza l'anno corrente/prossimo coerente (siamo nel 2026), oppure metti "Non indicato" se non c'è alcuna data.
4. ORARIO: Orario di inizio nel formato "HH:MM" (es. "10:30" o "17:00"). Se assente: "Non indicato".
5. LUOGO: Separa rigorosamente "citta" (es. "Milano") e "sede" (es. "Teatro alla Scala" oppure "Sala Consiliare, Piazza Roma 1"). Se uno dei due manca usa "Non indicato".
6. TIPOLOGIA: Scegli la voce più appropriata tra: "Conferenza", "Convegno", "Inaugurazione", "Cerimonia", "Incontro istituzionale", "Presentazione", "Visita istituzionale", "Manifestazione", "Spettacolo", "Tavola rotonda".
7. TITOLO E DESCRIZIONE: "titolo" è il titolo ufficiale dell'iniziativa. "descrizione" è una spiegazione sintetica (2-3 frasi), formale, chiara e istituzionale del contenuto, degli argomenti trattati o delle finalità.
8. PROPONENTE / ORGANIZZATORE: Individua SOLO il principale ente, istituzione, comune o associazione promotore dell'iniziativa. DISTINGUI RIGOROSAMENTE l'organizzatore principale da semplici patrocinatori ("con il patrocinio di..."), sponsor, media partner o collaboratori secondari.
9. INVITO SPECIFICO: Se dalla locandina o lettera emerge un invito rivolto a una determinata persona o carica istituzionale (es. "Invito rivolto al Sindaco...", "Ai Signori Sindaci", "Alla cortese attenzione delle Autorità"), scrivilo chiaramente. Altrimenti scrivi "Non indicato".
10. RSVP / ISCRIZIONE ("rsvpTesto" e "rsvpLink"):
   - Se NON è prevista alcuna conferma di partecipazione o iscrizione: lascia "rsvpTesto": "" e "rsvpLink": "".
   - Se è richiesta conferma entro una scadenza: usa la formula "RSVP entro [GG/MM/AAAA]" riportando anche eventuale email o telefono indicati.
   - Se è prevista iscrizione obbligatoria entro una scadenza: usa "Iscrizione entro [GG/MM/AAAA]".
   - Se l'iscrizione avviene tramite link/QR/portale: scrivi "Iscrizione tramite link" (o combinalo con la scadenza) e inserisci l'URL in "rsvpLink" e nel testo.
   - Se c'è solo email o recapito telefonico per confermare la presenza (es. segreteria@...), riportalo fedelmente (es. "RSVP: segreteria@ente.it - Tel. ...").
   - NON INVENTARE MAI scadenze o obblighi non scritti.
11. AVVISI DI VERIFICA ("avvisiVerifica"): Elenca eventuali testi sgranati/poco leggibili, date contraddittorie (es. giorno della settimana scritto sulla locandina che non coincide col calendario), anno mancante o dubbi interpretativi. Se tutto è nitido e coerente, restituisci array vuoto [].`;

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Analizza questa locandina istituzionale (nome file: "${fileName}") ed estrai i campi richiesti rispettando rigorosamente tutte le regole.`
          },
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data
            }
          }
        ]
      }
    ],
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          dataISO: { type: 'STRING', description: 'Data evento YYYY-MM-DD oppure Non indicato' },
          orario: { type: 'STRING', description: 'Orario inizio HH:MM oppure Non indicato' },
          citta: { type: 'STRING', description: 'Città dell evento oppure Non indicato' },
          sede: { type: 'STRING', description: 'Sede specifica / indirizzo oppure Non indicato' },
          tipologia: { type: 'STRING', description: 'Tipologia istituzionale dell evento' },
          titolo: { type: 'STRING', description: 'Titolo ufficiale dell iniziativa' },
          descrizione: { type: 'STRING', description: 'Breve spiegazione formale e istituzionale' },
          organizzatore: { type: 'STRING', description: 'Ente o soggetto organizzatore principale (esclusi patrocini)' },
          invitoSpecifico: { type: 'STRING', description: 'Invito specifico a carica/persona oppure Non indicato' },
          rsvpTesto: { type: 'STRING', description: 'Testo RSVP/Iscrizione formattato secondo regole, oppure stringa vuota ""' },
          rsvpLink: { type: 'STRING', description: 'Eventuale URL di iscrizione, oppure stringa vuota ""' },
          avvisiVerifica: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'Segnalazioni su parti poco leggibili o contraddittorie'
          }
        },
        required: [
          'dataISO',
          'orario',
          'citta',
          'sede',
          'tipologia',
          'titolo',
          'descrizione',
          'organizzatore',
          'invitoSpecifico',
          'rsvpTesto',
          'rsvpLink',
          'avvisiVerifica'
        ]
      }
    }
  };

  const delays = [1000, 2000, 4000];
  let lastError = null;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const result = await response.json();
      const jsonText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!jsonText) {
        throw new Error('Risposta AI vuota o non valida.');
      }

      const parsed = JSON.parse(jsonText);
      const giornoCalcolato = calcolaGiornoSettimana(parsed.dataISO);

      return {
        dataISO: parsed.dataISO || 'Non indicato',
        giornoSettimana: giornoCalcolato,
        orario: parsed.orario || 'Non indicato',
        citta: parsed.citta || 'Non indicato',
        sede: parsed.sede || 'Non indicato',
        tipologia: parsed.tipologia || 'Incontro istituzionale',
        titolo: parsed.titolo || 'Non indicato',
        descrizione: parsed.descrizione || 'Non indicato',
        organizzatore: parsed.organizzatore || 'Non indicato',
        invitoSpecifico: parsed.invitoSpecifico || 'Non indicato',
        rsvpTesto: parsed.rsvpTesto ?? '',
        rsvpLink: parsed.rsvpLink ?? '',
        avvisiVerifica: Array.isArray(parsed.avvisiVerifica) ? parsed.avvisiVerifica : []
      };
    } catch (err) {
      lastError = err;
      if (attempt < delays.length) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
      }
    }
  }

  throw lastError || new Error('Impossibile completare l\'analisi AI della locandina.');
}

// ============================================================================
// GENERAZIONE DOCUMENTI WORD (.DOCX COMPATIBILE OFFICE/WORD) E PDF STAMPA A4
// ============================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRsvpForExportHtml(rsvpTesto, rsvpLink) {
  if (!rsvpTesto && !rsvpLink) return '';
  let escaped = escapeHtml(rsvpTesto || '');
  // Rende cliccabili gli URL e le email anche in Word e PDF
  escaped = escaped.replace(
    /(https?:\/\/[^\s<,;)]+|www\.[^\s<,;)]+)/gi,
    (match) => {
      const href = match.startsWith('http') ? match : `https://${match}`;
      return `<a href="${href}" style="color:#1d4ed8;text-decoration:underline;">${match}</a>`;
    }
  );
  escaped = escaped.replace(
    /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi,
    (match) => `<a href="mailto:${match}" style="color:#1d4ed8;text-decoration:underline;">${match}</a>`
  );
  if (rsvpLink && (!rsvpTesto || !rsvpTesto.includes(rsvpLink))) {
    const cleanHref = rsvpLink.startsWith('http') ? rsvpLink : `https://${rsvpLink}`;
    escaped += `${escaped ? '<br/>' : ''}<a href="${escapeHtml(cleanHref)}" style="color:#1d4ed8;text-decoration:underline;">${escapeHtml(rsvpLink)}</a>`;
  }
  return escaped;
}

function costruisciHtmlDocumentoIstituzionale(eventi, sottotitoloModalita, dataRiferimentoRome) {
  const righeHtml = eventi
    .map(
      (ev, idx) => `
      <tr style="background-color:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'}; page-break-inside:avoid;">
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top; text-transform:lowercase; font-weight:600; color:#1e293b;">${escapeHtml(calcolaGiornoSettimana(ev.dataISO))}</td>
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top; font-weight:700; color:#0f172a; white-space:nowrap;">${escapeHtml(formattaDataItaliana(ev.dataISO))}</td>
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top; color:#1e293b; white-space:nowrap;">${escapeHtml(ev.orario || 'Non indicato')}</td>
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top;">
          <div style="font-weight:700; color:#0f172a;">${escapeHtml(ev.citta || 'Non indicato')}</div>
          <div style="font-size:8.5pt; color:#475569; margin-top:2pt;">${escapeHtml(ev.sede || 'Non indicato')}</div>
        </td>
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top; color:#1e3a8a; font-weight:600;">${escapeHtml(ev.tipologia || 'Non indicato')}</td>
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top;">
          <div style="font-weight:700; color:#0f172a; margin-bottom:3pt;">${escapeHtml(ev.titolo || 'Non indicato')}</div>
          <div style="font-size:8.5pt; color:#334155; line-height:1.35;">${escapeHtml(ev.descrizione || 'Non indicato')}</div>
        </td>
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top; color:#1e293b;">${escapeHtml(ev.organizzatore || 'Non indicato')}</td>
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top; color:#334155;">${escapeHtml(ev.invitoSpecifico || 'Non indicato')}</td>
        <td style="border:1px solid #cbd5e1; padding:7pt 6pt; vertical-align:top; font-size:8.5pt; color:#0f172a;">${formatRsvpForExportHtml(ev.rsvpTesto, ev.rsvpLink)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40" lang="it">
<head>
<meta charset="utf-8" />
<title>Agenda Appuntamenti Istituzionali</title>
<style>
  @page {
    size: A4 landscape;
    margin: 1.2cm 1.2cm 1.2cm 1.2cm;
  }
  @page SectionLandscape {
    size: 841.9pt 595.3pt;
    mso-page-orientation: landscape;
    margin: 34pt 34pt 34pt 34pt;
  }
  div.SectionLandscape { page: SectionLandscape; }
  body {
    font-family: 'Segoe UI', Calibri, Georgia, Arial, sans-serif;
    font-size: 9pt;
    color: #0f172a;
    margin: 0;
    padding: 0;
  }
  .header-box {
    border-bottom: 2.5pt solid #1e3a8a;
    padding-bottom: 8pt;
    margin-bottom: 12pt;
  }
  .header-title {
    font-size: 15pt;
    font-weight: 700;
    color: #0f172a;
    letter-spacing: 0.3pt;
    margin: 0;
    text-transform: uppercase;
  }
  .header-sub {
    font-size: 9.5pt;
    color: #475569;
    margin-top: 3pt;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    word-wrap: break-word;
  }
  thead {
    display: table-header-group;
  }
  tr {
    page-break-inside: avoid;
  }
  th {
    background-color: #1e3a8a;
    color: #ffffff;
    font-weight: 700;
    text-align: left;
    padding: 8pt 6pt;
    border: 1px solid #1e3a8a;
    font-size: 8.5pt;
    text-transform: uppercase;
    letter-spacing: 0.3pt;
  }
</style>
</head>
<body>
<div class="SectionLandscape">
  <div class="header-box">
    <h1 class="header-title">Agenda Appuntamenti Istituzionali</h1>
    <div class="header-sub">
      <strong>${escapeHtml(sottotitoloModalita)}</strong> &bull; Totale appuntamenti: <strong>${eventi.length}</strong> &bull; Aggiornamento del ${escapeHtml(formattaDataItaliana(dataRiferimentoRome))} (Fuso orario Europe/Rome)
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:7%;">Giorno</th>
        <th style="width:8%;">Data</th>
        <th style="width:6%;">Orario</th>
        <th style="width:13%;">Luogo</th>
        <th style="width:10%;">Tipologia</th>
        <th style="width:23%;">Titolo e descrizione</th>
        <th style="width:12%;">Proponente / Organizzatore</th>
        <th style="width:10%;">Invito specifico</th>
        <th style="width:11%;">RSVP / Iscrizione</th>
      </tr>
    </thead>
    <tbody>
      ${righeHtml || '<tr><td colspan="9" style="padding:16pt;text-align:center;border:1px solid #cbd5e1;color:#64748b;">Nessun appuntamento presente per la selezione richiesta.</td></tr>'}
    </tbody>
  </table>
</div>
</body>
</html>`;
}

/**
 * Genera un file .docx (OOXML reale tramite costruzione pacchetto ZIP store non compresso)
 * così da aprirsi nativamente come vero file Word (.docx) su Microsoft Word, LibreOffice e Google Docs!
 */
function creaVeroDocxBlob(eventi, sottotitoloModalita, dataRiferimentoRome) {
  const xmlEscape = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  // Costruzione relazioni Hyperlink per mantenere i link RSVP cliccabili in Word
  const hyperlinks = [];
  const registraLink = (url) => {
    const id = `rIdLink${hyperlinks.length + 10}`;
    hyperlinks.push({ id, url });
    return id;
  };

  const cellXml = (widthDxa, paragraphsXml, shadingHex = null) => `
    <w:tc>
      <w:tcPr>
        <w:tcW w:w="${widthDxa}" w:type="dxa"/>
        ${shadingHex ? `<w:shd w:val="clear" w:color="auto" w:fill="${shadingHex}"/>` : ''}
        <w:tcMar>
          <w:top w:w="100" w:type="dxa"/>
          <w:bottom w:w="100" w:type="dxa"/>
          <w:left w:w="110" w:type="dxa"/>
          <w:right w:w="110" w:type="dxa"/>
        </w:tcMar>
      </w:tcPr>
      ${paragraphsXml}
    </w:tc>`;

  const paraXml = (text, opts = {}) => {
    const { bold = false, color = '0F172A', sizeHalfPt = 18, spaceAfter = 40 } = opts;
    return `<w:p>
      <w:pPr><w:spacing w:after="${spaceAfter}"/></w:pPr>
      <w:r>
        <w:rPr>
          ${bold ? '<w:b/>' : ''}
          <w:color w:val="${color}"/>
          <w:sz w:val="${sizeHalfPt}"/>
          <w:szCs w:val="${sizeHalfPt}"/>
        </w:rPr>
        <w:t xml:space="preserve">${xmlEscape(text)}</w:t>
      </w:r>
    </w:p>`;
  };

  const rsvpParaXml = (rsvpTesto, rsvpLink) => {
    if (!rsvpTesto && !rsvpLink) return '<w:p/>';
    let out = '';
    if (rsvpTesto) {
      out += paraXml(rsvpTesto, { sizeHalfPt: 17, color: '0F172A', spaceAfter: 30 });
    }
    let linkTarget = rsvpLink;
    if (!linkTarget && rsvpTesto) {
      const m = rsvpTesto.match(/(https?:\/\/[^\s,;)]+|www\.[^\s,;)]+)/i);
      if (m) linkTarget = m[1];
    }
    if (linkTarget) {
      const normalized = linkTarget.startsWith('http') ? linkTarget : `https://${linkTarget}`;
      const rId = registraLink(normalized);
      out += `<w:p>
        <w:pPr><w:spacing w:after="20"/></w:pPr>
        <w:hyperlink r:id="${rId}" w:history="1">
          <w:r>
            <w:rPr>
              <w:color w:val="1D4ED8"/>
              <w:u w:val="single"/>
              <w:sz w:val="16"/>
            </w:rPr>
            <w:t xml:space="preserve">${xmlEscape(normalized)}</w:t>
          </w:r>
        </w:hyperlink>
      </w:p>`;
    }
    return out || '<w:p/>';
  };

  // Larghezza utile A4 Landscape: 16838 dxa - margini (1134*2) = ~14570 dxa
  const colWidths = [1050, 1180, 900, 1900, 1450, 3340, 1750, 1450, 1550];
  const headers = [
    'Giorno',
    'Data',
    'Orario',
    'Luogo',
    'Tipologia',
    'Titolo e descrizione',
    'Proponente / Organizzatore',
    'Invito specifico',
    'RSVP / Iscrizione'
  ];

  const headerRowXml = `<w:tr>
    <w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>
    ${headers
      .map((h, i) =>
        cellXml(
          colWidths[i],
          paraXml(h.toUpperCase(), { bold: true, color: 'FFFFFF', sizeHalfPt: 17, spaceAfter: 0 }),
          '1E3A8A'
        )
      )
      .join('')}
  </w:tr>`;

  const dataRowsXml = eventi
    .map((ev, idx) => {
      const bg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      return `<w:tr>
        <w:trPr><w:cantSplit/></w:trPr>
        ${cellXml(colWidths[0], paraXml(calcolaGiornoSettimana(ev.dataISO), { bold: true, sizeHalfPt: 17 }), bg)}
        ${cellXml(colWidths[1], paraXml(formattaDataItaliana(ev.dataISO), { bold: true, sizeHalfPt: 17 }), bg)}
        ${cellXml(colWidths[2], paraXml(ev.orario || 'Non indicato', { sizeHalfPt: 17 }), bg)}
        ${cellXml(
          colWidths[3],
          paraXml(ev.citta || 'Non indicato', { bold: true, sizeHalfPt: 18, spaceAfter: 20 }) +
            paraXml(ev.sede || 'Non indicato', { color: '475569', sizeHalfPt: 16, spaceAfter: 0 }),
          bg
        )}
        ${cellXml(colWidths[4], paraXml(ev.tipologia || 'Non indicato', { bold: true, color: '1E3A8A', sizeHalfPt: 17 }), bg)}
        ${cellXml(
          colWidths[5],
          paraXml(ev.titolo || 'Non indicato', { bold: true, sizeHalfPt: 18, spaceAfter: 30 }) +
            paraXml(ev.descrizione || 'Non indicato', { color: '334155', sizeHalfPt: 16, spaceAfter: 0 }),
          bg
        )}
        ${cellXml(colWidths[6], paraXml(ev.organizzatore || 'Non indicato', { sizeHalfPt: 17 }), bg)}
        ${cellXml(colWidths[7], paraXml(ev.invitoSpecifico || 'Non indicato', { sizeHalfPt: 17 }), bg)}
        ${cellXml(colWidths[8], rsvpParaXml(ev.rsvpTesto, ev.rsvpLink), bg)}
      </w:tr>`;
    })
    .join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    <w:p>
      <w:pPr><w:spacing w:after="60"/></w:pPr>
      <w:r>
        <w:rPr><w:b/><w:color w:val="1E3A8A"/><w:sz w:val="30"/></w:rPr>
        <w:t>AGENDA APPUNTAMENTI ISTITUZIONALI</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:pPr><w:spacing w:after="200"/></w:pPr>
      <w:r>
        <w:rPr><w:color w:val="475569"/><w:sz w:val="19"/></w:rPr>
        <w:t xml:space="preserve">${xmlEscape(sottotitoloModalita)} • Totale appuntamenti: ${eventi.length} • Data emissione: ${xmlEscape(formattaDataItaliana(dataRiferimentoRome))}</w:t>
      </w:r>
    </w:p>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="14570" w:type="dxa"/>
        <w:tblLayout w:type="fixed"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:insideH w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:insideV w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid>
        ${colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}
      </w:tblGrid>
      ${headerRowXml}
      ${dataRowsXml || `<w:tr>${cellXml(14570, paraXml('Nessun appuntamento presente per la selezione.', { color: '64748B' }))}</w:tr>`}
    </w:tbl>
    <w:sectPr>
      <w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>
      <w:pgMar w:top="1000" w:right="1134" w:bottom="1000" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${hyperlinks
    .map(
      (hl) =>
        `<Relationship Id="${hl.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEscape(hl.url)}" TargetMode="External"/>`
    )
    .join('\n  ')}
</Relationships>`;

  return creaZipBlob([
    { path: '[Content_Types].xml', content: contentTypesXml },
    { path: '_rels/.rels', content: rootRelsXml },
    { path: 'word/document.xml', content: documentXml },
    { path: 'word/_rels/document.xml.rels', content: docRelsXml }
  ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

/**
 * Generatore ZIP leggero in puro JavaScript (Store method + CRC32)
 * Utilizzato sia per generare file .DOCX nativi sia per esportare l'intero archivio ZIP del codice sorgente per Netlify!
 */
function creaZipBlob(files, mimeType = 'application/zip') {
  const encoder = new TextEncoder();

  // Tabella CRC32
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }

  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const dataBytes = typeof file.content === 'string' ? encoder.encode(file.content) : file.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // store (no compression)
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, endRecord], { type: mimeType });
}

// ============================================================================
// COMPONENTE PRINCIPALE DELL'APPLICAZIONE
// ============================================================================
export default function App() {
  // Stati Autenticazione e Database Firebase
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [eventi, setEventi] = useState([]);
  const [loadingDb, setLoadingDb] = useState(true);
  const [dbError, setDbError] = useState(null);

  // Sicurezza PIN / Password opzionale salvata su Firestore
  const [securityConfig, setSecurityConfig] = useState({ enabled: false, pinHash: '' });
  const [isUnlocked, setIsUnlocked] = useState(true);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Data odierna Europe/Rome aggiornata automaticamente ogni minuto
  const [todayRome, setTodayRome] = useState(getTodayRomeISO());

  // Navigazione sezioni principali
  const [activeTab, setActiveTab] = useState('programma'); // 'programma' | 'carica' | 'archivio' | 'esporta' | 'impostazioni'

  // Selezione multipla per esportazione mirata
  const [selectedIds, setSelectedIds] = useState(new Set());

  // Ricerca e Filtri
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCitta, setFilterCitta] = useState('');
  const [filterTipologia, setFilterTipologia] = useState('');
  const [filterOrganizzatore, setFilterOrganizzatore] = useState('');
  const [filterDataDa, setFilterDataDa] = useState('');
  const [filterDataA, setFilterDataA] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Coda caricamento e analisi AI locandine
  const [uploadQueue, setUploadQueue] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  // Modali Visualizzazione, Modifica Manuale e Conferma Eliminazione
  const [viewingEvent, setViewingEvent] = useState(null);
  const [editingEvent, setEditingEvent] = useState(null);
  const [deletingEvent, setDeletingEvent] = useState(null);
  const [toast, setToast] = useState(null);

  // Esportazione e Anteprima
  const [exportMode, setExportMode] = useState('programma'); // 'programma' | 'archivio' | 'completo' | 'selezionati'
  const [showExportPreview, setShowExportPreview] = useState(false);

  // Impostazioni PIN form
  const [newPin, setNewPin] = useState('');

  const mostraNotifica = (messaggio, tipo = 'success') => {
    setToast({ messaggio, tipo });
    setTimeout(() => setToast(null), 4500);
  };

  // Aggiornamento automatico orologio/data Europe/Rome
  useEffect(() => {
    const timer = setInterval(() => {
      const currentRome = getTodayRomeISO();
      setTodayRome((prev) => (prev !== currentRome ? currentRome : prev));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // 1) Inizializzazione Autenticazione Firebase (REGOLA 3)
  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      setLoadingDb(false);
      return;
    }
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        setDbError('Errore di autenticazione al servizio cloud.');
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // 2) Sincronizzazione in tempo reale con Firestore (REGOLA 1 & 2)
  useEffect(() => {
    if (!user || !db) return;

    const eventsColRef = collection(db, 'artifacts', appId, 'public', 'data', 'institutional_events');
    const unsubEvents = onSnapshot(
      eventsColRef,
      (snapshot) => {
        const list = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() });
        });
        setEventi(list);
        setLoadingDb(false);
      },
      (err) => {
        setDbError('Errore nella sincronizzazione del database: ' + err.message);
        setLoadingDb(false);
      }
    );

    const settingsDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'app_settings', 'security');
    const unsubSecurity = onSnapshot(
      settingsDocRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setSecurityConfig(data);
          if (data.enabled && data.pinHash) {
            setIsUnlocked(false);
          }
        }
      },
      () => {}
    );

    return () => {
      unsubEvents();
      unsubSecurity();
    };
  }, [user]);

  // ============================================================================
  // SMISTAMENTO AUTOMATICO EVENTI IN PROGRAMMA VS ARCHIVIO STORICO (Europe/Rome)
  // ============================================================================
  const { eventiInProgramma, eventiArchivio, tuttiOrdinati } = useMemo(() => {
    const sortAsc = (a, b) => {
      const dA = a.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(a.dataISO) ? a.dataISO : '9999-12-31';
      const dB = b.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(b.dataISO) ? b.dataISO : '9999-12-31';
      if (dA !== dB) return dA.localeCompare(dB);
      return normalizzaOrarioPerSort(a.orario).localeCompare(normalizzaOrarioPerSort(b.orario));
    };

    const sortDesc = (a, b) => {
      const dA = a.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(a.dataISO) ? a.dataISO : '0000-01-01';
      const dB = b.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(b.dataISO) ? b.dataISO : '0000-01-01';
      if (dA !== dB) return dB.localeCompare(dA);
      return normalizzaOrarioPerSort(b.orario).localeCompare(normalizzaOrarioPerSort(a.orario));
    };

    const programma = [];
    const archivio = [];

    for (const ev of eventi) {
      // Se la data è valida ed è strettamente precedente a todayRome -> Archivio eventi
      // Se la data è uguale a todayRome (giornata odierna) o futura o "Non indicato" -> Eventi in programma
      if (ev.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(ev.dataISO) && ev.dataISO < todayRome) {
        archivio.push(ev);
      } else {
        programma.push(ev);
      }
    }

    programma.sort(sortAsc);
    archivio.sort(sortDesc);
    const tutti = [...eventi].sort(sortAsc);

    return {
      eventiInProgramma: programma,
      eventiArchivio: archivio,
      tuttiOrdinati: tutti
    };
  }, [eventi, todayRome]);

  // Prossimo appuntamento per la Dashboard
  const prossimoAppuntamento = useMemo(() => {
    return eventiInProgramma.length > 0 ? eventiInProgramma[0] : null;
  }, [eventiInProgramma]);

  // Valori unici per menu a tendina Filtri
  const opzioniFiltri = useMemo(() => {
    const cittaSet = new Set();
    const orgSet = new Set();
    eventi.forEach((e) => {
      if (e.citta && e.citta !== 'Non indicato') cittaSet.add(e.citta);
      if (e.organizzatore && e.organizzatore !== 'Non indicato') orgSet.add(e.organizzatore);
    });
    return {
      citta: Array.from(cittaSet).sort(),
      organizzatori: Array.from(orgSet).sort()
    };
  }, [eventi]);

  // Filtraggio dinamico
  const applicaFiltri = (lista) => {
    return lista.filter((ev) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          (ev.titolo || '').toLowerCase().includes(q) ||
          (ev.descrizione || '').toLowerCase().includes(q) ||
          (ev.citta || '').toLowerCase().includes(q) ||
          (ev.sede || '').toLowerCase().includes(q) ||
          (ev.organizzatore || '').toLowerCase().includes(q) ||
          (ev.invitoSpecifico || '').toLowerCase().includes(q) ||
          (ev.rsvpTesto || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      if (filterCitta && ev.citta !== filterCitta) return false;
      if (filterTipologia && ev.tipologia !== filterTipologia) return false;
      if (filterOrganizzatore && ev.organizzatore !== filterOrganizzatore) return false;
      if (filterDataDa && ev.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(ev.dataISO) && ev.dataISO < filterDataDa) {
        return false;
      }
      if (filterDataA && ev.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(ev.dataISO) && ev.dataISO > filterDataA) {
        return false;
      }
      return true;
    });
  };

  const programmaFiltrati = useMemo(() => applicaFiltri(eventiInProgramma), [
    eventiInProgramma,
    searchQuery,
    filterCitta,
    filterTipologia,
    filterOrganizzatore,
    filterDataDa,
    filterDataA
  ]);

  const archivioFiltrati = useMemo(() => applicaFiltri(eventiArchivio), [
    eventiArchivio,
    searchQuery,
    filterCitta,
    filterTipologia,
    filterOrganizzatore,
    filterDataDa,
    filterDataA
  ]);

  // ============================================================================
  // GESTIONE CARICAMENTO MULTIPLO E ANALISI OCR + AI LOCANDINE
  // ============================================================================
  const gestisciFileCaricati = async (fileList) => {
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
    const filesArray = Array.from(fileList || []);
    if (filesArray.length === 0) return;

    setActiveTab('carica');

    const nuoviItems = filesArray.map((f) => ({
      queueId: crypto.randomUUID(),
      file: f,
      fileName: f.name,
      mimeType: f.type || (f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      status: 'analyzing', // 'analyzing' | 'ready' | 'error' | 'saved'
      errorMsg: '',
      fileHash: '',
      duplicateOf: null,
      actionMode: 'new', // 'new' | 'update'
      posterPreviewDataUrl: '',
      extracted: null
    }));

    setUploadQueue((prev) => [...nuoviItems, ...prev]);

    for (const item of nuoviItems) {
      const extOk = /\.(jpg|jpeg|png|pdf)$/i.test(item.fileName);
      if (!validTypes.includes(item.mimeType) && !extOk) {
        setUploadQueue((prev) =>
          prev.map((q) =>
            q.queueId === item.queueId
              ? { ...q, status: 'error', errorMsg: 'Formato non supportato. Caricare JPG, JPEG, PNG o PDF.' }
              : q
          )
        );
        continue;
      }

      try {
        const arrayBuf = await item.file.arrayBuffer();
        const fileHash = await calcolaHashFile(arrayBuf);

        // Verifica duplicati tramite hash del file
        const eventoDuplicato = eventi.find((ev) => ev.posterHash && ev.posterHash === fileHash);

        const { base64, dataUrl } = await fileToRawBase64(item.file);

        // Prepariamo l'anteprima/archiviazione ottimizzata per Firestore (< 800KB)
        let archivablePosterUrl = '';
        if (item.mimeType === 'application/pdf' || item.fileName.toLowerCase().endsWith('.pdf')) {
          // Se il PDF è entro 700KB salviamo il dataUrl completo per visualizzarlo, altrimenti salviamo metadato
          if (dataUrl.length < 720000) {
            archivablePosterUrl = dataUrl;
          } else {
            archivablePosterUrl = 'PDF_LARGE_DOCUMENT';
          }
        } else {
          archivablePosterUrl = await comprimiImmagineBase64(dataUrl, 1100, 0.76);
        }

        // Invio a Gemini Vision / Multimodal PDF OCR
        const datiEstratti = await analizzaLocandinaConGemini(base64, item.mimeType, item.fileName);

        // Controllo duplicato semantico (stessa data e stesso titolo) se l'hash non aveva già trovato corrispondenza
        const duplicatoSemantico =
          eventoDuplicato ||
          eventi.find(
            (ev) =>
              ev.dataISO !== 'Non indicato' &&
              ev.dataISO === datiEstratti.dataISO &&
              (ev.titolo || '').trim().toLowerCase() === (datiEstratti.titolo || '').trim().toLowerCase()
          );

        setUploadQueue((prev) =>
          prev.map((q) =>
            q.queueId === item.queueId
              ? {
                  ...q,
                  status: 'ready',
                  fileHash,
                  duplicateOf: duplicatoSemantico || null,
                  actionMode: duplicatoSemantico ? 'update' : 'new',
                  posterPreviewDataUrl: archivablePosterUrl,
                  extracted: datiEstratti
                }
              : q
          )
        );
      } catch (err) {
        setUploadQueue((prev) =>
          prev.map((q) =>
            q.queueId === item.queueId
              ? {
                  ...q,
                  status: 'error',
                  errorMsg: 'Errore durante la lettura OCR/AI della locandina: ' + (err.message || 'Riprova')
                }
              : q
          )
        );
      }
    }
  };

  const aggiornaCampoCoda = (queueId, field, value) => {
    setUploadQueue((prev) =>
      prev.map((q) => {
        if (q.queueId !== queueId || !q.extracted) return q;
        const updated = { ...q.extracted, [field]: value };
        if (field === 'dataISO') {
          updated.giornoSettimana = calcolaGiornoSettimana(value);
        }
        return { ...q, extracted: updated };
      })
    );
  };

  const confermaInserimentoDaCoda = async (item) => {
    if (!item.extracted) return;
    const payloadEvento = {
      dataISO: item.extracted.dataISO || 'Non indicato',
      giornoSettimana: calcolaGiornoSettimana(item.extracted.dataISO),
      orario: item.extracted.orario || 'Non indicato',
      citta: item.extracted.citta || 'Non indicato',
      sede: item.extracted.sede || 'Non indicato',
      tipologia: item.extracted.tipologia || 'Incontro istituzionale',
      titolo: item.extracted.titolo || 'Non indicato',
      descrizione: item.extracted.descrizione || 'Non indicato',
      organizzatore: item.extracted.organizzatore || 'Non indicato',
      invitoSpecifico: item.extracted.invitoSpecifico || 'Non indicato',
      rsvpTesto: item.extracted.rsvpTesto ?? '',
      rsvpLink: item.extracted.rsvpLink ?? '',
      avvisiVerifica: item.extracted.avvisiVerifica || [],
      posterDataUrl: item.posterPreviewDataUrl || '',
      posterMimeType: item.mimeType || 'image/jpeg',
      posterFileName: item.fileName || 'locandina',
      posterHash: item.fileHash || '',
      updatedAt: new Date().toISOString()
    };

    try {
      if (db && user) {
        if (item.actionMode === 'update' && item.duplicateOf?.id) {
          const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'institutional_events', item.duplicateOf.id);
          await updateDoc(docRef, payloadEvento);
          mostraNotifica('Appuntamento esistente aggiornato con successo.');
        } else {
          const newId = crypto.randomUUID();
          const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'institutional_events', newId);
          await setDoc(docRef, { ...payloadEvento, createdAt: new Date().toISOString() });
          mostraNotifica('Nuovo appuntamento inserito nell\'agenda istituzionale.');
        }
      } else {
        // Fallback in-memory qualora Firebase non sia configurato nell'ambiente locale
        const newId = item.actionMode === 'update' && item.duplicateOf?.id ? item.duplicateOf.id : crypto.randomUUID();
        setEventi((prev) => {
          const filtered = prev.filter((e) => e.id !== newId);
          return [...filtered, { id: newId, ...payloadEvento }];
        });
        mostraNotifica('Appuntamento salvato nell\'agenda.');
      }

      setUploadQueue((prev) => prev.filter((q) => q.queueId !== item.queueId));
    } catch (err) {
      mostraNotifica('Errore durante il salvataggio: ' + err.message, 'error');
    }
  };

  // ============================================================================
  // CREAZIONE MANUALE, MODIFICA, SOSTITUZIONE LOCANDINA ED ELIMINAZIONE
  // ============================================================================
  const apriNuovoEventoManuale = () => {
    const oggi = getTodayRomeISO();
    setEditingEvent({
      isNew: true,
      dataISO: oggi,
      giornoSettimana: calcolaGiornoSettimana(oggi),
      orario: '10:00',
      citta: '',
      sede: '',
      tipologia: 'Incontro istituzionale',
      titolo: '',
      descrizione: '',
      organizzatore: '',
      invitoSpecifico: 'Non indicato',
      rsvpTesto: '',
      rsvpLink: '',
      posterDataUrl: '',
      posterFileName: '',
      posterMimeType: '',
      posterHash: ''
    });
  };

  const salvaEventoModificato = async (e) => {
    e.preventDefault();
    if (!editingEvent) return;

    const record = {
      dataISO: editingEvent.dataISO || 'Non indicato',
      giornoSettimana: calcolaGiornoSettimana(editingEvent.dataISO),
      orario: editingEvent.orario?.trim() || 'Non indicato',
      citta: editingEvent.citta?.trim() || 'Non indicato',
      sede: editingEvent.sede?.trim() || 'Non indicato',
      tipologia: editingEvent.tipologia || 'Incontro istituzionale',
      titolo: editingEvent.titolo?.trim() || 'Non indicato',
      descrizione: editingEvent.descrizione?.trim() || 'Non indicato',
      organizzatore: editingEvent.organizzatore?.trim() || 'Non indicato',
      invitoSpecifico: editingEvent.invitoSpecifico?.trim() || 'Non indicato',
      rsvpTesto: editingEvent.rsvpTesto?.trim() ?? '',
      rsvpLink: editingEvent.rsvpLink?.trim() ?? '',
      posterDataUrl: editingEvent.posterDataUrl || '',
      posterFileName: editingEvent.posterFileName || '',
      posterMimeType: editingEvent.posterMimeType || '',
      posterHash: editingEvent.posterHash || '',
      updatedAt: new Date().toISOString()
    };

    try {
      if (db && user) {
        if (editingEvent.isNew) {
          const newId = crypto.randomUUID();
          await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'institutional_events', newId), {
            ...record,
            createdAt: new Date().toISOString()
          });
          mostraNotifica('Appuntamento aggiunto manualmente.');
        } else {
          await updateDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'institutional_events', editingEvent.id),
            record
          );
          mostraNotifica('Modifiche salvate in modo permanente.');
        }
      } else {
        const id = editingEvent.isNew ? crypto.randomUUID() : editingEvent.id;
        setEventi((prev) => [...prev.filter((ev) => ev.id !== id), { id, ...record }]);
        mostraNotifica('Appuntamento salvato.');
      }
      setEditingEvent(null);
    } catch (err) {
      mostraNotifica('Errore nel salvataggio: ' + err.message, 'error');
    }
  };

  const sostituisciLocandinaInModifica = async (file) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const hash = await calcolaHashFile(buf);
      const { dataUrl } = await fileToRawBase64(file);
      let storedUrl = dataUrl;
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        storedUrl = await comprimiImmagineBase64(dataUrl, 1100, 0.76);
      } else if (dataUrl.length >= 720000) {
        storedUrl = 'PDF_LARGE_DOCUMENT';
      }
      setEditingEvent((prev) => ({
        ...prev,
        posterDataUrl: storedUrl,
        posterFileName: file.name,
        posterMimeType: file.type || 'image/jpeg',
        posterHash: hash
      }));
      mostraNotifica('Nuova locandina allegata alla scheda.');
    } catch (err) {
      mostraNotifica('Impossibile allegare il file selezionato.', 'error');
    }
  };

  const confermaEliminazione = async () => {
    if (!deletingEvent) return;
    try {
      if (db && user) {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'institutional_events', deletingEvent.id));
      } else {
        setEventi((prev) => prev.filter((e) => e.id !== deletingEvent.id));
      }
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingEvent.id);
        return next;
      });
      setDeletingEvent(null);
      mostraNotifica('Appuntamento eliminato definitivamente.');
    } catch (err) {
      mostraNotifica('Errore durante l\'eliminazione: ' + err.message, 'error');
    }
  };

  // ============================================================================
  // SELEZIONE MULTIPLA ED ESPORTAZIONE WORD (.DOCX) E PDF
  // ============================================================================
  const toggleSelectEvent = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllList = (lista) => {
    const allSelected = lista.length > 0 && lista.every((ev) => selectedIds.has(ev.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        lista.forEach((ev) => next.delete(ev.id));
      } else {
        lista.forEach((ev) => next.add(ev.id));
      }
      return next;
    });
  };

  const { eventiDaEsportare, etichettaModalitaExport } = useMemo(() => {
    switch (exportMode) {
      case 'programma':
        return {
          eventiDaEsportare: eventiInProgramma,
          etichettaModalitaExport: 'Eventi in programma (Odierni e Futuri)'
        };
      case 'archivio':
        return {
          eventiDaEsportare: [...eventiArchivio].reverse(), // ordine cronologico
          etichettaModalitaExport: 'Archivio storico eventi trascorsi'
        };
      case 'completo':
        return {
          eventiDaEsportare: tuttiOrdinati,
          etichettaModalitaExport: 'Archivio completo (Tutti gli appuntamenti)'
        };
      case 'selezionati':
        return {
          eventiDaEsportare: tuttiOrdinati.filter((ev) => selectedIds.has(ev.id)),
          etichettaModalitaExport: `Eventi selezionati (${selectedIds.size})`
        };
      default:
        return { eventiDaEsportare: eventiInProgramma, etichettaModalitaExport: 'Eventi in programma' };
    }
  }, [exportMode, eventiInProgramma, eventiArchivio, tuttiOrdinati, selectedIds]);

  const scaricaWordDocx = () => {
    const blob = creaVeroDocxBlob(eventiDaEsportare, etichettaModalitaExport, todayRome);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Agenda_Istituzionale_${exportMode}_${todayRome}.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    mostraNotifica('Documento Word (.docx) generato e scaricato.');
  };

  const scaricaPdfStampa = () => {
    const htmlDoc = costruisciHtmlDocumentoIstituzionale(eventiDaEsportare, etichettaModalitaExport, todayRome);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const docIframe = iframe.contentWindow.document;
    docIframe.open();
    docIframe.write(htmlDoc);
    docIframe.close();

    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 2000);
    }, 450);
  };

  // ============================================================================
  // BACKUP / MIGRAZIONE DATI JSON + PACCHETTO ZIP NETLIFY AUTONOMO
  // ============================================================================
  const esportaBackupJson = () => {
    const backup = {
      app: 'Agenda Appuntamenti Istituzionali',
      exportedAt: new Date().toISOString(),
      timezone: 'Europe/Rome',
      totaleEventi: eventi.length,
      eventi
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_Agenda_Istituzionale_${todayRome}.json`;
    a.click();
    URL.revokeObjectURL(url);
    mostraNotifica('Backup JSON completo esportato.');
  };

  const importaBackupJson = async (file) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const lista = Array.isArray(parsed) ? parsed : parsed.eventi;
      if (!Array.isArray(lista)) throw new Error('Formato file JSON non valido.');

      let count = 0;
      for (const ev of lista) {
        const id = ev.id || crypto.randomUUID();
        const clean = { ...ev };
        delete clean.id;
        clean.giornoSettimana = calcolaGiornoSettimana(clean.dataISO);
        if (db && user) {
          await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'institutional_events', id), clean);
        } else {
          setEventi((prev) => [...prev.filter((x) => x.id !== id), { id, ...clean }]);
        }
        count++;
      }
      mostraNotifica(`Importati e sincronizzati ${count} appuntamenti.`);
    } catch (err) {
      mostraNotifica('Errore importazione JSON: ' + err.message, 'error');
    }
  };

  const scaricaPacchettoZipNetlify = () => {
    const packageJson = JSON.stringify(
      {
        name: 'agenda-appuntamenti-istituzionali',
        private: true,
        version: '1.0.0',
        type: 'module',
        scripts: {
          dev: 'vite',
          build: 'vite build',
          preview: 'vite preview'
        },
        dependencies: {
          firebase: '^11.6.1',
          'lucide-react': '^0.475.0',
          react: '^18.3.1',
          'react-dom': '^18.3.1'
        },
        devDependencies: {
          '@vitejs/plugin-react': '^4.3.4',
          autoprefixer: '^10.4.20',
          postcss: '^8.4.49',
          tailwindcss: '^3.4.17',
          vite: '^6.0.5'
        }
      },
      null,
      2
    );

    const netlifyToml = `[build]
  command = "npm run build"
  publish = "dist"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
`;

    const indexHtml = `<!DOCTYPE html>
<html lang="it">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Agenda Appuntamenti Istituzionali</title>
  </head>
  <body class="bg-slate-50 text-slate-900">
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>`;

    const viteConfig = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
`;

    const readmeMd = `# Agenda Appuntamenti Istituzionali - Guida al Deploy Autonomo (Netlify)

## 1. Indipendenza totale da Claude / Assistenti esterni
Questa applicazione è **100% autonoma** e non dipende da alcuna sessione o servizio Claude.
Utilizza:
- **React + Tailwind CSS** per l'interfaccia responsive (PC, Tablet, Smartphone).
- **Google Gemini API (gemini-3-flash-preview)** per la lettura OCR multimodale di immagini JPG/PNG e documenti PDF.
- **Google Firebase (Auth + Cloud Firestore)** per il salvataggio permanente e la sincronizzazione multi-dispositivo.

## 2. Pubblicazione su Netlify con Link Stabile
1. Crea un progetto gratuito su [Firebase Console](https://console.firebase.google.com/), attiva **Authentication (Anonima)** e **Cloud Firestore**.
2. Ottieni una chiave API Gemini gratuita su [Google AI Studio](https://aistudio.google.com/).
3. Carica questa cartella su GitHub o trascinala su **Netlify**.
4. Nelle variabili d'ambiente di Netlify (\`Site configuration -> Environment variables\`) imposta:
   - \`VITE_FIREBASE_CONFIG\` (JSON della tua configurazione Firebase)
   - \`VITE_GEMINI_API_KEY\` (La tua chiave Gemini API)

## 3. Migrazione dei Dati Salvati
1. Dall'applicazione attuale apri la scheda **Impostazioni & Backup** e clicca **Esporta Backup JSON Completo** (incluso nella cartella \`backup/dati_attuali.json\` di questo ZIP).
2. Nella nuova installazione su Netlify apri **Impostazioni & Backup -> Importa Backup JSON** e seleziona il file per ritrovare istantaneamente tutti gli eventi e le locandine.
`;

    const backupAttuale = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totaleEventi: eventi.length,
        eventi
      },
      null,
      2
    );

    const zipBlob = creaZipBlob([
      { path: 'package.json', content: packageJson },
      { path: 'netlify.toml', content: netlifyToml },
      { path: 'vite.config.js', content: viteConfig },
      { path: 'index.html', content: indexHtml },
      { path: 'README_DEPLOY_E_MIGRAZIONE.md', content: readmeMd },
      { path: 'backup/dati_agenda_istituzionale.json', content: backupAttuale }
    ]);

    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Progetto_Agenda_Istituzionale_Netlify_${todayRome}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    mostraNotifica('Archivio ZIP completo (configurazione Netlify + Backup dati) scaricato.');
  };

  // ============================================================================
  // GESTIONE PIN DI ACCESSO RISERVATO
  // ============================================================================
  const verificaPinAccesso = async (e) => {
    e.preventDefault();
    const buf = new TextEncoder().encode(pinInput.trim());
    const hash = await calcolaHashFile(buf);
    if (hash === securityConfig.pinHash) {
      setIsUnlocked(true);
      setPinError('');
      setPinInput('');
    } else {
      setPinError('Codice PIN errato. Riprovare.');
    }
  };

  const impostaNuovoPin = async (attiva) => {
    if (!db || !user) {
      mostraNotifica('Impostazione PIN disponibile solo con connessione Cloud attiva.', 'error');
      return;
    }
    try {
      const ref = doc(db, 'artifacts', appId, 'public', 'data', 'app_settings', 'security');
      if (!attiva) {
        await setDoc(ref, { enabled: false, pinHash: '' });
        setIsUnlocked(true);
        mostraNotifica('Blocco con codice PIN disattivato.');
      } else {
        if (newPin.trim().length < 4) {
          mostraNotifica('Inserire un codice PIN o Password di almeno 4 caratteri.', 'error');
          return;
        }
        const buf = new TextEncoder().encode(newPin.trim());
        const hash = await calcolaHashFile(buf);
        await setDoc(ref, { enabled: true, pinHash: hash });
        setNewPin('');
        setIsUnlocked(true);
        mostraNotifica('Accesso riservato con PIN attivato su tutti i dispositivi.');
      }
    } catch (err) {
      mostraNotifica('Errore salvataggio impostazioni sicurezza.', 'error');
    }
  };

  // ============================================================================
  // SCHERMATA DI ACCESSO RISERVATO (SE ATTIVATO)
  // ============================================================================
  if (!isUnlocked && securityConfig.enabled) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 border-t-4 border-blue-800">
          <div className="w-14 h-14 rounded-xl bg-blue-900 text-white flex items-center justify-center mx-auto mb-4 shadow-md">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-center text-slate-900">
            Agenda Appuntamenti Istituzionali
          </h1>
          <p className="text-sm text-slate-500 text-center mt-1 mb-6">
            Accesso riservato alla Segreteria Istituzionale. Inserire la password o il codice PIN.
          </p>
          <form onSubmit={verificaPinAccesso} className="space-y-4">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Codice PIN / Password..."
              autoFocus
              className="w-full px-4 py-3 border border-slate-300 rounded-xl text-center text-lg tracking-widest focus:ring-2 focus:ring-blue-800 focus:outline-none"
            />
            {pinError && (
              <p className="text-xs text-red-600 font-medium text-center">{pinError}</p>
            )}
            <button
              type="submit"
              className="w-full py-3 bg-blue-900 hover:bg-blue-800 text-white font-semibold rounded-xl transition shadow-md flex items-center justify-center gap-2"
            >
              <Unlock className="w-4 h-4" />
              Sblocca Agenda
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ============================================================================
  // COMPONENTE GRIGLIA A 9 COLONNE ESATTE (RIUTILIZZATO PER PROGRAMMA E ARCHIVIO)
  // ============================================================================
  const renderGrigliaEventi = (lista, isArchivio = false) => {
    const tuttiSelezionati = lista.length > 0 && lista.every((ev) => selectedIds.has(ev.id));

    if (loadingDb) {
      return (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <RefreshCw className="w-8 h-8 text-blue-800 animate-spin mx-auto mb-3" />
          <p className="text-slate-600 font-medium">Sincronizzazione database istituzionale in corso...</p>
        </div>
      );
    }

    if (lista.length === 0) {
      return (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <Calendar className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-800">
            {isArchivio
              ? 'Nessun evento presente nell\'Archivio storico'
              : 'Nessun appuntamento attualmente in programma'}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {isArchivio
              ? 'Gli appuntamenti la cui data è trascorsa rispetto alla giornata odierna vengono trasferiti automaticamente in questa sezione.'
              : 'Carica una o più locandine (JPG, PNG, PDF) per compilare automaticamente la griglia oppure inserisci un evento manuale.'}
          </p>
          {!isArchivio && (
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                onClick={() => setActiveTab('carica')}
                className="px-4 py-2.5 bg-blue-900 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition inline-flex items-center gap-2"
              >
                <Upload className="w-4 h-4" />
                Carica Locandine
              </button>
              <button
                onClick={apriNuovoEventoManuale}
                className="px-4 py-2.5 bg-slate-100 text-slate-800 text-sm font-semibold rounded-lg hover:bg-slate-200 transition inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Nuovo Evento Manuale
              </button>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Vista Tabellare Completa a 9 Colonne */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1220px]">
            <thead>
              <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                <th className="py-3.5 px-3 w-10 text-center border-r border-slate-700">
                  <button
                    onClick={() => toggleSelectAllList(lista)}
                    title="Seleziona/Deseleziona tutti"
                    className="text-white hover:text-blue-200"
                  >
                    {tuttiSelezionati ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                  </button>
                </th>
                <th className="py-3.5 px-3 w-24 border-r border-slate-700">1. Giorno</th>
                <th className="py-3.5 px-3 w-28 border-r border-slate-700">2. Data</th>
                <th className="py-3.5 px-3 w-20 border-r border-slate-700">3. Orario</th>
                <th className="py-3.5 px-3 w-44 border-r border-slate-700">4. Luogo</th>
                <th className="py-3.5 px-3 w-36 border-r border-slate-700">5. Tipologia</th>
                <th className="py-3.5 px-3 min-w-[260px] border-r border-slate-700">6. Titolo e descrizione</th>
                <th className="py-3.5 px-3 w-44 border-r border-slate-700">7. Proponente / Organizzatore</th>
                <th className="py-3.5 px-3 w-40 border-r border-slate-700">8. Invito specifico</th>
                <th className="py-3.5 px-3 w-44 border-r border-slate-700">9. RSVP / Iscrizione</th>
                <th className="py-3.5 px-3 w-28 text-center">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {lista.map((ev) => {
                const isToday = ev.dataISO === todayRome;
                const isSelected = selectedIds.has(ev.id);
                const giorno = calcolaGiornoSettimana(ev.dataISO);

                return (
                  <tr
                    key={ev.id}
                    className={`transition hover:bg-blue-50/40 ${
                      isSelected ? 'bg-blue-50/70' : isToday ? 'bg-amber-50/40' : 'bg-white'
                    }`}
                  >
                    {/* Selezione */}
                    <td className="py-3.5 px-3 align-top text-center border-r border-slate-100">
                      <button
                        onClick={() => toggleSelectEvent(ev.id)}
                        className="text-slate-500 hover:text-blue-800 mt-0.5"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-blue-800" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </td>

                    {/* 1. Giorno della settimana */}
                    <td className="py-3.5 px-3 align-top font-medium text-slate-700 lowercase border-r border-slate-100">
                      {giorno}
                      {isToday && (
                        <span className="block mt-1 inline-block px-1.5 py-0.5 text-[10px] font-bold uppercase bg-amber-100 text-amber-900 rounded">
                          Oggi
                        </span>
                      )}
                    </td>

                    {/* 2. Data */}
                    <td className="py-3.5 px-3 align-top font-bold text-slate-900 whitespace-nowrap border-r border-slate-100">
                      {formattaDataItaliana(ev.dataISO)}
                    </td>

                    {/* 3. Orario */}
                    <td className="py-3.5 px-3 align-top text-slate-800 font-medium whitespace-nowrap border-r border-slate-100">
                      {ev.orario || 'Non indicato'}
                    </td>

                    {/* 4. Luogo: Città sopra e Sede specifica nella riga sottostante */}
                    <td className="py-3.5 px-3 align-top border-r border-slate-100">
                      <div className="font-bold text-slate-900 leading-snug">
                        {ev.citta || 'Non indicato'}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 leading-snug">
                        {ev.sede || 'Non indicato'}
                      </div>
                    </td>

                    {/* 5. Tipologia dell'evento */}
                    <td className="py-3.5 px-3 align-top border-r border-slate-100">
                      <span className="inline-block px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 text-blue-900 border border-blue-200">
                        {ev.tipologia || 'Non indicato'}
                      </span>
                    </td>

                    {/* 6. Titolo e descrizione */}
                    <td className="py-3.5 px-3 align-top border-r border-slate-100">
                      <div className="font-bold text-slate-900 leading-snug">
                        {ev.titolo || 'Non indicato'}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {ev.descrizione || 'Non indicato'}
                      </p>
                      {ev.avvisiVerifica && ev.avvisiVerifica.length > 0 && (
                        <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          Verifica segnalata
                        </div>
                      )}
                    </td>

                    {/* 7. Proponente/Organizzatore */}
                    <td className="py-3.5 px-3 align-top text-xs font-medium text-slate-800 leading-snug border-r border-slate-100">
                      {ev.organizzatore || 'Non indicato'}
                    </td>

                    {/* 8. Invito specifico */}
                    <td className="py-3.5 px-3 align-top text-xs text-slate-700 leading-snug border-r border-slate-100">
                      {ev.invitoSpecifico && ev.invitoSpecifico !== 'Non indicato' ? (
                        <span className="inline-block bg-emerald-50 text-emerald-900 border border-emerald-200 px-2 py-1 rounded font-medium">
                          {ev.invitoSpecifico}
                        </span>
                      ) : (
                        <span className="text-slate-400">Non indicato</span>
                      )}
                    </td>

                    {/* 9. RSVP / Iscrizione (vuota se non prevista) */}
                    <td className="py-3.5 px-3 align-top border-r border-slate-100">
                      <RenderRsvpConLink text={ev.rsvpTesto} linkUrl={ev.rsvpLink} />
                    </td>

                    {/* Azioni */}
                    <td className="py-3.5 px-2 align-top text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => setViewingEvent(ev)}
                          title="Visualizza dettaglio e locandina originale"
                          className="p-1.5 rounded-lg text-slate-600 hover:text-blue-900 hover:bg-blue-100 transition"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setEditingEvent({ ...ev, isNew: false })}
                          title="Modifica evento o sostituisci locandina"
                          className="p-1.5 rounded-lg text-slate-600 hover:text-amber-800 hover:bg-amber-100 transition"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeletingEvent(ev)}
                          title="Elimina evento"
                          className="p-1.5 rounded-lg text-slate-600 hover:text-red-700 hover:bg-red-100 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {ev.posterDataUrl && (
                        <button
                          onClick={() => setViewingEvent(ev)}
                          className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-blue-800 hover:underline"
                        >
                          <ImageIcon className="w-3 h-3" />
                          Locandina
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* NOTIFICA TOAST */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl border flex items-center gap-2.5 text-sm font-medium transition-all ${
            toast.tipo === 'error'
              ? 'bg-red-900 text-white border-red-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.tipo === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.messaggio}</span>
        </div>
      )}

      {/* INTESTAZIONE ISTITUZIONALE */}
      <header className="bg-slate-900 text-white border-b-4 border-blue-700 shadow-md">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-blue-800 border border-blue-600 flex items-center justify-center shadow-inner shrink-0">
              <Building2 className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                  Agenda Appuntamenti Istituzionali
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-900/70 text-emerald-200 border border-emerald-700">
                  <Database className="w-3 h-3" />
                  Cloud Sincronizzato
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Catalogazione automatica locandine OCR + AI &bull; Data odierna (Europe/Rome):{' '}
                <strong className="text-white capitalize">
                  {calcolaGiornoSettimana(todayRome)} {formattaDataItaliana(todayRome)}
                </strong>
              </p>
            </div>
          </div>

          {/* Pulsanti Azione Rapida Header */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab('carica')}
              className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs sm:text-sm font-semibold transition inline-flex items-center gap-1.5 shadow-sm"
            >
              <Upload className="w-4 h-4" />
              Carica Locandine
              {uploadQueue.length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 bg-amber-400 text-slate-950 rounded-full text-xs font-bold">
                  {uploadQueue.length}
                </span>
              )}
            </button>
            <button
              onClick={apriNuovoEventoManuale}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs sm:text-sm font-semibold transition inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Nuovo Manuale
            </button>
            <button
              onClick={scaricaWordDocx}
              className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs sm:text-sm font-semibold transition inline-flex items-center gap-1.5 shadow-sm"
            >
              <FileDown className="w-4 h-4" />
              ESPORTA WORD (.docx)
            </button>
            <button
              onClick={scaricaPdfStampa}
              className="px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs sm:text-sm font-semibold transition inline-flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" />
              ESPORTA PDF
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-6">
        {dbError && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{dbError}</span>
          </div>
        )}

        {/* DASHBOARD ISTITUZIONALE SUPERIORE */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: Eventi in programma */}
          <div
            onClick={() => setActiveTab('programma')}
            className="cursor-pointer bg-white rounded-xl p-5 border border-slate-200 shadow-sm hover:border-blue-400 transition flex items-center justify-between"
          >
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-800">
                Eventi in Programma
              </span>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">
                {eventiInProgramma.length}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Appuntamenti odierni e futuri attivi
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-800 flex items-center justify-center">
              <Calendar className="w-6 h-6" />
            </div>
          </div>

          {/* Card 2: Prossimo appuntamento */}
          <div
            onClick={() => prossimoAppuntamento && setViewingEvent(prossimoAppuntamento)}
            className={`bg-white rounded-xl p-5 border border-slate-200 shadow-sm transition flex flex-col justify-between ${
              prossimoAppuntamento ? 'cursor-pointer hover:border-blue-400' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Prossimo Appuntamento in Calendario
              </span>
              <Clock className="w-4 h-4 text-emerald-700" />
            </div>
            {prossimoAppuntamento ? (
              <div className="mt-2">
                <div className="font-bold text-slate-900 text-sm line-clamp-1">
                  {prossimoAppuntamento.titolo}
                </div>
                <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-semibold text-blue-900 capitalize">
                    {calcolaGiornoSettimana(prossimoAppuntamento.dataISO)}{' '}
                    {formattaDataItaliana(prossimoAppuntamento.dataISO)}
                  </span>
                  <span>&bull; Ore {prossimoAppuntamento.orario}</span>
                  <span>&bull; {prossimoAppuntamento.citta}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400 mt-2">
                Nessun appuntamento imminente registrato.
              </p>
            )}
          </div>

          {/* Card 3: Archivio storico */}
          <div
            onClick={() => setActiveTab('archivio')}
            className="cursor-pointer bg-white rounded-xl p-5 border border-slate-200 shadow-sm hover:border-slate-400 transition flex items-center justify-between"
          >
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Archivio Storico Eventi
              </span>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">
                {eventiArchivio.length}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Appuntamenti trascorsi conservati integralmente
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Archive className="w-6 h-6" />
            </div>
          </div>
        </section>

        {/* BARRA DI NAVIGAZIONE SEZIONI */}
        <nav className="bg-white rounded-xl border border-slate-200 p-1.5 shadow-sm flex flex-wrap gap-1">
          <button
            onClick={() => setActiveTab('programma')}
            className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'programma'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Calendar className="w-4 h-4" />
            Eventi in programma ({eventiInProgramma.length})
          </button>

          <button
            onClick={() => setActiveTab('carica')}
            className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'carica'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Carica Locandine (OCR + AI)
            {uploadQueue.length > 0 && (
              <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-amber-400 text-slate-950 font-bold">
                {uploadQueue.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('archivio')}
            className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'archivio'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Archive className="w-4 h-4" />
            Archivio eventi ({eventiArchivio.length})
          </button>

          <button
            onClick={() => setActiveTab('esporta')}
            className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-2 ${
              activeTab === 'esporta'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Download className="w-4 h-4" />
            Esportazione Word / PDF
            {selectedIds.size > 0 && (
              <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-blue-600 text-white font-bold">
                {selectedIds.size} sel.
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('impostazioni')}
            className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-2 ml-auto ${
              activeTab === 'impostazioni'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Settings className="w-4 h-4" />
            Sicurezza, Backup & Codice Sorgente
          </button>
        </nav>

        {/* =====================================================================
            SEZIONE 1: CARICA LOCANDINE & VERIFICA SCHEDE PRECOMPILATE AI
           ===================================================================== */}
        {activeTab === 'carica' && (
          <section className="space-y-6">
            {/* Drag & Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) {
                  gestisciFileCaricati(e.dataTransfer.files);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center transition ${
                isDragging
                  ? 'border-blue-700 bg-blue-50'
                  : 'border-slate-300 bg-white hover:border-blue-600 hover:bg-slate-50/80'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    gestisciFileCaricati(e.target.files);
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />
              <div className="w-16 h-16 rounded-2xl bg-blue-900 text-white flex items-center justify-center mx-auto mb-4 shadow-md">
                <Upload className="w-8 h-8" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                Trascina qui una o più locandine istituzionali oppure clicca per selezionarle
              </h2>
              <p className="text-sm text-slate-600 mt-1 max-w-2xl mx-auto">
                Formati supportati: <strong>JPG, JPEG, PNG, PDF</strong> (caricamento singolo o multiplo simultaneo).
                Il motore OCR + Intelligenza Artificiale leggerà automaticamente il testo, riconoscerà date, luoghi, organizzatori principali, inviti specifici e modalità RSVP proponendoti la scheda precompilata per la verifica.
              </p>
            </div>

            {/* Elenco schede estratte in attesa di verifica e conferma */}
            {uploadQueue.length > 0 && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-blue-800" />
                    Schede estratte dalle locandine da verificare ({uploadQueue.length})
                  </h3>
                </div>

                {uploadQueue.map((item) => (
                  <div
                    key={item.queueId}
                    className="bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden"
                  >
                    <div className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <FileText className="w-4 h-4 text-blue-300" />
                        <span>{item.fileName}</span>
                      </div>
                      <button
                        onClick={() =>
                          setUploadQueue((prev) => prev.filter((q) => q.queueId !== item.queueId))
                        }
                        className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1"
                      >
                        <X className="w-4 h-4" /> Annulla scheda
                      </button>
                    </div>

                    {item.status === 'analyzing' && (
                      <div className="p-10 text-center">
                        <RefreshCw className="w-8 h-8 text-blue-800 animate-spin mx-auto mb-3" />
                        <p className="font-semibold text-slate-800">
                          Lettura OCR e analisi semantica istituzionale in corso...
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          Estrazione di data, orario, sede, proponente principale, inviti e regole RSVP senza alterazioni.
                        </p>
                      </div>
                    )}

                    {item.status === 'error' && (
                      <div className="p-6 bg-red-50 text-red-800 text-sm flex items-center gap-3">
                        <AlertTriangle className="w-6 h-6 shrink-0" />
                        <div>
                          <div className="font-bold">Analisi non riuscita</div>
                          <div>{item.errorMsg}</div>
                        </div>
                      </div>
                    )}

                    {item.status === 'ready' && item.extracted && (
                      <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                        {/* Colonna Anteprima Locandina Originale */}
                        <div className="lg:col-span-4 flex flex-col">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                            Anteprima Locandina Originale
                          </span>
                          <div className="border border-slate-200 rounded-xl bg-slate-100 p-2 flex-1 flex items-center justify-center min-h-[280px] max-h-[520px] overflow-auto">
                            {item.mimeType === 'application/pdf' ||
                            item.fileName.toLowerCase().endsWith('.pdf') ? (
                              item.posterPreviewDataUrl &&
                              item.posterPreviewDataUrl !== 'PDF_LARGE_DOCUMENT' ? (
                                <iframe
                                  src={item.posterPreviewDataUrl}
                                  title={item.fileName}
                                  className="w-full h-[440px] rounded bg-white"
                                />
                              ) : (
                                <div className="text-center p-6">
                                  <FileText className="w-12 h-12 text-blue-800 mx-auto mb-2" />
                                  <p className="text-sm font-semibold text-slate-800">{item.fileName}</p>
                                  <p className="text-xs text-slate-500 mt-1">
                                    Documento PDF analizzato integralmente dall&apos;AI
                                  </p>
                                </div>
                              )
                            ) : (
                              <img
                                src={item.posterPreviewDataUrl}
                                alt={item.fileName}
                                className="max-h-[480px] w-auto object-contain rounded shadow-sm"
                              />
                            )}
                          </div>
                        </div>

                        {/* Colonna Scheda Precompilata Modificabile */}
                        <div className="lg:col-span-8 space-y-4">
                          {/* Segnalazione Duplicato */}
                          {item.duplicateOf && (
                            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 text-xs text-amber-950 space-y-2">
                              <div className="font-bold flex items-center gap-1.5 text-sm">
                                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                                Locandina o evento già presente in Agenda!
                              </div>
                              <p>
                                È stato rilevato un appuntamento corrispondente:{' '}
                                <strong>{item.duplicateOf.titolo}</strong> del{' '}
                                <strong>{formattaDataItaliana(item.duplicateOf.dataISO)}</strong>.
                              </p>
                              <div className="flex flex-wrap gap-3 pt-1">
                                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                                  <input
                                    type="radio"
                                    checked={item.actionMode === 'update'}
                                    onChange={() =>
                                      setUploadQueue((prev) =>
                                        prev.map((q) =>
                                          q.queueId === item.queueId ? { ...q, actionMode: 'update' } : q
                                        )
                                      )
                                    }
                                  />
                                  Aggiorna l&apos;evento esistente (consigliato - evita duplicati)
                                </label>
                                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                                  <input
                                    type="radio"
                                    checked={item.actionMode === 'new'}
                                    onChange={() =>
                                      setUploadQueue((prev) =>
                                        prev.map((q) =>
                                          q.queueId === item.queueId ? { ...q, actionMode: 'new' } : q
                                        )
                                      )
                                    }
                                  />
                                  Crea comunque come nuovo evento separato
                                </label>
                              </div>
                            </div>
                          )}

                          {/* Avvisi di verifica manuale rilevati dall'AI */}
                          {item.extracted.avvisiVerifica?.length > 0 && (
                            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-950">
                              <div className="font-bold flex items-center gap-1.5 mb-1">
                                <AlertTriangle className="w-4 h-4 text-blue-700 shrink-0" />
                                Segnalazioni per verifica manuale:
                              </div>
                              <ul className="list-disc list-inside space-y-0.5">
                                {item.extracted.avvisiVerifica.map((avv, idx) => (
                                  <li key={idx}>{avv}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Data Evento (YYYY-MM-DD)
                              </label>
                              <input
                                type="date"
                                value={
                                  /^\d{4}-\d{2}-\d{2}$/.test(item.extracted.dataISO)
                                    ? item.extracted.dataISO
                                    : ''
                                }
                                onChange={(e) =>
                                  aggiornaCampoCoda(
                                    item.queueId,
                                    'dataISO',
                                    e.target.value || 'Non indicato'
                                  )
                                }
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Giorno (calcolato autom.)
                              </label>
                              <input
                                type="text"
                                readOnly
                                value={calcolaGiornoSettimana(item.extracted.dataISO)}
                                className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-sm font-semibold lowercase text-slate-700"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Orario di inizio
                              </label>
                              <input
                                type="text"
                                value={item.extracted.orario}
                                onChange={(e) =>
                                  aggiornaCampoCoda(item.queueId, 'orario', e.target.value)
                                }
                                placeholder="es. 10:30 o Non indicato"
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Città
                              </label>
                              <input
                                type="text"
                                value={item.extracted.citta}
                                onChange={(e) =>
                                  aggiornaCampoCoda(item.queueId, 'citta', e.target.value)
                                }
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Sede specifica
                              </label>
                              <input
                                type="text"
                                value={item.extracted.sede}
                                onChange={(e) =>
                                  aggiornaCampoCoda(item.queueId, 'sede', e.target.value)
                                }
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Tipologia dell&apos;evento
                              </label>
                              <select
                                value={item.extracted.tipologia}
                                onChange={(e) =>
                                  aggiornaCampoCoda(item.queueId, 'tipologia', e.target.value)
                                }
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                              >
                                {TIPOLOGIE_EVENTO.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                                {!TIPOLOGIE_EVENTO.includes(item.extracted.tipologia) && (
                                  <option value={item.extracted.tipologia}>
                                    {item.extracted.tipologia}
                                  </option>
                                )}
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Titolo ufficiale dell&apos;evento
                            </label>
                            <input
                              type="text"
                              value={item.extracted.titolo}
                              onChange={(e) =>
                                aggiornaCampoCoda(item.queueId, 'titolo', e.target.value)
                              }
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Descrizione sintetica istituzionale
                            </label>
                            <textarea
                              rows={2}
                              value={item.extracted.descrizione}
                              onChange={(e) =>
                                aggiornaCampoCoda(item.queueId, 'descrizione', e.target.value)
                              }
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Proponente / Organizzatore principale (esclusi patrocini)
                              </label>
                              <input
                                type="text"
                                value={item.extracted.organizzatore}
                                onChange={(e) =>
                                  aggiornaCampoCoda(item.queueId, 'organizzatore', e.target.value)
                                }
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Invito specifico
                              </label>
                              <input
                                type="text"
                                value={item.extracted.invitoSpecifico}
                                onChange={(e) =>
                                  aggiornaCampoCoda(item.queueId, 'invitoSpecifico', e.target.value)
                                }
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                RSVP / Iscrizione (vuoto se non previsto)
                              </label>
                              <input
                                type="text"
                                value={item.extracted.rsvpTesto}
                                onChange={(e) =>
                                  aggiornaCampoCoda(item.queueId, 'rsvpTesto', e.target.value)
                                }
                                placeholder="Lasciare vuoto se non richiesto"
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Link diretto iscrizione (opzionale)
                              </label>
                              <input
                                type="text"
                                value={item.extracted.rsvpLink}
                                onChange={(e) =>
                                  aggiornaCampoCoda(item.queueId, 'rsvpLink', e.target.value)
                                }
                                placeholder="https://..."
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                              />
                            </div>
                          </div>

                          <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100">
                            <button
                              onClick={() => confermaInserimentoDaCoda(item)}
                              className="px-5 py-2.5 bg-blue-900 hover:bg-blue-800 text-white text-sm font-bold rounded-xl shadow-md transition inline-flex items-center gap-2"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              {item.actionMode === 'update' && item.duplicateOf
                                ? 'Conferma e Aggiorna Evento Esistente'
                                : 'Conferma e Inserisci in Agenda'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* =====================================================================
            BARRA DI RICERCA E FILTRI (PER PROGRAMMA E ARCHIVIO)
           ===================================================================== */}
        {(activeTab === 'programma' || activeTab === 'archivio') && (
          <section className="space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca per titolo, città, sede, organizzatore, invito o RSVP..."
                    className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-800 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowFilters((v) => !v)}
                    className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition inline-flex items-center gap-1.5 ${
                      showFilters ||
                      filterCitta ||
                      filterTipologia ||
                      filterOrganizzatore ||
                      filterDataDa ||
                      filterDataA
                        ? 'bg-blue-50 border-blue-300 text-blue-900'
                        : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Filter className="w-4 h-4" />
                    Filtri avanzati
                  </button>
                  {selectedIds.size > 0 && (
                    <button
                      onClick={() => {
                        setExportMode('selezionati');
                        setActiveTab('esporta');
                      }}
                      className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-blue-900 text-white hover:bg-blue-800 transition inline-flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4" />
                      Esporta {selectedIds.size} selezionati
                    </button>
                  )}
                </div>
              </div>

              {showFilters && (
                <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Città
                    </label>
                    <select
                      value={filterCitta}
                      onChange={(e) => setFilterCitta(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      <option value="">Tutte le città</option>
                      {opzioniFiltri.citta.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Tipologia
                    </label>
                    <select
                      value={filterTipologia}
                      onChange={(e) => setFilterTipologia(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      <option value="">Tutte le tipologie</option>
                      {TIPOLOGIE_EVENTO.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Organizzatore
                    </label>
                    <select
                      value={filterOrganizzatore}
                      onChange={(e) => setFilterOrganizzatore(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      <option value="">Tutti gli organizzatori</option>
                      {opzioniFiltri.organizzatori.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Da data
                    </label>
                    <input
                      type="date"
                      value={filterDataDa}
                      onChange={(e) => setFilterDataDa(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      A data
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={filterDataA}
                        onChange={(e) => setFilterDataA(e.target.value)}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                      />
                      {(filterCitta ||
                        filterTipologia ||
                        filterOrganizzatore ||
                        filterDataDa ||
                        filterDataA ||
                        searchQuery) && (
                        <button
                          onClick={() => {
                            setSearchQuery('');
                            setFilterCitta('');
                            setFilterTipologia('');
                            setFilterOrganizzatore('');
                            setFilterDataDa('');
                            setFilterDataA('');
                          }}
                          title="Azzera filtri"
                          className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {activeTab === 'programma' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                    Griglia Eventi in Programma &bull; Ordinamento Cronologico Automatico
                  </h2>
                  <span className="text-xs text-slate-500">
                    Include gli appuntamenti odierni ({formattaDataItaliana(todayRome)}) per l&apos;intera giornata e quelli futuri
                  </span>
                </div>
                {renderGrigliaEventi(programmaFiltrati, false)}
              </div>
            )}

            {activeTab === 'archivio' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                    Archivio Storico Eventi Trascorsi
                  </h2>
                  <span className="text-xs text-slate-500">
                    Trasferimento automatico dal giorno successivo alla data dell&apos;evento (Europe/Rome)
                  </span>
                </div>
                {renderGrigliaEventi(archivioFiltrati, true)}
              </div>
            )}
          </section>
        )}

        {/* =====================================================================
            SEZIONE 4: ESPORTAZIONE PROFESSIONALE WORD (.DOCX) E PDF + ANTEPRIMA
           ===================================================================== */}
        {activeTab === 'esporta' && (
          <section className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Esportazione Istituzionale Griglia Appuntamenti (Word .docx e PDF A4 Orizzontale)
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Seleziona l&apos;intervallo di appuntamenti da includere nel documento ufficiale. L&apos;impaginazione riproduce fedelmente le 9 colonne istituzionali con intestazioni ripetute su ogni pagina e collegamenti RSVP cliccabili.
                </p>
              </div>

              {/* Scelta delle 4 modalità richieste */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  {
                    id: 'programma',
                    title: '1. Eventi in programma',
                    desc: `Solo appuntamenti odierni e futuri (${eventiInProgramma.length})`
                  },
                  {
                    id: 'archivio',
                    title: '2. Archivio storico',
                    desc: `Solo appuntamenti già trascorsi (${eventiArchivio.length})`
                  },
                  {
                    id: 'completo',
                    title: '3. Archivio completo',
                    desc: `Tutti gli eventi presenti nel database (${tuttiOrdinati.length})`
                  },
                  {
                    id: 'selezionati',
                    title: '4. Solo eventi selezionati',
                    desc: `Appuntamenti spuntati nella griglia (${selectedIds.size})`
                  }
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setExportMode(m.id)}
                    className={`p-4 rounded-xl border-2 text-left transition ${
                      exportMode === m.id
                        ? 'border-blue-800 bg-blue-50/60'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="font-bold text-sm text-slate-900">{m.title}</div>
                    <div className="text-xs text-slate-600 mt-1">{m.desc}</div>
                  </button>
                ))}
              </div>

              {/* Pulsanti distinti ESPORTA WORD, ESPORTA PDF e ANTEPRIMA */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={scaricaWordDocx}
                  disabled={eventiDaEsportare.length === 0}
                  className="px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 text-white font-bold text-sm shadow-md transition inline-flex items-center gap-2"
                >
                  <FileDown className="w-5 h-5" />
                  ESPORTA WORD (.docx)
                </button>

                <button
                  onClick={scaricaPdfStampa}
                  disabled={eventiDaEsportare.length === 0}
                  className="px-6 py-3 rounded-xl bg-rose-700 hover:bg-rose-600 disabled:opacity-40 text-white font-bold text-sm shadow-md transition inline-flex items-center gap-2"
                >
                  <Printer className="w-5 h-5" />
                  ESPORTA PDF
                </button>

                <button
                  onClick={() => setShowExportPreview((v) => !v)}
                  className="px-5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-sm transition inline-flex items-center gap-2"
                >
                  <Eye className="w-4 h-4" />
                  {showExportPreview ? 'Nascondi Anteprima Documento' : 'Mostra Anteprima Documento'}
                </button>
              </div>

              {/* Anteprima fedele del documento prima del download */}
              {showExportPreview && (
                <div className="border-2 border-slate-300 rounded-xl overflow-hidden bg-white shadow-inner">
                  <div className="bg-slate-800 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
                    <span>ANTEPRIMA IMPAGINAZIONE A4 ORIZZONTALE — {etichettaModalitaExport}</span>
                    <span>{eventiDaEsportare.length} righe</span>
                  </div>
                  <div className="p-6 overflow-x-auto">
                    <div className="min-w-[1050px]">
                      <div className="border-b-2 border-blue-900 pb-3 mb-4">
                        <h3 className="text-lg font-bold uppercase text-slate-900">
                          Agenda Appuntamenti Istituzionali
                        </h3>
                        <p className="text-xs text-slate-600">
                          {etichettaModalitaExport} &bull; Aggiornamento del{' '}
                          {formattaDataItaliana(todayRome)}
                        </p>
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-blue-900 text-white uppercase">
                            <th className="border border-blue-900 p-2 text-left">Giorno</th>
                            <th className="border border-blue-900 p-2 text-left">Data</th>
                            <th className="border border-blue-900 p-2 text-left">Orario</th>
                            <th className="border border-blue-900 p-2 text-left">Luogo</th>
                            <th className="border border-blue-900 p-2 text-left">Tipologia</th>
                            <th className="border border-blue-900 p-2 text-left">Titolo e descrizione</th>
                            <th className="border border-blue-900 p-2 text-left">Proponente / Organizzatore</th>
                            <th className="border border-blue-900 p-2 text-left">Invito specifico</th>
                            <th className="border border-blue-900 p-2 text-left">RSVP / Iscrizione</th>
                          </tr>
                        </thead>
                        <tbody>
                          {eventiDaEsportare.map((ev, i) => (
                            <tr key={ev.id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                              <td className="border border-slate-300 p-2 align-top font-semibold lowercase">
                                {calcolaGiornoSettimana(ev.dataISO)}
                              </td>
                              <td className="border border-slate-300 p-2 align-top font-bold whitespace-nowrap">
                                {formattaDataItaliana(ev.dataISO)}
                              </td>
                              <td className="border border-slate-300 p-2 align-top whitespace-nowrap">
                                {ev.orario}
                              </td>
                              <td className="border border-slate-300 p-2 align-top">
                                <div className="font-bold">{ev.citta}</div>
                                <div className="text-slate-600">{ev.sede}</div>
                              </td>
                              <td className="border border-slate-300 p-2 align-top font-semibold text-blue-900">
                                {ev.tipologia}
                              </td>
                              <td className="border border-slate-300 p-2 align-top">
                                <div className="font-bold mb-0.5">{ev.titolo}</div>
                                <div className="text-slate-700">{ev.descrizione}</div>
                              </td>
                              <td className="border border-slate-300 p-2 align-top">{ev.organizzatore}</td>
                              <td className="border border-slate-300 p-2 align-top">{ev.invitoSpecifico}</td>
                              <td className="border border-slate-300 p-2 align-top">
                                <RenderRsvpConLink text={ev.rsvpTesto} linkUrl={ev.rsvpLink} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* =====================================================================
            SEZIONE 5: IMPOSTAZIONI SICUREZZA PIN, BACKUP JSON E EXPORT ZIP NETLIFY
           ===================================================================== */}
        {activeTab === 'impostazioni' && (
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Blocco 1: Accesso Riservato con PIN */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5">
                <Shield className="w-6 h-6 text-blue-800" />
                <h3 className="text-base font-bold text-slate-900">
                  Accesso Riservato con PIN / Password
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Proteggi l&apos;apertura dell&apos;agenda istituzionale tramite un codice riservato sincronizzato su tutti i dispositivi collegati.
              </p>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                <span>Stato protezione:</span>
                <span
                  className={`font-bold px-2 py-0.5 rounded ${
                    securityConfig.enabled
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {securityConfig.enabled ? 'ATTIVA' : 'DISATTIVATA'}
                </span>
              </div>
              <div className="space-y-2">
                <input
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Nuovo PIN o Password (min. 4 caratteri)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => impostaNuovoPin(true)}
                    className="flex-1 py-2 px-3 bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold rounded-lg transition"
                  >
                    Attiva / Aggiorna PIN
                  </button>
                  {securityConfig.enabled && (
                    <button
                      onClick={() => impostaNuovoPin(false)}
                      className="py-2 px-3 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold rounded-lg transition"
                    >
                      Disattiva
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Blocco 2: Migrazione Dati e Backup Permanente JSON */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5">
                <Database className="w-6 h-6 text-emerald-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Backup Completo &amp; Migrazione Dati
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Tutti gli appuntamenti e le locandine sono salvati permanentemente nel database Cloud. Puoi inoltre scaricare o reimportare un file JSON completo per trasferire l&apos;archivio su qualsiasi altra installazione.
              </p>
              {user && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 break-all">
                  ID Sessione Cloud: <strong className="text-slate-900">{user.uid}</strong>
                </div>
              )}
              <div className="space-y-2.5 pt-1">
                <button
                  onClick={esportaBackupJson}
                  className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold rounded-xl transition flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Esporta Backup JSON Completo ({eventi.length} eventi)
                </button>
                <label className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition flex items-center justify-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Importa Backup JSON Precedente
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        importaBackupJson(e.target.files[0]);
                        e.target.value = '';
                      }
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Blocco 3: Pacchetto ZIP Autonomo per Pubblicazione su Netlify */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5">
                <Code className="w-6 h-6 text-indigo-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Pacchetto ZIP Progetto per Netlify
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                L&apos;applicazione è completamente indipendente da Claude o da singole chat. Scarica l&apos;archivio ZIP contenente <code>package.json</code>, <code>netlify.toml</code>, configurazione Vite, guida di migrazione e copia dei dati attuali.
              </p>
              <button
                onClick={scaricaPacchettoZipNetlify}
                className="w-full py-3 px-4 bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-bold rounded-xl shadow transition flex items-center justify-center gap-2"
              >
                <FileDown className="w-4 h-4" />
                Scarica Archivio ZIP Completo (Netlify + Dati)
              </button>
            </div>
          </section>
        )}
      </main>

      {/* =======================================================================
          MODALE DETTAGLIO COMPLETO EVENTO + VISUALIZZATORE LOCANDINA ORIGINALE
         ======================================================================= */}
      {viewingEvent && (
        <div
          onClick={() => setViewingEvent(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] overflow-hidden flex flex-col"
          >
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-xs uppercase tracking-wider text-blue-300 font-bold">
                  {viewingEvent.tipologia}
                </span>
                <h3 className="text-lg font-bold leading-snug">{viewingEvent.titolo}</h3>
              </div>
              <button
                onClick={() => setViewingEvent(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Dettagli strutturati */}
              <div className="lg:col-span-6 space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-xs text-slate-500 block">Giorno e Data</span>
                    <strong className="text-slate-900 capitalize">
                      {calcolaGiornoSettimana(viewingEvent.dataISO)}{' '}
                      {formattaDataItaliana(viewingEvent.dataISO)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">Orario di inizio</span>
                    <strong className="text-slate-900">{viewingEvent.orario || 'Non indicato'}</strong>
                  </div>
                  <div className="col-span-2 pt-2 border-t border-slate-200">
                    <span className="text-xs text-slate-500 block">Luogo (Città e Sede)</span>
                    <div className="font-bold text-slate-900">{viewingEvent.citta || 'Non indicato'}</div>
                    <div className="text-slate-700">{viewingEvent.sede || 'Non indicato'}</div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase text-slate-500 mb-1">
                    Descrizione dell&apos;iniziativa
                  </h4>
                  <p className="text-slate-800 leading-relaxed bg-white p-3.5 rounded-xl border border-slate-200">
                    {viewingEvent.descrizione || 'Non indicato'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl border border-slate-200">
                    <span className="text-xs font-bold uppercase text-slate-500 block mb-1">
                      Proponente / Organizzatore
                    </span>
                    <span className="font-semibold text-slate-900">
                      {viewingEvent.organizzatore || 'Non indicato'}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200">
                    <span className="text-xs font-bold uppercase text-slate-500 block mb-1">
                      Invito specifico
                    </span>
                    <span className="font-medium text-slate-800">
                      {viewingEvent.invitoSpecifico || 'Non indicato'}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-blue-50/40">
                  <span className="text-xs font-bold uppercase text-slate-500 block mb-1">
                    RSVP / Modalità di Iscrizione
                  </span>
                  {viewingEvent.rsvpTesto || viewingEvent.rsvpLink ? (
                    <RenderRsvpConLink text={viewingEvent.rsvpTesto} linkUrl={viewingEvent.rsvpLink} />
                  ) : (
                    <span className="text-xs text-slate-400 italic">
                      Nessuna procedura RSVP o iscrizione richiesta nella locandina.
                    </span>
                  )}
                </div>

                <div className="pt-2 flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      const ev = viewingEvent;
                      setViewingEvent(null);
                      setEditingEvent({ ...ev, isNew: false });
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Modifica Dati / Sostituisci Locandina
                  </button>
                </div>
              </div>

              {/* Visualizzatore Locandina Originale */}
              <div className="lg:col-span-6 flex flex-col">
                <span className="text-xs font-bold uppercase text-slate-500 mb-2">
                  Locandina Originale Associata
                </span>
                <div className="flex-1 border border-slate-200 rounded-xl bg-slate-100 p-3 flex items-center justify-center min-h-[340px]">
                  {viewingEvent.posterDataUrl ? (
                    viewingEvent.posterDataUrl === 'PDF_LARGE_DOCUMENT' ? (
                      <div className="text-center p-6">
                        <FileText className="w-12 h-12 text-blue-800 mx-auto mb-2" />
                        <p className="text-sm font-bold text-slate-800">
                          {viewingEvent.posterFileName || 'Documento PDF'}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          Locandina PDF di grandi dimensioni catalogata.
                        </p>
                      </div>
                    ) : viewingEvent.posterMimeType === 'application/pdf' ||
                      viewingEvent.posterDataUrl.startsWith('data:application/pdf') ? (
                      <iframe
                        src={viewingEvent.posterDataUrl}
                        title="Locandina PDF"
                        className="w-full h-[460px] rounded bg-white"
                      />
                    ) : (
                      <img
                        src={viewingEvent.posterDataUrl}
                        alt={viewingEvent.titolo}
                        className="max-h-[500px] w-auto object-contain rounded shadow"
                      />
                    )
                  ) : (
                    <div className="text-center text-slate-400 text-xs p-8">
                      <ImageIcon className="w-10 h-10 mx-auto mb-2 opacity-40" />
                      Evento inserito manualmente senza locandina allegata.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =======================================================================
          MODALE MODIFICA COMPLETA / AGGIUNTA MANUALE / SOSTITUZIONE LOCANDINA
         ======================================================================= */}
      {editingEvent && (
        <div
          onClick={() => setEditingEvent(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-hidden flex flex-col"
          >
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingEvent.isNew
                  ? 'Inserimento Manuale Nuovo Appuntamento Istituzionale'
                  : 'Modifica Appuntamento Istituzionale'}
              </h3>
              <button
                onClick={() => setEditingEvent(null)}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={salvaEventoModificato} className="p-6 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    value={/^\d{4}-\d{2}-\d{2}$/.test(editingEvent.dataISO) ? editingEvent.dataISO : ''}
                    onChange={(e) =>
                      setEditingEvent((prev) => ({
                        ...prev,
                        dataISO: e.target.value || 'Non indicato',
                        giornoSettimana: calcolaGiornoSettimana(e.target.value)
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Giorno della settimana
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={calcolaGiornoSettimana(editingEvent.dataISO)}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg lowercase font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Orario</label>
                  <input
                    type="text"
                    value={editingEvent.orario}
                    onChange={(e) => setEditingEvent((prev) => ({ ...prev, orario: e.target.value }))}
                    placeholder="es. 10:00 o Non indicato"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Città</label>
                  <input
                    type="text"
                    required
                    value={editingEvent.citta}
                    onChange={(e) => setEditingEvent((prev) => ({ ...prev, citta: e.target.value }))}
                    placeholder="es. Milano"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Sede specifica</label>
                  <input
                    type="text"
                    value={editingEvent.sede}
                    onChange={(e) => setEditingEvent((prev) => ({ ...prev, sede: e.target.value }))}
                    placeholder="es. Teatro alla Scala"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tipologia</label>
                  <select
                    value={editingEvent.tipologia}
                    onChange={(e) =>
                      setEditingEvent((prev) => ({ ...prev, tipologia: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {TIPOLOGIE_EVENTO.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Titolo ufficiale dell&apos;evento
                </label>
                <input
                  type="text"
                  required
                  value={editingEvent.titolo}
                  onChange={(e) => setEditingEvent((prev) => ({ ...prev, titolo: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Descrizione sintetica e istituzionale
                </label>
                <textarea
                  rows={3}
                  value={editingEvent.descrizione}
                  onChange={(e) =>
                    setEditingEvent((prev) => ({ ...prev, descrizione: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Proponente / Organizzatore principale
                  </label>
                  <input
                    type="text"
                    value={editingEvent.organizzatore}
                    onChange={(e) =>
                      setEditingEvent((prev) => ({ ...prev, organizzatore: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Invito specifico ("Non indicato" se assente)
                  </label>
                  <input
                    type="text"
                    value={editingEvent.invitoSpecifico}
                    onChange={(e) =>
                      setEditingEvent((prev) => ({ ...prev, invitoSpecifico: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    RSVP / Iscrizione (lasciare vuoto se non previsto)
                  </label>
                  <input
                    type="text"
                    value={editingEvent.rsvpTesto}
                    onChange={(e) =>
                      setEditingEvent((prev) => ({ ...prev, rsvpTesto: e.target.value }))
                    }
                    placeholder="es. RSVP entro 18/12/2026"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Link cliccabile di iscrizione
                  </label>
                  <input
                    type="text"
                    value={editingEvent.rsvpLink}
                    onChange={(e) =>
                      setEditingEvent((prev) => ({ ...prev, rsvpLink: e.target.value }))
                    }
                    placeholder="https://..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Allega o sostituisci locandina originale */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <span className="font-bold text-slate-800 block">Locandina associata:</span>
                  <span className="text-slate-600">
                    {editingEvent.posterFileName ||
                      (editingEvent.posterDataUrl ? 'Locandina presente' : 'Nessuna locandina allegata')}
                  </span>
                </div>
                <label className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  {editingEvent.posterDataUrl ? 'Sostituisci locandina' : 'Allega locandina'}
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    onChange={(e) => {
                      if (e.target.files?.[0]) sostituisciLocandinaInModifica(e.target.files[0]);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingEvent(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-bold text-sm shadow"
                >
                  Salva Appuntamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =======================================================================
          MODALE CONFERMA ELIMINAZIONE (SENZA WINDOW.CONFIRM)
         ======================================================================= */}
      {deletingEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-700">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h3 className="text-base font-bold">Conferma eliminazione appuntamento</h3>
            </div>
            <p className="text-sm text-slate-600">
              Sei sicuro di voler eliminare definitivamente dall&apos;agenda l&apos;evento{' '}
              <strong className="text-slate-900">&ldquo;{deletingEvent.titolo}&rdquo;</strong> del{' '}
              <strong>{formattaDataItaliana(deletingEvent.dataISO)}</strong>?
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => setDeletingEvent(null)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold"
              >
                Annulla
              </button>
              <button
                onClick={confermaEliminazione}
                className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-600 text-white text-sm font-bold"
              >
                Elimina definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}