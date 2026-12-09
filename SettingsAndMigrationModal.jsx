import React, { useState } from 'react';
import { X, Database, KeyRound, Download, Upload, ShieldCheck, Check } from 'lucide-react';
import {
  getSavedSettings,
  saveSettings,
  esportaBackupCompletoJSON,
  importaBackupJSON
} from '../services/storageService';
import { saveAs } from 'file-saver';

export default function SettingsAndMigrationModal({ onClose, onDataImported }) {
  const [settings, setSettings] = useState(getSavedSettings());
  const [newPasscode, setNewPasscode] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const handleSave = (e) => {
    e.preventDefault();
    const updated = { ...settings };
    if (newPasscode.trim()) {
      updated.localPasscodeHash = btoa(newPasscode.trim());
    }
    saveSettings(updated);
    setSavedMsg('Configurazione salvata correttamente.');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  const handleExportBackup = async () => {
    const json = await esportaBackupCompletoJSON();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    saveAs(blob, `backup-agenda-istituzionale-${new Date().toISOString().slice(0, 10)}.json`);
  };

  const handleImportBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = await importaBackupJSON(text);
      setImportMsg(`Importati con successo ${count} appuntamenti nell'archivio.`);
      if (onDataImported) await onDataImported();
    } catch (err) {
      setImportMsg(`Errore durante l'importazione: ${err.message}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl my-8 overflow-hidden">
        <div className="bg-istituzionale-800 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-300" />
            <h3 className="text-lg font-semibold">
              Impostazioni Cloud, Sicurezza & Migrazione Dati
            </h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto text-sm">
          {/* Sezione Migrazione e Backup */}
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-3">
            <h4 className="font-bold text-istituzionale-800 flex items-center gap-2">
              <Download className="w-4 h-4 text-blue-700" />
              Trasferimento Dati & Backup Completo (JSON)
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Esporta l’intero database (inclusi eventi futuri, archivio storico e locandine locali)
              oppure importa un file JSON esportato da Claude o da un altro dispositivo.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-istituzionale-800 text-white text-xs font-semibold hover:bg-istituzionale-700"
              >
                <Download className="w-3.5 h-3.5" />
                Scarica Backup Completo (.json)
              </button>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-100 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-blue-700" />
                Importa Dati JSON
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={handleImportBackup}
                />
              </label>
            </div>
            {importMsg && (
              <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                {importMsg}
              </p>
            )}
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-3">
              <h4 className="font-bold text-slate-800 flex items-center gap-2">
                <Database className="w-4 h-4 text-slate-600" />
                Sincronizzazione Cloud Multi-Dispositivo (Supabase &gt; 1 GB)
              </h4>
              <p className="text-xs text-slate-500">
                Se hai già configurato <code>VITE_SUPABASE_URL</code> e{' '}
                <code>VITE_SUPABASE_ANON_KEY</code> su Netlify, questi campi sono già attivi
                automaticamente.
              </p>
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Supabase Project URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://xyzcompany.supabase.co"
                    value={settings.supabaseUrl}
                    onChange={(e) => setSettings({ ...settings, supabaseUrl: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Supabase Anon Public Key
                  </label>
                  <input
                    type="password"
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5c..."
                    value={settings.supabaseAnonKey}
                    onChange={(e) =>
                      setSettings({ ...settings, supabaseAnonKey: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-200">
              <h4 className="font-bold text-slate-800 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-600" />
                Motore OCR / AI (Opzionale per test locale senza Netlify CLI)
              </h4>
              <p className="text-xs text-slate-500">
                In produzione su Netlify imposta <code>GEMINI_API_KEY</code> nelle variabili
                ambiente del sito. Inseriscila qui solo se stai provando l’app in locale con{' '}
                <code>npm run dev</code>.
              </p>
              <input
                type="password"
                placeholder="Chiave API Google Gemini (AIza...)"
                value={settings.localGeminiKey}
                onChange={(e) => setSettings({ ...settings, localGeminiKey: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-200">
              <h4 className="font-bold text-slate-800 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-600" />
                Protezione Accesso Riservato tramite Password
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Password Server Netlify (APP_ACCESS_PASSWORD)
                  </label>
                  <input
                    type="password"
                    placeholder="Se richiesta dalla funzione Netlify"
                    value={settings.appPassword}
                    onChange={(e) => setSettings({ ...settings, appPassword: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Imposta / Cambia PIN Blocco Schermo Locale
                  </label>
                  <input
                    type="password"
                    placeholder="Lascia vuoto per non modificare"
                    value={newPasscode}
                    onChange={(e) => setNewPasscode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              {settings.localPasscodeHash && (
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, localPasscodeHash: '' })}
                  className="text-xs text-red-600 hover:underline"
                >
                  Rimuovi blocco PIN locale
                </button>
              )}
            </div>

            {savedMsg && (
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg">
                <Check className="w-4 h-4" />
                {savedMsg}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Chiudi
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-istituzionale-800 text-white text-xs font-semibold hover:bg-istituzionale-700"
              >
                Salva Configurazione
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
