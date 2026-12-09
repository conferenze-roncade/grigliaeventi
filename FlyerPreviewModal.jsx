import React, { useEffect, useState } from 'react';
import { X, Download, ExternalLink, FileText } from 'lucide-react';
import { ottieniUrlLocandina } from '../services/storageService';
import { calcolaGiornoSettimana, formattaDataItaliana, componiTestoRsvp } from '../utils/dateUtils';

export default function FlyerPreviewModal({ evento, onClose }) {
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const resolved = await ottieniUrlLocandina(evento);
      if (active) {
        setUrl(resolved);
        setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [evento]);

  if (!evento) return null;
  const isPdf =
    evento.locandinaMime === 'application/pdf' ||
    (evento.locandinaNome || '').toLowerCase().endsWith('.pdf');
  const testoRsvp = componiTestoRsvp(evento);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="bg-istituzionale-800 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <span className="text-xs uppercase tracking-wider text-blue-300 font-semibold">
              Scheda Completa & Locandina Originale
            </span>
            <h3 className="text-lg font-bold leading-snug">{evento.titolo}</h3>
          </div>
          <div className="flex items-center gap-2">
            {url && (
              <a
                href={url}
                download={evento.locandinaNome || 'locandina'}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                Scarica Originale
              </a>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10"
              title="Chiudi"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto">
          {/* Colonna Anteprima Locandina */}
          <div className="lg:col-span-7 bg-slate-100 flex items-center justify-center p-4 min-h-[380px] border-b lg:border-b-0 lg:border-r border-slate-200">
            {loading ? (
              <p className="text-sm text-slate-500">Caricamento locandina originale...</p>
            ) : !url ? (
              <div className="text-center text-slate-500 p-8">
                <FileText className="w-12 h-12 mx-auto mb-2 text-slate-400" />
                <p className="text-sm font-medium">Nessuna locandina allegata a questo evento.</p>
              </div>
            ) : isPdf ? (
              <iframe
                src={url}
                title={evento.titolo}
                className="w-full h-[65vh] rounded-lg border border-slate-300 bg-white"
              />
            ) : (
              <img
                src={url}
                alt={evento.titolo}
                className="max-h-[68vh] w-auto object-contain rounded-lg shadow-md"
              />
            )}
          </div>

          {/* Colonna Dettaglio Completo 9 Campi */}
          <div className="lg:col-span-5 p-6 space-y-4 text-sm overflow-y-auto">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div>
                <span className="text-xs text-slate-500 block">Giorno e Data</span>
                <span className="font-semibold text-slate-900 capitalize">
                  {calcolaGiornoSettimana(evento.data)} {formattaDataItaliana(evento.data)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Orario</span>
                <span className="font-semibold text-slate-900">{evento.orario}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Città</span>
                <span className="font-semibold text-slate-900">{evento.citta}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Sede specifica</span>
                <span className="font-medium text-slate-800">{evento.sede}</span>
              </div>
            </div>

            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                Tipologia
              </span>
              <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                {evento.tipologia}
              </span>
            </div>

            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                Descrizione Istituzionale
              </span>
              <p className="mt-1 text-slate-700 leading-relaxed">{evento.descrizione}</p>
            </div>

            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                Proponente / Organizzatore Principale
              </span>
              <p className="mt-0.5 font-medium text-slate-900">{evento.organizzatore}</p>
            </div>

            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                Invito Specifico
              </span>
              <p className="mt-0.5 text-slate-800">{evento.invitoSpecifico || 'Non indicato'}</p>
            </div>

            <div className="pt-2 border-t border-slate-200">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                RSVP / Iscrizione
              </span>
              {!testoRsvp && !evento.rsvpLink ? (
                <p className="mt-1 text-xs italic text-slate-400">
                  Nessuna conferma o iscrizione richiesta
                </p>
              ) : (
                <div className="mt-1.5 space-y-2">
                  {testoRsvp && <p className="text-slate-800 font-medium">{testoRsvp}</p>}
                  {evento.rsvpLink && (
                    <a
                      href={
                        evento.rsvpLink.startsWith('http')
                          ? evento.rsvpLink
                          : `https://${evento.rsvpLink}`
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Apri Link di Iscrizione
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
