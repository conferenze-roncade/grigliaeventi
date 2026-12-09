/**
 * Gestione date, calcolo automatico del giorno della settimana e separazione
 * eventi futuri/odierni vs archivio storico secondo il fuso orario Europe/Rome.
 */

export const GIORNI_SETTIMANA = [
  'domenica',
  'lunedì',
  'martedì',
  'mercoledì',
  'giovedì',
  'venerdì',
  'sabato'
];

export const TIPOLOGIE_EVENTO = [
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

/**
 * Restituisce la data odierna nel fuso orario italiano (Europe/Rome) in formato YYYY-MM-DD.
 */
export function getTodayRomeISO() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Calcola automaticamente il giorno della settimana per esteso in italiano (es. "mercoledì")
 * a partire da una stringa ISO YYYY-MM-DD, senza slittamenti UTC.
 */
export function calcolaGiornoSettimana(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return 'Non indicato';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dateObj.getTime())) return 'Non indicato';
  return GIORNI_SETTIMANA[dateObj.getUTCDay()];
}

/**
 * Formatta YYYY-MM-DD in formato istituzionale italiano (es. "09/12/2026" o "9 dicembre 2026").
 */
export function formattaDataItaliana(isoDate, estesa = false) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return 'Non indicato';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dateObj.getTime())) return 'Non indicato';

  if (estesa) {
    return new Intl.DateTimeFormat('it-IT', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(dateObj);
  }
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

/**
 * Determina se un evento è in programma (futuro oppure previsto nella giornata odierna Europe/Rome,
 * anche se l'orario di inizio è già trascorso).
 * Dal giorno successivo (data < todayRome), ritorna false e passa in Archivio Eventi.
 */
export function isEventoInProgramma(isoDate, todayRome = getTodayRomeISO()) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    // Eventi con data da verificare restano visibili nella griglia attiva finché non datati
    return true;
  }
  return isoDate >= todayRome;
}

/**
 * Normalizza l'orario per il confronto cronologico (es. "9:30" -> "09:30", "Non indicato" -> "99:99").
 */
function normalizzaOrarioSort(orario) {
  if (!orario || orario === 'Non indicato') return '99:99';
  const match = String(orario).match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return '99:99';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

/**
 * Ordina gli eventi cronologicamente:
 * - asc = true (default per Eventi in programma): dal più vicino al più lontano.
 * - asc = false (opzionale per Archivio): dal più recente al meno recente.
 */
export function ordinaEventiCronologicamente(events, asc = true) {
  return [...events].sort((a, b) => {
    const dateA = a.data && /^\d{4}-\d{2}-\d{2}$/.test(a.data) ? a.data : '9999-12-31';
    const dateB = b.data && /^\d{4}-\d{2}-\d{2}$/.test(b.data) ? b.data : '9999-12-31';
    if (dateA !== dateB) {
      return asc ? dateA.localeCompare(dateB) : dateB.localeCompare(dateA);
    }
    const timeA = normalizzaOrarioSort(a.orario);
    const timeB = normalizzaOrarioSort(b.orario);
    if (timeA !== timeB) {
      return asc ? timeA.localeCompare(timeB) : timeB.localeCompare(timeA);
    }
    return (a.ordineManuale || 0) - (b.ordineManuale || 0);
  });
}

/**
 * Compone il testo completo della colonna 9 (RSVP / Iscrizione) rispettando la regola:
 * cella completamente vuota se non è prevista alcuna conferma o iscrizione.
 */
export function componiTestoRsvp(evento) {
  const base = (evento.rsvpTesto || '').trim();
  const link = (evento.rsvpLink || '').trim();
  const email = (evento.rsvpEmail || '').trim();

  if (!base && !link && !email) {
    return '';
  }

  const parti = [];
  if (base) {
    parti.push(base);
  } else if (link) {
    parti.push('Iscrizione tramite link');
  }

  if (email && !base.toLowerCase().includes(email.toLowerCase())) {
    parti.push(`Email: ${email}`);
  }
  return parti.join(' — ');
}
