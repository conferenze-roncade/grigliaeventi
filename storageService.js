import { createClient } from '@supabase/supabase-js';
import { get, set, del } from 'idb-keyval';

/**
 * Servizio di persistenza dual-layer:
 * 1) Cloud Permanente Multi-Dispositivo (Supabase PostgreSQL + Supabase Storage >= 1 GB + Supabase Auth)
 * 2) Persistenza Locale ad Alta Capacità (IndexedDB, supporta centinaia di MB/GB nel browser)
 *    + Import/Export Backup JSON completo per migrare dati da Claude o tra dispositivi.
 */

const IDB_EVENTS_KEY = 'agenda_istituzionale_events_v1';
const IDB_FLYER_PREFIX = 'agenda_istituzionale_flyer_';
const SETTINGS_KEY = 'agenda_istituzionale_settings_v1';

export function getSavedSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      supabaseUrl: parsed.supabaseUrl || import.meta.env.VITE_SUPABASE_URL || '',
      supabaseAnonKey: parsed.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY || '',
      localGeminiKey: parsed.localGeminiKey || '',
      appPassword: parsed.appPassword || '',
      localPasscodeHash: parsed.localPasscodeHash || ''
    };
  } catch {
    return {
      supabaseUrl: import.meta.env.VITE_SUPABASE_URL || '',
      supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
      localGeminiKey: '',
      appPassword: '',
      localPasscodeHash: ''
    };
  }
}

export function saveSettings(newSettings) {
  const merged = { ...getSavedSettings(), ...newSettings };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  cachedSupabase = null;
  return merged;
}

let cachedSupabase = null;

export function getSupabaseClient() {
  const { supabaseUrl, supabaseAnonKey } = getSavedSettings();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  if (!cachedSupabase) {
    cachedSupabase = createClient(supabaseUrl, supabaseAnonKey);
  }
  return cachedSupabase;
}

export function isCloudConfigured() {
  const { supabaseUrl, supabaseAnonKey } = getSavedSettings();
  return Boolean(supabaseUrl && supabaseAnonKey);
}

// Converte riga DB snake_case -> oggetto applicazione camelCase
function mapRowToEvent(row) {
  return {
    id: row.id,
    data: row.data || '',
    orario: row.orario || 'Non indicato',
    citta: row.citta || 'Non indicato',
    sede: row.sede || 'Non indicato',
    tipologia: row.tipologia || 'Incontro istituzionale',
    titolo: row.titolo || 'Non indicato',
    descrizione: row.descrizione || 'Non indicato',
    organizzatore: row.organizzatore || 'Non indicato',
    invitoSpecifico: row.invito_specifico || 'Non indicato',
    rsvpTesto: row.rsvp_testo || '',
    rsvpLink: row.rsvp_link || '',
    rsvpEmail: row.rsvp_email || '',
    locandinaNome: row.locandina_nome || '',
    locandinaMime: row.locandina_mime || '',
    locandinaPath: row.locandina_path || '',
    locandinaHash: row.locandina_hash || '',
    noteVerifica: row.note_verifica || '',
    ordineManuale: row.ordine_manuale || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapEventToRow(ev, userId = null) {
  return {
    ...(ev.id ? { id: ev.id } : {}),
    ...(userId ? { user_id: userId } : {}),
    data: ev.data || null,
    orario: ev.orario || 'Non indicato',
    citta: ev.citta || 'Non indicato',
    sede: ev.sede || 'Non indicato',
    tipologia: ev.tipologia || 'Incontro istituzionale',
    titolo: ev.titolo || 'Non indicato',
    descrizione: ev.descrizione || 'Non indicato',
    organizzatore: ev.organizzatore || 'Non indicato',
    invito_specifico: ev.invitoSpecifico || 'Non indicato',
    rsvp_testo: ev.rsvpTesto || '',
    rsvp_link: ev.rsvpLink || '',
    rsvp_email: ev.rsvpEmail || '',
    locandina_nome: ev.locandinaNome || null,
    locandina_mime: ev.locandinaMime || null,
    locandina_path: ev.locandinaPath || null,
    locandina_hash: ev.locandinaHash || null,
    note_verifica: ev.noteVerifica || '',
    ordine_manuale: ev.ordineManuale || 0,
    updated_at: new Date().toISOString()
  };
}

/**
 * Carica tutti gli eventi dal Cloud Supabase (se configurato e autenticato) oppure da IndexedDB.
 */
export async function caricaEventi() {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData?.session) {
      const { data, error } = await supabase
        .from('institutional_events')
        .select('*')
        .order('data', { ascending: true });
      if (error) throw error;
      const mapped = (data || []).map(mapRowToEvent);
      // Aggiorna copia cache locale
      await set(IDB_EVENTS_KEY, mapped);
      return mapped;
    }
  }
  const localEvents = (await get(IDB_EVENTS_KEY)) || [];
  return localEvents;
}

/**
 * Salva o aggiorna un evento comprensivo di eventuale file locandina originale (JPG/PNG/PDF).
 */
