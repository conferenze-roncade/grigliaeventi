import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar,
  Upload,
  Archive,
  FileText,
  FileSpreadsheet,
  Plus,
  Search,
  Filter,
  Eye,
  Pencil,
  Trash2,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Settings,
  Lock,
  LogOut,
  Clock,
  MapPin,
  Sparkles,
  CheckSquare,
  Square,
  RefreshCw
} from 'lucide-react';
import {
  getTodayRomeISO,
  calcolaGiornoSettimana,
  formattaDataItaliana,
  isEventoInProgramma,
  ordinaEventiCronologicamente,
  componiTestoRsvp,
  TIPOLOGIE_EVENTO
} from './utils/dateUtils';
import {
  analizzaLocandinaConAI,
  calcolaHashFile,
  fileToDataUrl
} from './services/aiService';
import {
  caricaEventi,
  salvaEvento,
  eliminaEvento,
  getSavedSettings,
  getSupabaseClient,
  isCloudConfigured
} from './services/storageService';
import { esportaWordDocx, esportaPdfIstituzionale } from './services/exportService';
import EventFormModal from './components/EventFormModal';
import FlyerPreviewModal from './components/FlyerPreviewModal';
import ExportPreviewModal from './components/ExportPreviewModal';
import SettingsAndMigrationModal from './components/SettingsAndMigrationModal';

