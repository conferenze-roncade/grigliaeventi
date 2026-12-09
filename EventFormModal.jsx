import React, { useState, useEffect } from 'react';
import { X, Upload, AlertTriangle, CheckCircle2, Calendar } from 'lucide-react';
import { calcolaGiornoSettimana, TIPOLOGIE_EVENTO } from '../utils/dateUtils';

export default function EventFormModal({
  initialData,
  onClose,
  onSave,
  title = 'Modifica Appuntamento Istituzionale'
}) {
  const [form, setForm] = useState({
    data: '',
    orario: 'Non indicato',
    citta: 'Non indicato',
    sede: 'Non indicato',
    tipologia: 'Incontro istituzionale',
    titolo: '',
    descrizione: '',
    organizzatore: 'Non indicato',
    invitoSpecifico: 'Non indicato',
    rsvpTesto: '',
    rsvpLink: '',
    rsvpEmail: '',
    noteVerifica: '',
    ...initialData
  });

  const [newFlyerFile, setNewFlyerFile] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialData) {
      setForm((prev) => ({ ...prev, ...initialData }));
    }
  }, [initialData]);

  const giornoCalcolato = calcolaGiornoSettimana(form.data);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form, newFlyerFile);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl my-8 overflow-hidden">
        <div className="bg-istituzionale-800 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Calendar className="w-5 h-5 text-blue-300" />
            <h3 className="text-lg font-semibold">{title}</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            title="Chiudi"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {form.avvisiVerifica?.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-sm text-amber-900">
              <div className="font-semibold flex items-center gap-2 mb-1">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Segnalazioni per verifica manuale:
              </div>
              <ul className="list-disc list-inside space-y-0.5">
                {form.avvisiVerifica.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Data, Giorno automatico, Orario, Tipologia */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Data Evento *
              </label>
              <input
                type="date"
                required
                value={form.data}
                onChange={(e) => handleChange('data', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Giorno (Automatico)
              </label>
              <input
                type="text"
                readOnly
                value={giornoCalcolato}
                className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Orario di inizio
              </label>
              <input
                type="text"
                placeholder="es. 10:30 o Non indicato"
                value={form.orario}
                onChange={(e) => handleChange('orario', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Tipologia Evento
              </label>
              <select
                value={form.tipologia}
                onChange={(e) => handleChange('tipologia', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none bg-white"
              >
                {TIPOLOGIE_EVENTO.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                {!TIPOLOGIE_EVENTO.includes(form.tipologia) && (
                  <option value={form.tipologia}>{form.tipologia}</option>
                )}
              </select>
            </div>
          </div>

          {/* Luogo: Città + Sede specifica */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Città (Riga 1 Luogo)
              </label>
              <input
                type="text"
                placeholder="es. Milano"
                value={form.citta}
                onChange={(e) => handleChange('citta', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Sede Specifica (Riga 2 Luogo)
              </label>
              <input
                type="text"
                placeholder="es. Teatro alla Scala"
                value={form.sede}
                onChange={(e) => handleChange('sede', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
          </div>

          {/* Titolo e Descrizione */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Titolo Ufficiale dell’Evento *
            </label>
            <input
              type="text"
              required
              placeholder="Titolo ufficiale dell'iniziativa"
              value={form.titolo}
              onChange={(e) => handleChange('titolo', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-blue-600 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Descrizione Sintetica Istituzionale
            </label>
            <textarea
              rows={3}
              placeholder="Breve spiegazione chiara e formale dei contenuti o delle finalità dell'evento"
              value={form.descrizione}
              onChange={(e) => handleChange('descrizione', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
            />
          </div>

          {/* Organizzatore e Invito Specifico */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Proponente / Organizzatore Principale
              </label>
              <input
                type="text"
                placeholder="Ente promotore (escludere semplici patrocinatori)"
                value={form.organizzatore}
                onChange={(e) => handleChange('organizzatore', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Invito Specifico
              </label>
              <input
                type="text"
                placeholder="es. Invito rivolto al Sindaco... oppure Non indicato"
                value={form.invitoSpecifico}
                onChange={(e) => handleChange('invitoSpecifico', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
              />
            </div>
          </div>

          {/* RSVP / Iscrizione */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-istituzionale-800">
                Colonna 9 — RSVP / Iscrizione (Lasciare vuoto se non previsto)
              </span>
              {(form.rsvpTesto || form.rsvpLink || form.rsvpEmail) && (
                <button
                  type="button"
                  onClick={() => {
                    handleChange('rsvpTesto', '');
                    handleChange('rsvpLink', '');
                    handleChange('rsvpEmail', '');
                  }}
                  className="text-xs text-red-600 hover:underline"
                >
                  Svuota campi RSVP
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Modalità / Scadenza (es. RSVP entro 15/05/2026)
                </label>
                <input
                  type="text"
                  placeholder="Vuoto se non previsto"
                  value={form.rsvpTesto}
                  onChange={(e) => handleChange('rsvpTesto', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Link Cliccabile di Iscrizione (URL)
                </label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={form.rsvpLink}
                  onChange={(e) => handleChange('rsvpLink', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Email / Recapito Segreteria RSVP
                </label>
                <input
                  type="text"
                  placeholder="segreteria@ente.it"
                  value={form.rsvpEmail}
                  onChange={(e) => handleChange('rsvpEmail', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Sostituzione o allegato locandina */}
          <div className="border border-dashed border-slate-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
            <div className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800 block">
                Locandina associata:{' '}
                {newFlyerFile
                  ? `${newFlyerFile.name} (nuova selezionata)`
                  : form.locandinaNome || 'Nessuna locandina allegata'}
              </span>
              Puoi allegare o sostituire la locandina originale (JPG, JPEG, PNG, PDF) mantenendo l’evento.
            </div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0">
              <Upload className="w-4 h-4 text-blue-700" />
              {form.locandinaNome ? 'Sostituisci locandina' : 'Allega locandina'}
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) setNewFlyerFile(e.target.files[0]);
                }}
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-istituzionale-800 hover:bg-istituzionale-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Salvataggio...' : 'Salva Appuntamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