export async function salvaEvento(evento, fileOriginale = null, dataUrlLocale = null) {
  const id = evento.id || crypto.randomUUID();
  let locandinaPath = evento.locandinaPath || '';
  let locandinaNome = evento.locandinaNome || '';
  let locandinaMime = evento.locandinaMime || '';

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (session) {
      if (fileOriginale) {
        const ext = (fileOriginale.name.split('.').pop() || 'bin').toLowerCase();
        const storagePath = `${session.user.id}/${id}_${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('locandine')
          .upload(storagePath, fileOriginale, {
            upsert: true,
            contentType: fileOriginale.type
          });
        if (uploadErr) throw uploadErr;
        locandinaPath = storagePath;
        locandinaNome = fileOriginale.name;
        locandinaMime = fileOriginale.type;
      }

      const payload = mapEventToRow(
        {
          ...evento,
          id,
          locandinaPath,
          locandinaNome,
          locandinaMime
        },
        session.user.id
      );

      const { data, error } = await supabase
        .from('institutional_events')
        .upsert(payload)
        .select()
        .single();

      if (error) throw error;
      return mapRowToEvent(data);
    }
  }

  // Persistenza IndexedDB locale (senza limiti di 5MB di localStorage)
  if (fileOriginale || dataUrlLocale) {
    locandinaNome = fileOriginale?.name || locandinaNome || 'locandina';
    locandinaMime = fileOriginale?.type || locandinaMime || 'image/jpeg';
    locandinaPath = `idb://${id}`;
    if (dataUrlLocale) {
      await set(`${IDB_FLYER_PREFIX}${id}`, dataUrlLocale);
    } else if (fileOriginale) {
      const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = rej;
        r.readAsDataURL(fileOriginale);
      });
      await set(`${IDB_FLYER_PREFIX}${id}`, dataUrl);
    }
  }

  const record = {
    ...evento,
    id,
    locandinaPath,
    locandinaNome,
    locandinaMime,
    updatedAt: new Date().toISOString(),
    createdAt: evento.createdAt || new Date().toISOString()
  };

  const current = (await get(IDB_EVENTS_KEY)) || [];
  const idx = current.findIndex((e) => e.id === id);
  if (idx >= 0) {
    current[idx] = record;
  } else {
    current.push(record);
  }
  await set(IDB_EVENTS_KEY, current);
  return record;
}

/**
 * Elimina un evento e la relativa locandina archiviata.
 */
export async function eliminaEvento(evento) {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData?.session) {
      if (evento.locandinaPath && !evento.locandinaPath.startsWith('idb://')) {
        await supabase.storage.from('locandine').remove([evento.locandinaPath]);
      }
      const { error } = await supabase
        .from('institutional_events')
        .delete()
        .eq('id', evento.id);
      if (error) throw error;
    }
  }

  await del(`${IDB_FLYER_PREFIX}${evento.id}`);
  const current = (await get(IDB_EVENTS_KEY)) || [];
  await set(
    IDB_EVENTS_KEY,
    current.filter((e) => e.id !== evento.id)
  );
}

/**
 * Ottiene un URL visualizzabile (Signed URL Supabase o DataURL IndexedDB) per la locandina originale.
 */
export async function ottieniUrlLocandina(evento) {
  if (!evento?.locandinaPath) return null;

  if (evento.locandinaPath.startsWith('idb://')) {
    return (await get(`${IDB_FLYER_PREFIX}${evento.id}`)) || null;
  }

  if (evento.locandinaPath.startsWith('data:') || evento.locandinaPath.startsWith('http')) {
    return evento.locandinaPath;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.storage
      .from('locandine')
      .createSignedUrl(evento.locandinaPath, 3600);
    if (!error && data?.signedUrl) {
      return data.signedUrl;
    }
  }
  return null;
}

/**
 * Esporta l'intero archivio (inclusi i binari base64 delle locandine locali) in un file JSON
 * per backup o trasferimento dati da un'altra istanza / artefatto Claude.
 */
export async function esportaBackupCompletoJSON() {
  const events = await caricaEventi();
  const enriched = [];
  for (const ev of events) {
    let embeddedFlyer = null;
    if (ev.locandinaPath?.startsWith('idb://')) {
      embeddedFlyer = await get(`${IDB_FLYER_PREFIX}${ev.id}`);
    }
    enriched.push({ ...ev, _embeddedFlyerDataUrl: embeddedFlyer });
  }
  return JSON.stringify(
    {
      applicazione: 'Agenda Istituzionale',
      versione: '1.0.0',
      esportatoIl: new Date().toISOString(),
      totaleEventi: enriched.length,
      eventi: enriched
    },
    null,
    2
  );
}

/**
 * Importa eventi da un file JSON (supporta sia il formato backup di questa app,
 * sia array JSON esportati da artefatti Claude precedenti).
 */
export async function importaBackupJSON(jsonString) {
  const parsed = JSON.parse(jsonString);
  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.eventi)
    ? parsed.eventi
    : Array.isArray(parsed.events)
    ? parsed.events
    : [];

  let importati = 0;
  for (const item of rawList) {
    const normalizzato = {
      id: item.id || crypto.randomUUID(),
      data: item.data || item.date || '',
      orario: item.orario || item.time || 'Non indicato',
      citta: item.citta || item.city || 'Non indicato',
      sede: item.sede || item.venue || item.luogo || 'Non indicato',
      tipologia: item.tipologia || item.type || 'Incontro istituzionale',
      titolo: item.titolo || item.title || 'Evento importato',
      descrizione: item.descrizione || item.description || 'Non indicato',
      organizzatore: item.organizzatore || item.organizer || item.proponente || 'Non indicato',
      invitoSpecifico: item.invitoSpecifico || item.invito_specifico || item.invitation || 'Non indicato',
      rsvpTesto: item.rsvpTesto ?? item.rsvp_testo ?? item.rsvp ?? '',
      rsvpLink: item.rsvpLink || item.rsvp_link || item.link || '',
      rsvpEmail: item.rsvpEmail || item.rsvp_email || '',
      locandinaNome: item.locandinaNome || item.flyerName || '',
      locandinaMime: item.locandinaMime || item.flyerMime || '',
      locandinaHash: item.locandinaHash || ''
    };

    const embeddedDataUrl = item._embeddedFlyerDataUrl || item.flyerDataUrl || null;
    await salvaEvento(normalizzato, null, embeddedDataUrl);
    importati++;
  }
  return importati;
}