export default function App() {
  // Stato autenticazione (Supabase Auth oppure PIN locale)
  const [settings, setSettings] = useState(getSavedSettings());
  const [cloudSession, setCloudSession] = useState(null);
  const [localUnlocked, setLocalUnlocked] = useState(() => !getSavedSettings().localPasscodeHash);
  const [pinInput, setPinInput] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [authError, setAuthError] = useState('');

  // Dati eventi e data odierna Europe/Rome (aggiornata automaticamente)
  const [events, setEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [todayRome, setTodayRome] = useState(getTodayRomeISO());

  // Navigazione sezioni
  const [activeTab, setActiveTab] = useState('programma'); // 'programma' | 'carica' | 'archivio' | 'esporta'

  // Stato caricamento progressivo locandine e coda di verifica pre-conferma
  const [isDragging, setIsDragging] = useState(false);
  const [processingQueue, setProcessingQueue] = useState([]); // [{ id, fileName, status, error }]
  const [pendingReviews, setPendingReviews] = useState([]); // schede estratte da verificare prima dell'inserimento

  // Ricerca, filtri e selezione multipla
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCitta, setFilterCitta] = useState('');
  const [filterTipologia, setFilterTipologia] = useState('');
  const [filterOrganizzatore, setFilterOrganizzatore] = useState('');
  const [filterDataDa, setFilterDataDa] = useState('');
  const [filterDataA, setFilterDataA] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());

  // Modali
  const [editingEvent, setEditingEvent] = useState(null);
  const [isCreatingManual, setIsCreatingManual] = useState(false);
  const [previewFlyerEvent, setPreviewFlyerEvent] = useState(null);
  const [exportModalConfig, setExportModalConfig] = useState(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [exportScope, setExportScope] = useState('programma'); // 'programma' | 'archivio' | 'completo' | 'selezionati'

  // Aggiornamento automatico della data odierna secondo il fuso Europe/Rome ogni 60 secondi
  useEffect(() => {
    const timer = setInterval(() => {
      const currentRome = getTodayRomeISO();
      setTodayRome((prev) => (prev !== currentRome ? currentRome : prev));
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  // Gestione sessione Cloud Supabase
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setCloudSession(data?.session || null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setCloudSession(session);
    });
    return () => listener?.subscription?.unsubscribe();
  }, [settings.supabaseUrl, settings.supabaseAnonKey]);

  const fetchAllEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const loaded = await caricaEventi();
      setEvents(loaded);
    } catch (err) {
      console.error('Errore caricamento eventi:', err);
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    fetchAllEvents();
  }, [fetchAllEvents, cloudSession]);

  // Ripartizione automatica Eventi in Programma (oggi incluso) vs Archivio Eventi Passati
  const eventiInProgramma = useMemo(() => {
    const futuriEOdierni = events.filter((ev) => isEventoInProgramma(ev.data, todayRome));
    return ordinaEventiCronologicamente(futuriEOdierni, true);
  }, [events, todayRome]);

  const eventiArchivio = useMemo(() => {
    const passati = events.filter((ev) => !isEventoInProgramma(ev.data, todayRome));
    return ordinaEventiCronologicamente(passati, true);
  }, [events, todayRome]);

  const prossimoAppuntamento = eventiInProgramma[0] || null;

  // Liste dinamiche per filtri rapidi
  const cittaDisponibili = useMemo(() => {
    const set = new Set(
      events.map((e) => e.citta).filter((c) => c && c !== 'Non indicato')
    );
    return Array.from(set).sort();
  }, [events]);

  // Applicazione filtri e ricerca sulla lista attiva (programma o archivio)
  const baseListForTable = activeTab === 'archivio' ? eventiArchivio : eventiInProgramma;

  const filteredEvents = useMemo(() => {
    return baseListForTable.filter((ev) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const haystack = [
          calcolaGiornoSettimana(ev.data),
          formattaDataItaliana(ev.data),
          ev.citta,
          ev.sede,
          ev.tipologia,
          ev.titolo,
          ev.descrizione,
          ev.organizzatore,
          ev.invitoSpecifico,
          ev.rsvpTesto,
          ev.rsvpEmail
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (filterCitta && ev.citta !== filterCitta) return false;
      if (filterTipologia && ev.tipologia !== filterTipologia) return false;
      if (
        filterOrganizzatore.trim() &&
        !(ev.organizzatore || '').toLowerCase().includes(filterOrganizzatore.toLowerCase())
      ) {
        return false;
      }
      if (filterDataDa && ev.data && ev.data < filterDataDa) return false;
      if (filterDataA && ev.data && ev.data > filterDataA) return false;
      return true;
    });
  }, [
    baseListForTable,
    searchQuery,
    filterCitta,
    filterTipologia,
    filterOrganizzatore,
    filterDataDa,
    filterDataA
  ]);

  // Gestione caricamento multiplo locandine (JPG, JPEG, PNG, PDF) con controllo duplicati
  const processUploadedFiles = async (fileList) => {
    const validFiles = Array.from(fileList).filter((f) => {
      const ext = f.name.split('.').pop().toLowerCase();
      return ['jpg', 'jpeg', 'png', 'pdf'].includes(ext);
    });

    if (validFiles.length === 0) {
      alert('Selezionare file nei formati consentiti: JPG, JPEG, PNG o PDF.');
      return;
    }

    setActiveTab('carica');

    for (const file of validFiles) {
      const queueId = crypto.randomUUID();
      setProcessingQueue((prev) => [
        ...prev,
        { id: queueId, fileName: file.name, status: 'Analisi OCR e AI in corso...', error: null }
      ]);

      try {
        const fileHash = await calcolaHashFile(file);
        const duplicatoHash = events.find((e) => e.locandinaHash && e.locandinaHash === fileHash);
        const previewDataUrl = await fileToDataUrl(file);
        const currentSettings = getSavedSettings();

        const extracted = await analizzaLocandinaConAI(file, currentSettings);

        // Verifica duplicato semantico (stessa data + stesso titolo)
        const duplicatoTitoloData = events.find(
          (e) =>
            extracted.data &&
            e.data === extracted.data &&
            e.titolo.toLowerCase().trim() === extracted.titolo.toLowerCase().trim()
        );

        const avvisi = [...(extracted.avvisiVerifica || [])];
        if (duplicatoHash) {
          avvisi.unshift(
            `ATTENZIONE DUPLICATO: Questa identica locandina risulta già caricata per l'evento "${duplicatoHash.titolo}" (${formattaDataItaliana(duplicatoHash.data)}).`
          );
        } else if (duplicatoTitoloData) {
          avvisi.unshift(
            `POSSIBILE DUPLICATO: Esiste già un evento con lo stesso titolo e data ("${duplicatoTitoloData.titolo}"). Puoi aggiornare quello esistente invece di crearne uno nuovo.`
          );
        }

        setPendingReviews((prev) => [
          ...prev,
          {
            tempId: queueId,
            ...extracted,
            avvisiVerifica: avvisi,
            locandinaNome: file.name,
            locandinaMime: file.type,
            locandinaHash: fileHash,
            _rawFile: file,
            _previewDataUrl: previewDataUrl,
            _existingDuplicateId: duplicatoHash?.id || duplicatoTitoloData?.id || null
          }
        ]);

        setProcessingQueue((prev) =>
          prev.map((item) =>
            item.id === queueId ? { ...item, status: 'Completata — Pronta per verifica' } : item
          )
        );
      } catch (err) {
        setProcessingQueue((prev) =>
          prev.map((item) =>
            item.id === queueId ? { ...item, status: 'Errore', error: err.message } : item
          )
        );
      }
    }
  };

  const handleConfirmPending = async (reviewItem, overwriteExistingId = null) => {
    const {
      tempId,
      _rawFile,
      _previewDataUrl,
      _existingDuplicateId,
      avvisiVerifica,
      ...cleanEvent
    } = reviewItem;

    const saved = await salvaEvento(
      {
        ...cleanEvent,
        ...(overwriteExistingId ? { id: overwriteExistingId } : {})
      },
      _rawFile,
      _previewDataUrl
    );

    setEvents((prev) => {
      const idx = prev.findIndex((e) => e.id === saved.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = saved;
        return copy;
      }
      return [...prev, saved];
    });

    setPendingReviews((prev) => prev.filter((r) => r.tempId !== tempId));
    setProcessingQueue((prev) => prev.filter((q) => q.id !== tempId));
  };

  const updatePendingField = (tempId, field, value) => {
    setPendingReviews((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, [field]: value } : item))
    );
  };

  const handleSaveEditedOrManual = async (formData, newFile) => {
    let fileHash = formData.locandinaHash || '';
    if (newFile) {
      fileHash = await calcolaHashFile(newFile);
    }
    const saved = await salvaEvento({ ...formData, locandinaHash: fileHash }, newFile);
    setEvents((prev) => {
      const idx = prev.findIndex((e) => e.id === saved.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = saved;
        return copy;
      }
      return [...prev, saved];
    });
  };

  const handleDeleteEvent = async (ev) => {
    if (
      !window.confirm(
        `Confermi l'eliminazione definitiva dell'appuntamento "${ev.titolo}" del ${formattaDataItaliana(ev.data)}?`
      )
    ) {
      return;
    }
    await eliminaEvento(ev);
    setEvents((prev) => prev.filter((x) => x.id !== ev.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(ev.id);
      return next;
    });
  };

  const toggleSelectId = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const allSelected =
      filteredEvents.length > 0 && filteredEvents.every((e) => selectedIds.has(e.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        filteredEvents.forEach((e) => next.delete(e.id));
      } else {
        filteredEvents.forEach((e) => next.add(e.id));
      }
      return next;
    });
  };

  // Risoluzione elenco eventi per esportazione secondo le 4 modalità richieste
  const getEventsForExportScope = (scope) => {
    if (scope === 'selezionati') {
      return ordinaEventiCronologicamente(
        events.filter((e) => selectedIds.has(e.id)),
        true
      );
    }
    if (scope === 'archivio') return eventiArchivio;
    if (scope === 'completo') return ordinaEventiCronologicamente(events, true);
    return eventiInProgramma;
  };

  const getTitleForExportScope = (scope) => {
    if (scope === 'selezionati') return 'Agenda Istituzionale — Appuntamenti Selezionati';
    if (scope === 'archivio') return 'Agenda Istituzionale — Archivio Storico Eventi';
    if (scope === 'completo') return 'Agenda Istituzionale — Archivio Completo';
    return 'Agenda Istituzionale — Eventi in Programma';
  };

  // Gestione Login Supabase Auth
  const handleSupabaseAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const fn =
      authMode === 'signup'
        ? supabase.auth.signUp({ email: authEmail, password: authPassword })
        : supabase.auth.signInWithPassword({ email: authEmail, password: authPassword });

    const { error } = await fn;
    if (error) {
      setAuthError(error.message);
    }
  };

  // Schermata di blocco accesso riservato (se configurato Supabase Auth o PIN locale)
  if (isCloudConfigured() && !cloudSession) {
    return (
      <div className="min-h-screen bg-istituzionale-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-istituzionale-800 text-white flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-istituzionale-900">Agenda Istituzionale</h1>
            <p className="text-xs text-slate-500">
              Accesso riservato con sincronizzazione Cloud permanente
            </p>
          </div>

          <form onSubmit={handleSupabaseAuth} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Indirizzo Email Istituzionale
              </label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            {authError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                {authError}
              </p>
            )}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-istituzionale-800 hover:bg-istituzionale-700 text-white text-sm font-semibold"
            >
              {authMode === 'signup' ? 'Crea Account Riservato' : 'Accedi all’Agenda'}
            </button>
          </form>

          <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
              className="text-blue-700 hover:underline font-medium"
            >
              {authMode === 'login' ? 'Prima configurazione? Registrati' : 'Hai già un account? Accedi'}
            </button>
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="hover:underline"
            >
              Impostazioni
            </button>
          </div>
        </div>
        {showSettingsModal && (
          <SettingsAndMigrationModal
            onClose={() => {
              setSettings(getSavedSettings());
              setShowSettingsModal(false);
            }}
            onDataImported={fetchAllEvents}
          />
        )}
      </div>
    );
  }

  if (!localUnlocked && settings.localPasscodeHash) {
    return (
      <div className="min-h-screen bg-istituzionale-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-8 space-y-5 text-center">
          <Lock className="w-10 h-10 text-istituzionale-800 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Agenda Istituzionale Protetta</h1>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (btoa(pinInput) === settings.localPasscodeHash) {
                setLocalUnlocked(true);
              } else {
                alert('Password non corretta.');
              }
            }}
            className="space-y-3"
          >
            <input
              type="password"
              placeholder="Inserisci PIN / Password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-center"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-istituzionale-800 text-white text-sm font-semibold"
            >
              Sblocca Agenda
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header Istituzionale */}
      <header className="bg-istituzionale-800 text-white shadow-md sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shadow-inner">
              <Calendar className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                Agenda Appuntamenti Istituzionali
              </h1>
              <p className="text-xs text-blue-200">
                Data riferimento (Europe/Rome):{' '}
                <span className="font-semibold capitalize">
                  {calcolaGiornoSettimana(todayRome)} {formattaDataItaliana(todayRome, true)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setIsCreatingManual(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Nuovo Manuale
            </button>
            <button
              onClick={() => setActiveTab('carica')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold shadow transition-colors"
            >
              <Upload className="w-4 h-4" />
              Carica Locandine
              {pendingReviews.length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 bg-amber-400 text-slate-950 rounded-full text-[11px]">
                  {pendingReviews.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setShowSettingsModal(true)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20"
              title="Impostazioni Cloud, Sicurezza e Backup"
            >
              <Settings className="w-4 h-4" />
            </button>
            {cloudSession && (
              <button
                onClick={async () => {
                  const sb = getSupabaseClient();
                  if (sb) await sb.auth.signOut();
                }}
                className="p-2 rounded-xl bg-white/10 hover:bg-red-500/30"
                title="Disconnetti sessione"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* 1. DASHBOARD SINTETICA */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div
            onClick={() => setActiveTab('programma')}
            className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm cursor-pointer hover:border-blue-400 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Eventi in Programma
              </span>
              <span className="p-2 rounded-lg bg-blue-50 text-blue-700">
                <Calendar className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-2 text-3xl font-extrabold text-istituzionale-800">
              {eventiInProgramma.length}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Appuntamenti odierni e futuri attivi in griglia
            </p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Prossimo Appuntamento
              </span>
              <span className="p-2 rounded-lg bg-emerald-50 text-emerald-700">
                <Clock className="w-5 h-5" />
              </span>
            </div>
            {prossimoAppuntamento ? (
              <div className="mt-2">
                <div className="text-sm font-bold text-istituzionale-800 line-clamp-1">
                  {prossimoAppuntamento.titolo}
                </div>
                <div className="text-xs font-semibold text-blue-700 mt-0.5 capitalize">
                  {calcolaGiornoSettimana(prossimoAppuntamento.data)}{' '}
                  {formattaDataItaliana(prossimoAppuntamento.data)} — Ore{' '}
                  {prossimoAppuntamento.orario}
                </div>
                <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 line-clamp-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  {prossimoAppuntamento.citta} — {prossimoAppuntamento.sede}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-400 italic">
                Nessun appuntamento futuro in calendario
              </p>
            )}
          </div>

          <div
            onClick={() => setActiveTab('archivio')}
            className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm cursor-pointer hover:border-slate-400 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Archivio Storico Eventi
              </span>
              <span className="p-2 rounded-lg bg-slate-100 text-slate-700">
                <Archive className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-2 text-3xl font-extrabold text-slate-700">
              {eventiArchivio.length}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Trasferiti automaticamente dal giorno successivo
            </p>
          </div>
        </section>

        {/* Barra di Navigazione Sezioni & Pulsanti Rapidi Esportazione */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2.5 rounded-2xl border border-slate-200 shadow-sm">
          <nav className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setActiveTab('programma')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
                activeTab === 'programma'
                  ? 'bg-istituzionale-800 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Calendar className="w-4 h-4" />
              Eventi in programma ({eventiInProgramma.length})
            </button>

            <button
              onClick={() => setActiveTab('carica')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
                activeTab === 'carica'
                  ? 'bg-istituzionale-800 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Upload className="w-4 h-4" />
              Carica locandine
              {pendingReviews.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-900 text-[10px]">
                  {pendingReviews.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('archivio')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
                activeTab === 'archivio'
                  ? 'bg-istituzionale-800 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Archive className="w-4 h-4" />
              Archivio eventi ({eventiArchivio.length})
            </button>

            <button
              onClick={() => setActiveTab('esporta')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
                activeTab === 'esporta'
                  ? 'bg-istituzionale-800 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileText className="w-4 h-4" />
              Esportazione Word / PDF
            </button>
          </nav>

          {/* Pulsanti rapidi ESPORTA WORD e ESPORTA PDF sempre accessibili */}
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 && (
              <span className="text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg">
                {selectedIds.size} selezionati
              </span>
            )}
            <button
              onClick={() => {
                const scope =
                  selectedIds.size > 0
                    ? 'selezionati'
                    : activeTab === 'archivio'
                    ? 'archivio'
                    : 'programma';
                const list = getEventsForExportScope(scope);
                if (!list.length) return alert('Nessun evento da esportare nella vista selezionata.');
                esportaWordDocx(list, getTitleForExportScope(scope));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm"
            >
              <FileText className="w-3.5 h-3.5" />
              ESPORTA WORD (.docx)
            </button>
            <button
              onClick={() => {
                const scope =
                  selectedIds.size > 0
                    ? 'selezionati'
                    : activeTab === 'archivio'
                    ? 'archivio'
                    : 'programma';
                const list = getEventsForExportScope(scope);
                if (!list.length) return alert('Nessun evento da esportare nella vista selezionata.');
                esportaPdfIstituzionale(list, getTitleForExportScope(scope));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold shadow-sm"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              ESPORTA PDF
            </button>
          </div>
        </div>

        {/* SEZIONE: CARICA LOCANDINE & VERIFICA AUTOMATICA */}
        {activeTab === 'carica' && (
          <section className="space-y-6">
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
                  processUploadedFiles(e.dataTransfer.files);
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-10 text-center transition-all ${
                isDragging
                  ? 'border-blue-600 bg-blue-50'
                  : 'border-slate-300 bg-white hover:border-blue-400'
              }`}
            >
              <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto mb-3">
                <Sparkles className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-bold text-istituzionale-800">
                Trascina qui una o più locandine (Drag & Drop)
              </h2>
              <p className="text-xs text-slate-500 mt-1 max-w-xl mx-auto">
                Formati supportati: <strong>JPG, JPEG, PNG, PDF</strong>. Il motore OCR + AI leggerà
                automaticamente testo, data, giorno della settimana, città, sede, organizzatore,
                inviti istituzionali e modalità RSVP proponendoti la scheda precompilata.
              </p>
              <label className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-istituzionale-800 hover:bg-istituzionale-700 text-white text-xs font-bold cursor-pointer shadow">
                <Upload className="w-4 h-4" />
                Seleziona Locandine dal Dispositivo
                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      processUploadedFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
            </div>

            {/* Indicatore stato elaborazione */}
            {processingQueue.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Stato Elaborazione OCR / AI
                </h3>
                {processingQueue.map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <span className="font-semibold text-slate-800">{q.fileName}</span>
                    {q.error ? (
                      <span className="text-red-600 font-medium">{q.error}</span>
                    ) : (
                      <span className="text-blue-700 font-medium flex items-center gap-1.5">
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            q.status.includes('corso') ? 'animate-spin' : ''
                          }`}
                        />
                        {q.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Schede precompilate da verificare e confermare */}
            {pendingReviews.map((rev) => (
              <div
                key={rev.tempId}
                className="bg-white rounded-2xl border-2 border-blue-200 shadow-md overflow-hidden"
              >
                <div className="bg-blue-50 px-6 py-3.5 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-800">
                      Anteprima Scheda Estratta — Verifica e Conferma Inserimento
                    </span>
                    <h4 className="text-sm font-bold text-istituzionale-900">
                      File: {rev.locandinaNome}
                    </h4>
                  </div>
                  <button
                    onClick={() => {
                      setPendingReviews((prev) => prev.filter((x) => x.tempId !== rev.tempId));
                      setProcessingQueue((prev) => prev.filter((x) => x.id !== rev.tempId));
                    }}
                    className="text-xs text-red-600 hover:underline font-medium"
                  >
                    Scarta scheda
                  </button>
                </div>

                <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Anteprima visiva locandina */}
                  <div className="lg:col-span-4 bg-slate-100 rounded-xl p-3 flex items-center justify-center border border-slate-200 max-h-[440px] overflow-hidden">
                    {rev.locandinaMime === 'application/pdf' ||
                    rev.locandinaNome.toLowerCase().endsWith('.pdf') ? (
                      <iframe
                        src={rev._previewDataUrl}
                        title={rev.locandinaNome}
                        className="w-full h-96 rounded bg-white"
                      />
                    ) : (
                      <img
                        src={rev._previewDataUrl}
                        alt={rev.locandinaNome}
                        className="max-h-96 object-contain rounded"
                      />
                    )}
                  </div>

                  {/* Campi editabili pre-inserimento */}
                  <div className="lg:col-span-8 space-y-4">
                    {rev.avvisiVerifica?.length > 0 && (
                      <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 text-xs text-amber-900 space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                          Verifica manuale richiesta:
                        </div>
                        <ul className="list-disc list-inside">
                          {rev.avvisiVerifica.map((avv, i) => (
                            <li key={i}>{avv}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Data Evento
                        </label>
                        <input
                          type="date"
                          value={rev.data}
                          onChange={(e) => updatePendingField(rev.tempId, 'data', e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Giorno (Automatico)
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={calcolaGiornoSettimana(rev.data)}
                          className="w-full rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Orario
                        </label>
                        <input
                          type="text"
                          value={rev.orario}
                          onChange={(e) => updatePendingField(rev.tempId, 'orario', e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Tipologia
                        </label>
                        <select
                          value={rev.tipologia}
                          onChange={(e) =>
                            updatePendingField(rev.tempId, 'tipologia', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                        >
                          {TIPOLOGIE_EVENTO.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Città
                        </label>
                        <input
                          type="text"
                          value={rev.citta}
                          onChange={(e) => updatePendingField(rev.tempId, 'citta', e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Sede Specifica
                        </label>
                        <input
                          type="text"
                          value={rev.sede}
                          onChange={(e) => updatePendingField(rev.tempId, 'sede', e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Titolo Ufficiale
                      </label>
                      <input
                        type="text"
                        value={rev.titolo}
                        onChange={(e) => updatePendingField(rev.tempId, 'titolo', e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Descrizione Sintetica
                      </label>
                      <textarea
                        rows={2}
                        value={rev.descrizione}
                        onChange={(e) =>
                          updatePendingField(rev.tempId, 'descrizione', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Proponente / Organizzatore Principale
                        </label>
                        <input
                          type="text"
                          value={rev.organizzatore}
                          onChange={(e) =>
                            updatePendingField(rev.tempId, 'organizzatore', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Invito Specifico
                        </label>
                        <input
                          type="text"
                          value={rev.invitoSpecifico}
                          onChange={(e) =>
                            updatePendingField(rev.tempId, 'invitoSpecifico', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          RSVP / Iscrizione (vuoto se assente)
                        </label>
                        <input
                          type="text"
                          value={rev.rsvpTesto}
                          onChange={(e) =>
                            updatePendingField(rev.tempId, 'rsvpTesto', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Link Iscrizione Cliccabile
                        </label>
                        <input
                          type="text"
                          value={rev.rsvpLink}
                          onChange={(e) =>
                            updatePendingField(rev.tempId, 'rsvpLink', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Email Conferma
                        </label>
                        <input
                          type="text"
                          value={rev.rsvpEmail}
                          onChange={(e) =>
                            updatePendingField(rev.tempId, 'rsvpEmail', e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                      {rev._existingDuplicateId && (
                        <button
                          type="button"
                          onClick={() => handleConfirmPending(rev, rev._existingDuplicateId)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                        >
                          Aggiorna Evento Esistente (Evita Duplicato)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleConfirmPending(rev)}
                        className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Conferma e Inserisci in Griglia
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* SEZIONE: ESPORTAZIONE DEDICATA CON ANTEPRIMA */}
        {activeTab === 'esporta' && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-istituzionale-800">
                Centro Esportazione Documenti Ufficiali (Word .docx e PDF)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Documenti impaginati in formato A4 Orizzontale con intestazioni delle 9 colonne
                ripetute su ogni pagina, ordinamento cronologico e link RSVP cliccabili.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  id: 'programma',
                  label: '1. Eventi in programma',
                  desc: `Esporta appuntamenti odierni e futuri (${eventiInProgramma.length})`
                },
                {
                  id: 'archivio',
                  label: '2. Archivio storico',
                  desc: `Esporta appuntamenti già trascorsi (${eventiArchivio.length})`
                },
                {
                  id: 'completo',
                  label: '3. Archivio completo',
                  desc: `Esporta tutti gli eventi nel database (${events.length})`
                },
                {
                  id: 'selezionati',
                  label: '4. Solo eventi selezionati',
                  desc: `Esporta le righe spuntate nella griglia (${selectedIds.size})`
                }
              ].map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setExportScope(opt.id)}
                  className={`text-left p-4 rounded-xl border-2 transition-all ${
                    exportScope === opt.id
                      ? 'border-istituzionale-800 bg-blue-50/40'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-bold text-istituzionale-900">{opt.label}</div>
                  <div className="text-xs text-slate-500 mt-1">{opt.desc}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={() => {
                  const list = getEventsForExportScope(exportScope);
                  if (!list.length) return alert('Nessun evento presente nella modalità scelta.');
                  setExportModalConfig({
                    eventi: list,
                    titolo: getTitleForExportScope(exportScope)
                  });
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800"
              >
                <Eye className="w-4 h-4 text-blue-700" />
                Anteprima Documento Prima del Download
              </button>

              <button
                onClick={() => {
                  const list = getEventsForExportScope(exportScope);
                  if (!list.length) return alert('Nessun evento presente nella modalità scelta.');
                  esportaWordDocx(list, getTitleForExportScope(exportScope));
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow"
              >
                <FileText className="w-4 h-4" />
                ESPORTA WORD (.docx)
              </button>

              <button
                onClick={() => {
                  const list = getEventsForExportScope(exportScope);
                  if (!list.length) return alert('Nessun evento presente nella modalità scelta.');
                  esportaPdfIstituzionale(list, getTitleForExportScope(exportScope));
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold shadow"
              >
                <FileSpreadsheet className="w-4 h-4" />
                ESPORTA PDF
              </button>
            </div>
          </section>
        )}

        {/* SEZIONE GRIGLIA 9 COLONNE: EVENTI IN PROGRAMMA oppure ARCHIVIO EVENTI */}
        {(activeTab === 'programma' || activeTab === 'archivio') && (
          <section className="space-y-4">
            {/* Barra di Ricerca e Filtri Multipli */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="lg:col-span-2 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cerca titolo, sede, invito, descrizione..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600 outline-none"
                  />
                </div>

                <select
                  value={filterCitta}
                  onChange={(e) => setFilterCitta(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="">Tutte le città</option>
                  {cittaDisponibili.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  value={filterTipologia}
                  onChange={(e) => setFilterTipologia(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="">Tutte le tipologie</option>
                  {TIPOLOGIE_EVENTO.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  placeholder="Filtra organizzatore..."
                  value={filterOrganizzatore}
                  onChange={(e) => setFilterOrganizzatore(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />

                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    title="Data da"
                    value={filterDataDa}
                    onChange={(e) => setFilterDataDa(e.target.value)}
                    className="w-1/2 rounded-xl border border-slate-300 px-2 py-2 text-xs"
                  />
                  <input
                    type="date"
                    title="Data a"
                    value={filterDataA}
                    onChange={(e) => setFilterDataA(e.target.value)}
                    className="w-1/2 rounded-xl border border-slate-300 px-2 py-2 text-xs"
                  />
                </div>
              </div>

              {(searchQuery ||
                filterCitta ||
                filterTipologia ||
                filterOrganizzatore ||
                filterDataDa ||
                filterDataA) && (
                <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                  <span className="flex items-center gap-1">
                    <Filter className="w-3.5 h-3.5" />
                    Risultati filtrati: <strong>{filteredEvents.length}</strong>
                  </span>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setFilterCitta('');
                      setFilterTipologia('');
                      setFilterOrganizzatore('');
                      setFilterDataDa('');
                      setFilterDataA('');
                    }}
                    className="text-blue-700 hover:underline font-medium"
                  >
                    Azzera filtri
                  </button>
                </div>
              )}
            </div>

            {/* Tabella Ufficiale a 9 Colonne */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-istituzionale-800 uppercase tracking-wide">
                    {activeTab === 'archivio'
                      ? 'Archivio Storico Eventi Trascorsi'
                      : 'Griglia Ufficiale Eventi in Programma (Ordinamento Cronologico)'}
                  </h2>
                </div>
                {selectedIds.size > 0 && (
                  <button
                    onClick={() => setSelectedIds(new Set())}
                    className="text-xs text-slate-600 hover:underline"
                  >
                    Deseleziona tutti ({selectedIds.size})
                  </button>
                )}
              </div>

              {loadingEvents ? (
                <div className="p-12 text-center text-sm text-slate-500">
                  Caricamento agenda istituzionale in corso...
                </div>
              ) : filteredEvents.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    {activeTab === 'archivio'
                      ? 'Nessun evento presente nell’archivio storico.'
                      : 'Nessun appuntamento in programma corrispondente ai criteri.'}
                  </p>
                  {activeTab === 'programma' && (
                    <button
                      onClick={() => setActiveTab('carica')}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-istituzionale-800 text-white text-xs font-semibold"
                    >
                      <Upload className="w-4 h-4" />
                      Carica la prima locandina
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-istituzionale-800 text-white">
                        <th className="p-3 w-9 text-center">
                          <button
                            onClick={toggleSelectAllVisible}
                            title="Seleziona/Deseleziona visibili"
                            className="inline-flex items-center justify-center"
                          >
                            {filteredEvents.length > 0 &&
                            filteredEvents.every((e) => selectedIds.has(e.id)) ? (
                              <CheckSquare className="w-4 h-4 text-blue-300" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-300" />
                            )}
                          </button>
                        </th>
                        <th className="p-3 font-semibold">1. Giorno della settimana</th>
                        <th className="p-3 font-semibold">2. Data</th>
                        <th className="p-3 font-semibold">3. Orario</th>
                        <th className="p-3 font-semibold">4. Luogo</th>
                        <th className="p-3 font-semibold">5. Tipologia dell’evento</th>
                        <th className="p-3 font-semibold min-w-[260px]">6. Titolo e descrizione</th>
                        <th className="p-3 font-semibold">7. Proponente/Organizzatore</th>
                        <th className="p-3 font-semibold">8. Invito specifico</th>
                        <th className="p-3 font-semibold min-w-[170px]">9. RSVP / Iscrizione</th>
                        <th className="p-3 font-semibold text-right">Azioni</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredEvents.map((ev) => {
                        const isToday = ev.data === todayRome;
                        const testoRsvp = componiTestoRsvp(ev);
                        const selected = selectedIds.has(ev.id);

                        return (
                          <tr
                            key={ev.id}
                            className={`transition-colors ${
                              selected
                                ? 'bg-blue-50/70'
                                : isToday
                                ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="p-3 align-top text-center">
                              <button onClick={() => toggleSelectId(ev.id)}>
                                {selected ? (
                                  <CheckSquare className="w-4 h-4 text-blue-700" />
                                ) : (
                                  <Square className="w-4 h-4 text-slate-400" />
                                )}
                              </button>
                            </td>

                            {/* 1. Giorno della settimana per esteso */}
                            <td className="p-3 align-top font-medium text-slate-800 whitespace-nowrap">
                              {calcolaGiornoSettimana(ev.data)}
                              {isToday && (
                                <span className="block mt-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold w-fit">
                                  OGGI
                                </span>
                              )}
                            </td>

                            {/* 2. Data */}
                            <td className="p-3 align-top font-bold text-istituzionale-800 whitespace-nowrap">
                              {formattaDataItaliana(ev.data)}
                            </td>

                            {/* 3. Orario */}
                            <td className="p-3 align-top text-slate-700 whitespace-nowrap">
                              {ev.orario || 'Non indicato'}
                            </td>

                            {/* 4. Luogo: Città riga 1, Sede riga sottostante */}
                            <td className="p-3 align-top">
                              <div className="font-bold text-slate-900">
                                {ev.citta || 'Non indicato'}
                              </div>
                              <div className="text-slate-600 mt-0.5">
                                {ev.sede || 'Non indicato'}
                              </div>
                            </td>

                            {/* 5. Tipologia */}
                            <td className="p-3 align-top">
                              <span className="inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-istituzionale-800 border border-slate-200">
                                {ev.tipologia || 'Non indicato'}
                              </span>
                            </td>

                            {/* 6. Titolo e descrizione */}
                            <td className="p-3 align-top">
                              <div className="font-bold text-istituzionale-900 text-[13px] leading-snug">
                                {ev.titolo}
                              </div>
                              <p className="text-slate-600 mt-1 leading-relaxed">
                                {ev.descrizione}
                              </p>
                            </td>

                            {/* 7. Proponente/Organizzatore */}
                            <td className="p-3 align-top font-medium text-slate-800">
                              {ev.organizzatore || 'Non indicato'}
                            </td>

                            {/* 8. Invito specifico */}
                            <td className="p-3 align-top text-slate-700">
                              {ev.invitoSpecifico || 'Non indicato'}
                            </td>

                            {/* 9. RSVP / Iscrizione (completamente vuota se non previsto) */}
                            <td className="p-3 align-top">
                              {testoRsvp && (
                                <div className="text-slate-800 font-medium">{testoRsvp}</div>
                              )}
                              {ev.rsvpLink && (
                                <a
                                  href={
                                    ev.rsvpLink.startsWith('http')
                                      ? ev.rsvpLink
                                      : `https://${ev.rsvpLink}`
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 mt-1 text-blue-700 hover:text-blue-900 font-semibold underline break-all"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  Link iscrizione
                                </a>
                              )}
                            </td>

                            {/* Azioni: Locandina/Dettaglio, Modifica, Elimina */}
                            <td className="p-3 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  onClick={() => setPreviewFlyerEvent(ev)}
                                  className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-700"
                                  title="Visualizza scheda completa e locandina originale"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => setEditingEvent(ev)}
                                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700"
                                  title="Modifica appuntamento o sostituisci locandina"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDeleteEvent(ev)}
                                  className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"
                                  title="Elimina evento"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Modali */}
      {isCreatingManual && (
        <EventFormModal
          title="Inserisci Nuovo Appuntamento Manuale"
          initialData={{ data: todayRome }}
          onClose={() => setIsCreatingManual(false)}
          onSave={handleSaveEditedOrManual}
        />
      )}

      {editingEvent && (
        <EventFormModal
          title="Modifica Appuntamento Istituzionale"
          initialData={editingEvent}
          onClose={() => setEditingEvent(null)}
          onSave={handleSaveEditedOrManual}
        />
      )}

      {previewFlyerEvent && (
        <FlyerPreviewModal
          evento={previewFlyerEvent}
          onClose={() => setPreviewFlyerEvent(null)}
        />
      )}

      {exportModalConfig && (
        <ExportPreviewModal
          eventi={exportModalConfig.eventi}
          titolo={exportModalConfig.titolo}
          onClose={() => setExportModalConfig(null)}
          onDownloadWord={() =>
            esportaWordDocx(exportModalConfig.eventi, exportModalConfig.titolo)
          }
          onDownloadPdf={() =>
            esportaPdfIstituzionale(exportModalConfig.eventi, exportModalConfig.titolo)
          }
        />
      )}

      {showSettingsModal && (
        <SettingsAndMigrationModal
          onClose={() => {
            setSettings(getSavedSettings());
            setShowSettingsModal(false);
          }}
          onDataImported={fetchAllEvents}
        />
      )}
    </div>
  );
}
