import React from 'react';
import { X, FileSpreadsheet, FileText } from 'lucide-react';
import { calcolaGiornoSettimana, formattaDataItaliana, componiTestoRsvp } from '../utils/dateUtils';

export default function ExportPreviewModal({
  eventi,
  titolo,
  onClose,
  onDownloadWord,
  onDownloadPdf
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-istituzionale-800 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs uppercase tracking-wider text-blue-300 font-semibold">
              Anteprima di Stampa ed Esportazione Istituzionale (Formato A4 Orizzontale)
            </span>
            <h3 className="text-lg font-bold">
              {titolo} ({eventi.length} appuntamenti)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onDownloadWord}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow"
            >
              <FileText className="w-4 h-4" />
              ESPORTA WORD (.docx)
            </button>
            <button
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow"
            >
              <FileSpreadsheet className="w-4 h-4" />
              ESPORTA PDF
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-auto bg-slate-100 flex-1">
          <div className="bg-white shadow-lg border border-slate-300 p-6 min-w-[980px] rounded">
            <div className="border-b-2 border-istituzionale-800 pb-3 mb-4 flex items-baseline justify-between">
              <h2 className="text-lg font-bold text-istituzionale-800 uppercase tracking-wide">
                {titolo}
              </h2>
              <span className="text-xs text-slate-500">
                Fuso orario Europe/Rome — Totale voci: {eventi.length}
              </span>
            </div>

            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-istituzionale-800 text-white text-left">
                  <th className="p-2 border border-slate-300">Giorno della settimana</th>
                  <th className="p-2 border border-slate-300">Data</th>
                  <th className="p-2 border border-slate-300">Orario</th>
                  <th className="p-2 border border-slate-300">Luogo</th>
                  <th className="p-2 border border-slate-300">Tipologia dell’evento</th>
                  <th className="p-2 border border-slate-300 w-1/4">Titolo e descrizione</th>
                  <th className="p-2 border border-slate-300">Proponente/Organizzatore</th>
                  <th className="p-2 border border-slate-300">Invito specifico</th>
                  <th className="p-2 border border-slate-300">RSVP / Iscrizione</th>
                </tr>
              </thead>
              <tbody>
                {eventi.map((ev, idx) => {
                  const testoRsvp = componiTestoRsvp(ev);
                  return (
                    <tr key={ev.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                      <td className="p-2 border border-slate-300 align-top">
                        {calcolaGiornoSettimana(ev.data)}
                      </td>
                      <td className="p-2 border border-slate-300 align-top font-semibold whitespace-nowrap">
                        {formattaDataItaliana(ev.data)}
                      </td>
                      <td className="p-2 border border-slate-300 align-top">{ev.orario}</td>
                      <td className="p-2 border border-slate-300 align-top">
                        <div className="font-semibold text-slate-900">{ev.citta}</div>
                        <div className="text-slate-600">{ev.sede}</div>
                      </td>
                      <td className="p-2 border border-slate-300 align-top">{ev.tipologia}</td>
                      <td className="p-2 border border-slate-300 align-top">
                        <div className="font-bold text-istituzionale-800 mb-0.5">{ev.titolo}</div>
                        <div className="text-slate-700">{ev.descrizione}</div>
                      </td>
                      <td className="p-2 border border-slate-300 align-top">{ev.organizzatore}</td>
                      <td className="p-2 border border-slate-300 align-top">
                        {ev.invitoSpecifico || 'Non indicato'}
                      </td>
                      <td className="p-2 border border-slate-300 align-top">
                        {testoRsvp && <div>{testoRsvp}</div>}
                        {ev.rsvpLink && (
                          <a
                            href={ev.rsvpLink}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-700 underline break-all block mt-0.5"
                          >
                            {ev.rsvpLink}
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
