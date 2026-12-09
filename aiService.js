import * as pdfjsLib from 'pdfjs-dist';

// Configurazione worker PDF.js compatibile con Vite e Netlify
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

/**
 * Calcola l'impronta SHA-256 del file caricato per rilevare locandine duplicate.
 */
export async function calcolaHashFile(file) {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Converte un file immagine in Base64 ridimensionandolo se troppo pesante per la chiamata OCR,
 * mantenendo alta nitidezza per i testi piccoli delle locandine (max 2000px).
 */
async function ottimizzaImmaginePerOCR(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossibile leggere il file immagine.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato immagine non valido.'));
      img.onload = () => {
        const MAX_DIM = 2000;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        resolve({
          mimeType: 'image/jpeg',
          base64: dataUrl.split(',')[1]
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Converte le prime pagine (fino a 3) di una locandina PDF in immagini ad alta definizione
 * ed estrae anche l'eventuale livello di testo e link cliccabili incorporati nel PDF.
 */
async function preparaPdfPerOCR(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const maxPages = Math.min(pdf.numPages, 3);
  const images = [];
  const textChunks = [];

  for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const context = canvas.getContext('2d');
    await page.render({ canvasContext: context, viewport }).promise;

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    images.push({
      mimeType: 'image/jpeg',
      base64: dataUrl.split(',')[1]
    });

    // Estrazione testo e link annotati nel PDF
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map((it) => it.str).join(' ');
    if (pageText.trim()) {
      textChunks.push(`[Pagina ${pageNum}]: ${pageText}`);
    }

    const annotations = await page.getAnnotations();
    const urls = annotations
      .map((a) => a.url)
      .filter(Boolean);
    if (urls.length > 0) {
      textChunks.push(`[Link cliccabili rilevati a pagina ${pageNum}]: ${urls.join(', ')}`);
    }
  }

  return {
    images,
    pdfExtractedText: textChunks.join('\n')
  };
}

/**
 * Converte un file originale (JPG/PNG/PDF) in DataURL per anteprima immediata o salvataggio locale.
 */
export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lettura file fallita'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

const CLIENT_PROMPT = `Sei un assistente istituzionale esperto nell'analisi OCR e catalogazione di locandine e inviti ufficiali italiani.
Analizza la locandina e restituisci ESCLUSIVAMENTE un JSON valido con questi campi:
{
  "data": "YYYY-MM-DD oppure '' se assente",
  "orario": "HH:MM oppure 'Non indicato'",
  "citta": "Città oppure 'Non indicato'",
  "sede": "Sede specifica oppure 'Non indicato'",
  "tipologia": "Conferenza | Convegno | Inaugurazione | Cerimonia | Incontro istituzionale | Presentazione | Visita istituzionale | Manifestazione | Spettacolo | Tavola rotonda",
  "titolo": "Titolo ufficiale oppure 'Non indicato'",
  "descrizione": "Sintesi formale, chiara e istituzionale (1-3 frasi)",
  "organizzatore": "Principale ente promotore (distinto da patrocinatori/partner) oppure 'Non indicato'",
  "invitoSpecifico": "Es. 'Invito rivolto al Sindaco di ...' oppure 'Non indicato'",
  "rsvpTesto": "'' (vuoto) se non previsto; altrimenti 'RSVP entro [data]', 'Iscrizione entro [data]', 'Iscrizione tramite link', o recapito indicato. Non inventare mai scadenze.",
  "rsvpLink": "URL completo se presente, altrimenti ''",
  "rsvpEmail": "Email RSVP se presente, altrimenti ''",
  "avvisiVerifica": ["Eventuali dubbi o testi poco leggibili da verificare manualmente"]
}`;

/**
 * Analizza una locandina (JPG, JPEG, PNG o PDF) invocando:
 * 1) La Netlify Function sicura (/.netlify/functions/analyze-flyer)
 * 2) Oppure direttamente Gemini API se l'utente ha configurato una chiave locale nelle Impostazioni.
 */
export async function analizzaLocandinaConAI(file, settings = {}) {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  let payloadImages = [];
  let pdfExtractedText = '';

  if (isPdf) {
    const prepared = await preparaPdfPerOCR(file);
    payloadImages = prepared.images;
    pdfExtractedText = prepared.pdfExtractedText;
  } else {
    const img = await ottimizzaImmaginePerOCR(file);
    payloadImages = [img];
  }

  const currentYear = new Date().getFullYear();

  // Se l'utente ha inserito una chiave Gemini diretta nelle Impostazioni (utile in locale con npm run dev)
  if (settings.localGeminiKey) {
    const parts = [
      {
        text:
          CLIENT_PROMPT +
          `\nAnno corrente di riferimento: ${currentYear}.` +
          (pdfExtractedText ? `\nTesto PDF estratto:\n${pdfExtractedText}` : '')
      },
      ...payloadImages.map((img) => ({
        inline_data: {
          mime_type: img.mimeType,
          data: img.base64
        }
      }))
    ];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${settings.localGeminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json'
          }
        })
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Errore chiamata Gemini API (${res.status}): ${errText}`);
    }
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    return normalizzaRisultatoAI(JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()));
  }

  // Chiamata standard alla Netlify Serverless Function
  const response = await fetch('/.netlify/functions/analyze-flyer', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(settings.appPassword ? { 'X-App-Password': settings.appPassword } : {})
    },
    body: JSON.stringify({
      images: payloadImages,
      pdfExtractedText,
      currentYear
    })
  });

  if (!response.ok) {
    let errMsg = `Errore analisi locandina (${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson.error) errMsg = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const { result } = await response.json();
  return normalizzaRisultatoAI(result);
}

function normalizzaRisultatoAI(raw = {}) {
  const warnings = Array.isArray(raw.avvisiVerifica) ? [...raw.avvisiVerifica] : [];
  if (!raw.data) {
    warnings.push('Data dell\'evento non rilevata con certezza: inserire o verificare manualmente la data.');
  }

  return {
    data: raw.data || '',
    orario: (raw.orario || '').trim() || 'Non indicato',
    citta: (raw.citta || '').trim() || 'Non indicato',
    sede: (raw.sede || '').trim() || 'Non indicato',
    tipologia: (raw.tipologia || '').trim() || 'Incontro istituzionale',
    titolo: (raw.titolo || '').trim() || 'Non indicato',
    descrizione: (raw.descrizione || '').trim() || 'Non indicato',
    organizzatore: (raw.organizzatore || '').trim() || 'Non indicato',
    invitoSpecifico: (raw.invitoSpecifico || '').trim() || 'Non indicato',
    // Regola tassativa: RSVP completamente vuoto se non previsto
    rsvpTesto: (raw.rsvpTesto || '').trim(),
    rsvpLink: (raw.rsvpLink || '').trim(),
    rsvpEmail: (raw.rsvpEmail || '').trim(),
    avvisiVerifica: warnings
  };
}
