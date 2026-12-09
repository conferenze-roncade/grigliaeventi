/**
 * Netlify Serverless Function: /.netlify/functions/analyze-flyer
 * Sostituisce qualsiasi dipendenza interna da Claude Artifacts eseguendo OCR + estrazione AI
 * tramite Google Gemini Vision (GEMINI_API_KEY) oppure Anthropic Claude Vision (ANTHROPIC_API_KEY).
 */

const SYSTEM_PROMPT = `Sei un assistente istituzionale esperto nell'analisi OCR e catalogazione di locandine, inviti e comunicazioni ufficiali per Sindaci, Amministratori e Uffici di Gabinetto italiani.

Analizza accuratamente l'immagine/documento della locandina (ed eventuale testo estratto dal PDF) e restituisci ESCLUSIVAMENTE un oggetto JSON valido con questa esatta struttura:

{
  "data": "YYYY-MM-DD oppure '' se assente o illeggibile",
  "orario": "HH:MM (es. '10:30' o '18:00') oppure 'Non indicato'",
  "citta": "Nome della città/comune (es. 'Milano') oppure 'Non indicato'",
  "sede": "Sede specifica dell'evento (es. 'Teatro alla Scala' o 'Sala Consiliare, Piazza Roma 1') oppure 'Non indicato'",
  "tipologia": "Una tra: Conferenza | Convegno | Inaugurazione | Cerimonia | Incontro istituzionale | Presentazione | Visita istituzionale | Manifestazione | Spettacolo | Tavola rotonda",
  "titolo": "Titolo ufficiale dell'evento (non inventare; se assente scrivi 'Non indicato')",
  "descrizione": "Sintesi chiara, formale e istituzionale (1-3 frasi) dell'argomento o delle finalità dell'iniziativa, comprensibile anche a chi non la conosce.",
  "organizzatore": "Principale ente, istituzione, comune o associazione promotrice. DISTINGUI RIGOROSAMENTE l'organizzatore principale da eventuali patrocinatori, sponsor o partner. Se assente: 'Non indicato'.",
  "invitoSpecifico": "Se emerge un invito nominativo o rivolto a una figura istituzionale (es. 'Invito rivolto al Sindaco di Centro Valle Intelvi'), riportalo formalmente. Altrimenti scrivi esattamente 'Non indicato'.",
  "rsvpTesto": "Modalità di conferma/iscrizione seguendo RIGOROSAMENTE queste regole: 1) Se NON è prevista alcuna conferma o iscrizione, restituisci stringa vuota ''. 2) Se è richiesta conferma entro una data: 'RSVP entro [data]'. 3) Se è prevista iscrizione obbligatoria entro una scadenza: 'Iscrizione entro [data]'. 4) Se avviene tramite link: 'Iscrizione tramite link' (o combinato 'Iscrizione entro [data] - Iscrizione tramite link'). 5) Se c'è un'email o telefono per confermare, includilo (es. 'RSVP entro 12/05/2026 a segreteria@ente.it'). NON INVENTARE MAI scadenze o obblighi.",
  "rsvpLink": "URL completo cliccabile (es. 'https://...') se presente nella locandina per l'iscrizione, altrimenti ''",
  "rsvpEmail": "Indirizzo email per RSVP/conferma se presente nella locandina, altrimenti ''",
  "avvisiVerifica": ["Elenco di eventuali ambiguità, testi poco leggibili, anno mancante o dati contraddittori che richiedono verifica manuale. Array vuoto [] se tutto è nitido e certo."]
}

REGOLE TASSATIVE:
- Non inventare MAI date, orari, luoghi, scadenze o link non presenti nella locandina.
- Usa un linguaggio sintetico, formale e istituzionale in italiano.
- Rispondi SOLO con il JSON puro, senza blocchi markdown.`;

export const handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-App-Password',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Metodo non consentito' }) };
  }

  try {
    // Verifica password opzionale lato server
    const requiredPassword = process.env.APP_ACCESS_PASSWORD;
    if (requiredPassword) {
      const clientPwd = event.headers['x-app-password'] || event.headers['X-App-Password'];
      if (clientPwd !== requiredPassword) {
        return {
          statusCode: 401,
          headers,
          body: JSON.stringify({ error: 'Password di accesso applicazione non valida.' })
        };
      }
    }

    const body = JSON.parse(event.body || '{}');
    const { images = [], pdfExtractedText = '', currentYear = new Date().getFullYear() } = body;

    if (!images.length && !pdfExtractedText) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Nessuna immagine o testo fornito per la locandina.' })
      };
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const anthropicKey = process.env.ANTHROPIC_API_KEY;

    const userContext = `Anno corrente di riferimento (usalo solo se nella locandina sono indicati giorno e mese ma l'anno è implicito, segnalandolo comunque in avvisiVerifica): ${currentYear}.` +
      (pdfExtractedText ? `\nTesto aggiuntivo rilevato nel livello testuale PDF:\n${pdfExtractedText}` : '');

    let rawJsonText = '';

    if (geminiKey) {
      const parts = [{ text: SYSTEM_PROMPT + '\n\n' + userContext }];
      for (const img of images) {
        parts.push({
          inline_data: {
            mime_type: img.mimeType || 'image/jpeg',
            data: img.base64
          }
        });
      }

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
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

      if (!geminiRes.ok) {
        const errText = await geminiRes.text();
        throw new Error(`Errore Gemini API (${geminiRes.status}): ${errText}`);
      }

      const geminiData = await geminiRes.json();
      rawJsonText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    } else if (anthropicKey) {
      const contentBlocks = images.map((img) => ({
        type: 'image',
        source: {
          type: 'base64',
          media_type: img.mimeType || 'image/jpeg',
          data: img.base64
        }
      }));
      contentBlocks.push({ type: 'text', text: userContext });

      const claudeRes = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': anthropicKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: 'claude-3-5-sonnet-latest',
          max_tokens: 1500,
          temperature: 0.1,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: contentBlocks }]
        })
      });

      if (!claudeRes.ok) {
        const errText = await claudeRes.text();
        throw new Error(`Errore Anthropic API (${claudeRes.status}): ${errText}`);
      }

      const claudeData = await claudeRes.json();
      rawJsonText = claudeData?.content?.[0]?.text || '{}';
    } else {
      return {
        statusCode: 503,
        headers,
        body: JSON.stringify({
          error: 'Chiave API AI non configurata sul server Netlify. Imposta GEMINI_API_KEY o ANTHROPIC_API_KEY nelle variabili ambiente di Netlify (oppure inserisci una chiave nelle Impostazioni dell\'app).'
        })
      };
    }

    const cleaned = rawJsonText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ result: parsed })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message || 'Errore interno durante l\'analisi della locandina.' })
    };
  }
};
