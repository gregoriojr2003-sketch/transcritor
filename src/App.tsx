import React, { useState, useRef, useEffect } from 'react';
import {
  FileAudio,
  Globe,
  FileDown,
  Mic,
  Square,
  Send,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  Trash2,
  FolderOpen,
  Upload,
  RotateCcw,
  Stamp,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldCheck,
  LogIn,
  LogOut,
  Crown,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  DiligenceOption,
  DiligenceRecord,
  LaudoOfficialMetadata,
  MediaAttachment,
  QuotaStatus,
} from './types';
import { INITIAL_GREETING_RECORD } from './data/sampleCases';
import { TypewriterPaper } from './components/TypewriterPaper';
import { LoginGate } from './components/LoginGate';
import { AdminVipPanel } from './components/AdminVipPanel';
import { typewriterAudio } from './utils/typewriterAudio';
import { getDeviceIdentity } from './utils/deviceFingerprint';
import { auth, googleProvider } from './firebase';

interface CompactOption {
  number: DiligenceOption;
  shortLabel: string;
  modelCode: string;
}

const COMPACT_OPTIONS: CompactOption[] = [
  { number: 1, shortLabel: '1) Literal Completa', modelCode: 'Áudio/Vídeo' },
  { number: 2, shortLabel: '2) Fonética / Trecho', modelCode: 'Acústica' },
  { number: 3, shortLabel: '3) Falantes / Diálogos', modelCode: 'Interlocutores' },
  { number: 4, shortLabel: '4) Relatório Sintético', modelCode: 'Síntese' },
  { number: 5, shortLabel: '5) Contradições', modelCode: 'Inconsistências' },
  { number: 6, shortLabel: '6) Página da Web', modelCode: 'Matéria Principal' },
  { number: 7, shortLabel: '7) Perfil de Autor', modelCode: 'Posts Públicos' },
  { number: 8, shortLabel: '8) Exportar DOCX', modelCode: 'Laudo Word' },
];

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showProtocolDrawer, setShowProtocolDrawer] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [copiedFooter, setCopiedFooter] = useState(false);
  const [mobileSection, setMobileSection] = useState<'all' | 'entrada' | 'folha'>('all');

  // Official 'Laudo de Análise Investigativa' Metadata fields (applied to all DOCX exports)
  const [laudoMeta, setLaudoMeta] = useState<LaudoOfficialMetadata>({
    protocolNumber: 'LP-2026/492018',
    expertName: 'Gregório — Analista Forense',
    expertRole: 'Perito Transcritor Forense',
    issueDate: new Date().toLocaleString('pt-BR'),
    signatureLine: 'GREGÓRIO · PERITO DE INTELIGÊNCIA FORENSE',
  });

  // Active diligence state
  const [selectedOption, setSelectedOption] = useState<DiligenceOption | null>(1);
  const [combineWithOption8, setCombineWithOption8] = useState<boolean>(false);
  const [targetUrl, setTargetUrl] = useState<string>('');
  const [userMessage, setUserMessage] = useState<string>('');
  const [mediaAttachment, setMediaAttachment] = useState<MediaAttachment | null>(null);

  // Live microphone audio recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  // Records & execution state (starts clean with no preloaded transcription)
  const [records, setRecords] = useState<DiligenceRecord[]>([]);
  const [activeRecordId, setActiveRecordId] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [adminSession, setAdminSession] = useState<{ token: string; email: string } | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const paperViewportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    typewriterAudio.enabled = soundEnabled;
  }, [soundEnabled]);

  const getActiveBearerToken = async (
    overrideUser?: User | null,
    overrideAdmin?: { token: string; email: string } | null
  ): Promise<string | null> => {
    const activeAdmin = overrideAdmin !== undefined ? overrideAdmin : adminSession;
    if (activeAdmin?.token) return activeAdmin.token;
    const activeUser = overrideUser !== undefined ? overrideUser : currentUser;
    if (activeUser) return await activeUser.getIdToken();
    return null;
  };

  const fetchQuotaStatus = async (
    user: User | null,
    adminOverride?: { token: string; email: string } | null
  ) => {
    const token = await getActiveBearerToken(user, adminOverride);
    if (!token) {
      setQuota(null);
      return;
    }
    try {
      const identity = await getDeviceIdentity();
      const res = await fetch('/api/gregorio/quota', {
        method: 'GET',
        credentials: 'include',
        headers: {
          'X-Device-Signature': identity.deviceSignature,
          'X-Device-Token': identity.deviceToken,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { quota?: QuotaStatus };
      if (data.quota) {
        setQuota(data.quota);
      }
    } catch {
      // Ignore transient quota check failure on initial load; server enforces on analyze
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      if (user) {
        void fetchQuotaStatus(user, null);
      }
    });
    return () => unsubscribe();
  }, []);

  const handleAdminSignIn = async () => {
    setAuthLoading(true);
    setErrorMessage(null);
    typewriterAudio.playKeyClack();
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setCurrentUser(cred.user);
      await fetchQuotaStatus(cred.user, null);
      typewriterAudio.playCarriageReturnBell();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setErrorMessage('Não foi possível concluir o login Google. Permita pop-ups e tente novamente.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminSignOut = async () => {
    setAuthLoading(true);
    typewriterAudio.playKeyClack();
    try {
      if (currentUser) {
        await signOut(auth);
      }
      setCurrentUser(null);
      setAdminSession(null);
      setQuota(null);
    } finally {
      setAuthLoading(false);
    }
  };

  const activeRecord: DiligenceRecord | undefined =
    records.find((r) => r.id === activeRecordId) || records[0];

  const hasAnyContent =
    records.length > 0 ||
    Boolean(userMessage.trim() || targetUrl.trim() || mediaAttachment || errorMessage);

  const formatDuration = (totalSec: number): string => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = Math.floor(totalSec % 60);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Handle local audio/video file selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isPrivileged = Boolean(quota?.isAdmin || quota?.isVip);
    const maxBytes = isPrivileged ? 30 * 1024 * 1024 : 12 * 1024 * 1024;
    if (file.size > maxBytes) {
      setErrorMessage(
        isPrivileged
          ? 'Limite técnico máximo de 30 MB por arquivo.'
          : 'Limite máximo de 12 MB por arquivo na degustação gratuita.'
      );
      return;
    }

    setErrorMessage(null);
    typewriterAudio.playKeyClack();

    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = reader.result as string;
      const base64Data = resultStr.split(',')[1] || '';
      const previewUrl = URL.createObjectURL(file);

      const mediaEl = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio');
      mediaEl.preload = 'metadata';
      mediaEl.onloadedmetadata = () => {
        const dur = Number.isFinite(mediaEl.duration) ? formatDuration(mediaEl.duration) : undefined;
        setMediaAttachment({
          name: file.name,
          mimeType: file.type || 'audio/mpeg',
          base64Data,
          sizeBytes: file.size,
          duration: dur,
          previewUrl,
        });
      };
      mediaEl.onerror = () => {
        setMediaAttachment({
          name: file.name,
          mimeType: file.type || 'audio/mpeg',
          base64Data,
          sizeBytes: file.size,
          previewUrl,
        });
      };
      mediaEl.src = previewUrl;
    };
    reader.readAsDataURL(file);
  };

  // Live microphone recording
  const startLiveRecording = async () => {
    setErrorMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
        const isPrivileged = Boolean(quota?.isAdmin || quota?.isVip);
        const maxRecBytes = isPrivileged ? 30 * 1024 * 1024 : 12 * 1024 * 1024;
        if (blob.size > maxRecBytes) {
          setErrorMessage(
            isPrivileged
              ? 'Gravação excedeu o limite técnico de 30 MB.'
              : 'Gravação excedeu o limite de 12 MB da degustação gratuita.'
          );
          return;
        }
        const previewUrl = URL.createObjectURL(blob);
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64Data = (reader.result as string).split(',')[1] || '';
          setMediaAttachment({
            name: `oitiva_${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.webm`,
            mimeType: 'audio/webm',
            base64Data,
            sizeBytes: blob.size,
            duration: formatDuration(recordingSeconds),
            previewUrl,
          });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      typewriterAudio.playKeyClack();

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setErrorMessage('Microfone indisponível. Anexe um arquivo de áudio ou vídeo.');
    }
  };

  const stopLiveRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      typewriterAudio.playCarriageReturnBell();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  // Export official 'Laudo de Análise Investigativa' DOCX
  const handleExportDocx = async (recordToExport?: DiligenceRecord) => {
    const content = recordToExport?.markdownBlock;
    if (!recordToExport || !content || !content.trim()) {
      setErrorMessage('Processe ou selecione um laudo antes de baixar o DOCX.');
      return;
    }

    setIsExportingDocx(true);
    setErrorMessage(null);
    typewriterAudio.playCarriageReturnBell();

    const effectiveMeta: LaudoOfficialMetadata = recordToExport.laudoMeta || {
      ...laudoMeta,
      protocolNumber: laudoMeta.protocolNumber || recordToExport.caseRef,
    };

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const bearerToken = await getActiveBearerToken();
      if (bearerToken) {
        headers.Authorization = `Bearer ${bearerToken}`;
      }
      const response = await fetch('/api/gregorio/export-docx', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          markdownContent: content,
          caseRef: effectiveMeta.protocolNumber,
          laudoMeta: effectiveMeta,
        }),
      });

      if (!response.ok) {
        const errData = (await response.json()) as { error?: string };
        throw new Error(errData.error || 'Falha ao gerar arquivo DOCX.');
      }

      const blob = await response.blob();
      const safeRef = effectiveMeta.protocolNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `Laudo_Analise_Investigativa_${safeRef}.docx`;

      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);

      setRecords((prev) =>
        prev.map((r) =>
          r.id === recordToExport.id
            ? { ...r, docxGenerated: true, docxFileName: fileName, laudoMeta: effectiveMeta }
            : r
        )
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao exportar DOCX.');
    } finally {
      setIsExportingDocx(false);
    }
  };

  // Copy active markdown from footer button
  const handleQuickCopyFooter = async () => {
    if (!activeRecord) return;
    const textToCopy = activeRecord.markdownBlock || activeRecord.operationalIntro;
    if (!textToCopy) return;
    typewriterAudio.playKeyClack();
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedFooter(true);
      setTimeout(() => setCopiedFooter(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  // Clear all transcriptions, attached media, URLs, and inputs
  const handleClearAll = () => {
    if (isRecording) {
      stopLiveRecording();
    }
    typewriterAudio.playCarriageReturnBell();
    setRecords([]);
    setActiveRecordId('');
    setUserMessage('');
    setTargetUrl('');
    setMediaAttachment(null);
    setErrorMessage(null);
    setCopiedFooter(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Execute diligence via Gemini API
  const handleExecuteDiligence = async (overrideMessage?: string) => {
    const effectiveMsg = overrideMessage !== undefined ? overrideMessage : userMessage;

    if (selectedOption === 8 && !effectiveMsg.trim() && !mediaAttachment && !targetUrl.trim()) {
      await handleExportDocx(activeRecord);
      return;
    }

    const trimmedLower = effectiveMsg.trim().toLowerCase();
    const isMenuKeyword =
      !mediaAttachment &&
      !targetUrl.trim() &&
      ['transcritor', 'menu', 'gregório', 'gregorio', 'digitador gregório', 'digitador gregorio'].includes(
        trimmedLower
      );

    if (quota?.blocked && !quota?.isAdmin && !quota?.isVip && !isMenuKeyword) {
      setErrorMessage(quota.message);
      return;
    }

    if (!effectiveMsg.trim() && !mediaAttachment && !targetUrl.trim() && !selectedOption) {
      setErrorMessage('Selecione uma opção (1 a 8), anexe mídia ou informe link/instrução.');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    typewriterAudio.playKeyClack();

    const nowFormatted = new Date().toLocaleString('pt-BR');
    const newProtocol = `LP-2026/${Math.floor(100000 + Math.random() * 900000)}`;

    try {
      const identity = await getDeviceIdentity();
      const conversationHistory = records
        .slice(0, 2)
        .reverse()
        .map((r) => ({
          role: 'model' as const,
          text: `${r.operationalIntro}\n\n${r.markdownBlock}`,
        }));

      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Device-Signature': identity.deviceSignature,
        'X-Device-Token': identity.deviceToken,
      };
      const bearerToken = await getActiveBearerToken();
      if (bearerToken) {
        reqHeaders.Authorization = `Bearer ${bearerToken}`;
      }

      const response = await fetch('/api/gregorio/analyze', {
        method: 'POST',
        credentials: 'include',
        headers: reqHeaders,
        body: JSON.stringify({
          optionNumber: selectedOption,
          userMessage: effectiveMsg,
          targetUrl: targetUrl.trim() || undefined,
          mediaFile: mediaAttachment
            ? {
                name: mediaAttachment.name,
                mimeType: mediaAttachment.mimeType,
                base64Data: mediaAttachment.base64Data,
                duration: mediaAttachment.duration,
              }
            : null,
          conversationHistory,
          currentTimestamp: nowFormatted,
        }),
      });

      const data = await response.json();
      if (data?.quota) {
        setQuota(data.quota as QuotaStatus);
      }
      if (!response.ok) {
        throw new Error(data.error || 'Falha na comunicação com o Digitador Gregório.');
      }

      const currentLaudoSnapshot: LaudoOfficialMetadata = {
        ...laudoMeta,
        protocolNumber: laudoMeta.protocolNumber || newProtocol,
        issueDate: nowFormatted,
      };

      const newRecord: DiligenceRecord = {
        id: `dil-${Date.now()}`,
        caseRef: currentLaudoSnapshot.protocolNumber,
        timestamp: nowFormatted,
        optionNumber: selectedOption,
        userPrompt: effectiveMsg || (selectedOption ? `Opção ${selectedOption}` : 'Diligência'),
        targetUrl: targetUrl.trim() || undefined,
        mediaName: mediaAttachment ? mediaAttachment.name : undefined,
        operationalIntro: data.operationalIntro || 'Diligência concluída.',
        markdownBlock: data.markdownBlock || '',
        closingQuestion: data.closingQuestion || '',
        groundingUrls: data.groundingUrls || [],
        laudoMeta: currentLaudoSnapshot,
      };

      typewriterAudio.playCarriageReturnBell();
      setRecords((prev) => [newRecord, ...prev]);
      setActiveRecordId(newRecord.id);

      setTimeout(() => {
        paperViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);

      if ((combineWithOption8 || selectedOption === 8) && newRecord.markdownBlock) {
        await handleExportDocx(newRecord);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao processar diligência.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Trigger "transcritor" keyword greeting immediately
  const handleTriggerTranscritorGreeting = () => {
    typewriterAudio.playCarriageReturnBell();
    const greetingRec: DiligenceRecord = {
      ...INITIAL_GREETING_RECORD,
      id: `greeting-${Date.now()}`,
      timestamp: new Date().toLocaleString('pt-BR'),
      laudoMeta: { ...laudoMeta },
    };
    setRecords((prev) => [greetingRec, ...prev]);
    setActiveRecordId(greetingRec.id);
    setTimeout(() => {
      paperViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4EFE6] dark:bg-[#141210] text-stone-800 dark:text-amber-100 font-typewriter text-xs">
        Verificando credenciais...
      </div>
    );
  }

  if (!currentUser && !adminSession) {
    return (
      <LoginGate
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        onAuthenticated={(user) => {
          setAdminSession(null);
          setCurrentUser(user);
          void fetchQuotaStatus(user, null);
        }}
        onAdminAuthenticated={(session) => {
          setAdminSession(session);
          void fetchQuotaStatus(null, session);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4EFE6] dark:bg-[#141210] text-stone-900 dark:text-stone-100 pb-20 transition-colors">
      {/* FIXED TOP BAR WITH MAIN FUNCTIONS (Strict 3-Zone Contract, Compact 52px height) */}
      <header className="sticky top-0 z-30 h-13 pt-safe flex items-center justify-between gap-4 sm:gap-8 px-3 sm:px-6 border-b border-stone-300 dark:border-stone-800 bg-[#EBE4D6]/95 dark:bg-[#1A1714]/95 backdrop-blur-md">
        {/* Zone 1: Brand Title */}
        <a
          href="#topo"
          className="font-display text-lg sm:text-xl font-bold tracking-tight text-stone-950 dark:text-amber-50 whitespace-nowrap shrink-0"
        >
          Gregório · Forense
        </a>

        {/* Zone 2: 4 Concise Single-Line Top Functions */}
        <nav className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm font-medium text-stone-700 dark:text-stone-300 overflow-x-auto">
          <a
            href="#entrada-multimodal"
            onClick={() => setMobileSection('all')}
            className="hover:text-stone-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-1"
          >
            Diligência
          </a>
          <a
            href="#folha-datilografada"
            onClick={() => setMobileSection('all')}
            className="hover:text-stone-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-1"
          >
            Laudo
          </a>
          <a
            href="#protocolo-perito"
            onClick={() => setShowProtocolDrawer((prev) => !prev)}
            className="hover:text-stone-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-1"
          >
            Perito
          </a>
          <a
            href="#menu-transcritor"
            onClick={(e) => {
              e.preventDefault();
              handleTriggerTranscritorGreeting();
            }}
            className="hover:text-stone-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-1"
          >
            Menu
          </a>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => handleExportDocx(activeRecord)}
            disabled={isExportingDocx || !activeRecord?.markdownBlock}
            className="min-h-[36px] px-3 sm:px-4 py-1.5 text-xs font-typewriter font-bold text-amber-50 bg-amber-900 hover:bg-amber-800 disabled:opacity-40 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isExportingDocx ? 'Gerando...' : 'Baixar DOCX'}
          </button>
        </div>
      </header>

      {/* MAIN FLUID WORKSPACE (iOS, Android, Tablet, Mac & Windows) */}
      <main id="topo" className="flex-1 max-w-[1360px] w-full mx-auto px-3 sm:px-6 py-4 space-y-4">
        {/* COMPACT UTILITY STRIP (Low-Text Status + Quick Toggles) */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#EBE4D6] dark:bg-[#1C1916] border border-stone-300 dark:border-stone-800 rounded-lg px-3.5 py-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-typewriter">
            <span className="font-bold text-stone-950 dark:text-amber-100">
              SOU O SEU DIGITADOR GREGÓRIO
            </span>
            <span aria-hidden="true" className="text-stone-400">·</span>
            <span className="tabular-nums text-stone-600 dark:text-stone-400">
              {laudoMeta.protocolNumber}
            </span>
            {quota && (
              <>
                <span aria-hidden="true" className="text-stone-400">·</span>
                {quota.isAdmin ? (
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-800 dark:text-emerald-300">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>ADM · Acesso Livre</span>
                  </span>
                ) : quota.isVip ? (
                  <span className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300">
                    <Crown className="w-3.5 h-3.5 shrink-0" />
                    <span>VIP · Acesso Livre</span>
                  </span>
                ) : (
                  <>
                    <span
                      className={`tabular-nums font-bold ${
                        quota.blocked
                          ? 'text-rose-800 dark:text-rose-300'
                          : 'text-amber-900 dark:text-amber-300'
                      }`}
                    >
                      Degustação: {quota.used}/{quota.limit} usos hoje
                    </span>
                    {quota.sameNetworkOtherDevice && (
                      <>
                        <span aria-hidden="true" className="text-stone-400">·</span>
                        <span className="tabular-nums text-stone-600 dark:text-stone-400">
                          {quota.devicesOnNetwork} disp. na rede
                        </span>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {/* Mobile View Filter (Todos | Entrada | Folha) */}
            <div className="flex lg:hidden items-center bg-stone-300/60 dark:bg-stone-800 p-0.5 rounded">
              <button
                type="button"
                onClick={() => setMobileSection('all')}
                className={`px-2 py-1 text-[11px] font-typewriter rounded transition-colors whitespace-nowrap shrink-0 ${
                  mobileSection === 'all' ? 'bg-stone-900 text-white font-bold' : 'text-stone-700 dark:text-stone-300'
                }`}
              >
                Tudo
              </button>
              <button
                type="button"
                onClick={() => setMobileSection('entrada')}
                className={`px-2 py-1 text-[11px] font-typewriter rounded transition-colors whitespace-nowrap shrink-0 ${
                  mobileSection === 'entrada' ? 'bg-stone-900 text-white font-bold' : 'text-stone-700 dark:text-stone-300'
                }`}
              >
                Entrada
              </button>
              <button
                type="button"
                onClick={() => setMobileSection('folha')}
                className={`px-2 py-1 text-[11px] font-typewriter rounded transition-colors whitespace-nowrap shrink-0 ${
                  mobileSection === 'folha' ? 'bg-stone-900 text-white font-bold' : 'text-stone-700 dark:text-stone-300'
                }`}
              >
                Folha
              </button>
            </div>

            {quota?.isAdmin && (
              <button
                type="button"
                onClick={() => setShowAdminPanel((prev) => !prev)}
                className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-typewriter font-bold border rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showAdminPanel
                    ? 'bg-stone-900 text-amber-100 border-stone-900 dark:bg-amber-800 dark:text-white'
                    : 'bg-[#FBF8F1] dark:bg-stone-800 text-amber-900 dark:text-amber-300 border-amber-700/60 hover:bg-amber-100'
                }`}
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span>VIP / Cotas</span>
                {showAdminPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowProtocolDrawer((prev) => !prev)}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-typewriter font-semibold bg-[#FBF8F1] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Stamp className="w-3.5 h-3.5 text-amber-900 dark:text-amber-400" />
              <span>Protocolo / Perito</span>
              {showProtocolDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {currentUser || adminSession ? (
              <button
                type="button"
                onClick={handleAdminSignOut}
                disabled={authLoading}
                title={adminSession?.email || currentUser?.email || 'Conta conectada'}
                className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-typewriter font-semibold border rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  quota?.isAdmin
                    ? 'bg-emerald-900/10 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-emerald-700/50 hover:bg-emerald-900/20'
                    : 'bg-[#FBF8F1] dark:bg-stone-800 text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700 hover:bg-stone-200'
                }`}
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>{quota?.isAdmin ? 'ADM · Sair' : 'Sair'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAdminSignIn}
                disabled={authLoading}
                title="Entrar com conta Google de Administrador"
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-typewriter font-semibold bg-[#FBF8F1] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-amber-900 dark:text-amber-400 shrink-0" />
                <span>{authLoading ? '...' : 'Entrar ADM'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center px-2 py-1 text-xs font-typewriter bg-[#FBF8F1] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded hover:bg-stone-200 transition-colors cursor-pointer shrink-0"
              title="Som da máquina de escrever"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center px-2 py-1 text-xs font-typewriter bg-[#FBF8F1] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded hover:bg-stone-200 transition-colors cursor-pointer shrink-0"
              title="Alternar tema Claro/Escuro"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* COLLAPSIBLE ADMIN PANEL: VIP USERS & EXTRA DAILY USES (Admin-only) */}
        {quota?.isAdmin && showAdminPanel && (
          <AdminVipPanel getBearerToken={() => getActiveBearerToken()} />
        )}

        {/* COLLAPSIBLE DRAWER: LAUDO DE ANÁLISE INVESTIGATIVA METADATA */}
        {showProtocolDrawer && (
          <section
            id="protocolo-perito"
            className="bg-[#EBE4D6] dark:bg-[#1C1916] border border-stone-300 dark:border-stone-800 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-typewriter"
          >
            <div>
              <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                PROTOCOLO DO LAUDO
              </label>
              <input
                type="text"
                value={laudoMeta.protocolNumber}
                onChange={(e) => setLaudoMeta((prev) => ({ ...prev, protocolNumber: e.target.value }))}
                className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                NOME DO PERITO
              </label>
              <input
                type="text"
                value={laudoMeta.expertName}
                onChange={(e) => setLaudoMeta((prev) => ({ ...prev, expertName: e.target.value }))}
                className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                DATA E HORA
              </label>
              <input
                type="text"
                value={laudoMeta.issueDate}
                onChange={(e) => setLaudoMeta((prev) => ({ ...prev, issueDate: e.target.value }))}
                className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                ASSINATURA NO RODAPÉ
              </label>
              <input
                type="text"
                value={laudoMeta.signatureLine}
                onChange={(e) => setLaudoMeta((prev) => ({ ...prev, signatureLine: e.target.value }))}
                className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded"
              />
            </div>
          </section>
        )}

        {/* RESPONSIVE WORKSPACE GRID (Clean 2-Column on Tablet/Desktop, Fluid Single/Tabbed on Phone) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT / TOP PANEL: COMPACT INPUT & 8 OPTIONS (5 Cols on Desktop) */}
          <section
            id="entrada-multimodal"
            className={`lg:col-span-5 bg-[#EBE4D6] dark:bg-[#1C1916] border border-stone-300 dark:border-stone-800 rounded-lg p-4 space-y-4 ${
              mobileSection === 'folha' ? 'hidden lg:block' : 'block'
            }`}
          >
            {/* Modalidade Header + Primary Media/Voice Capture Buttons + Menu "transcritor" */}
            <div className="space-y-3">
              <div className="font-typewriter text-xs font-bold uppercase text-stone-800 dark:text-stone-200">
                Modalidade (1 a 8)
              </div>

              {/* Hidden File Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,video/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {/* Quick Media Attachment & Microphone Bar (First buttons after Modalidade (1 a 8), ABOVE Menu "transcritor") */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-typewriter font-bold text-stone-900 dark:text-stone-100 bg-[#FBF8F1] dark:bg-stone-800 hover:bg-amber-100 border border-stone-400 dark:border-stone-700 rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-4 h-4 text-amber-900 dark:text-amber-400 shrink-0" />
                  <span className="truncate">Áudio / Vídeo</span>
                </button>

                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startLiveRecording}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-typewriter font-bold text-stone-900 dark:text-stone-100 bg-[#FBF8F1] dark:bg-stone-800 hover:bg-rose-100 border border-stone-400 dark:border-stone-700 rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Mic className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
                    <span className="truncate">Gravar Voz</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopLiveRecording}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-typewriter font-bold text-white bg-rose-700 hover:bg-rose-800 rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5 shrink-0" />
                    <span className="tabular-nums">Parar ({formatDuration(recordingSeconds)})</span>
                  </button>
                )}
              </div>

              {/* Active Media Preview Chip */}
              {mediaAttachment && (
                <div className="p-2.5 bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded space-y-2">
                  <div className="flex items-center justify-between gap-2 font-typewriter text-xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <FileAudio className="w-3.5 h-3.5 text-amber-900 dark:text-amber-400 shrink-0" />
                      <span className="font-bold truncate">{mediaAttachment.name}</span>
                      {mediaAttachment.duration && (
                        <span className="text-amber-900 dark:text-amber-300 tabular-nums shrink-0">
                          ({mediaAttachment.duration})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setMediaAttachment(null)}
                      className="p-1 text-rose-700 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {mediaAttachment.previewUrl &&
                    (mediaAttachment.mimeType.startsWith('video/') ? (
                      <video src={mediaAttachment.previewUrl} controls className="w-full max-h-36 rounded bg-black" />
                    ) : (
                      <audio src={mediaAttachment.previewUrl} controls className="w-full h-8" />
                    ))}
                </div>
              )}

              {/* URL Field (YouTube, Web Page, Public Profile) — Above Menu "transcritor" */}
              <div className="relative flex items-center">
                <Globe className="w-4 h-4 text-stone-500 absolute left-3 pointer-events-none" />
                <input
                  type="url"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="Link do YouTube, Notícia ou Perfil Público..."
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs font-typewriter bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-800"
                />
              </div>

              {/* Daily Quota Exhausted Banner ("Volte amanhã") */}
              {quota?.blocked && !quota?.isAdmin && (
                <div className="p-3 rounded bg-amber-950/10 dark:bg-amber-950/35 border border-amber-800/50 text-stone-900 dark:text-amber-100 text-xs font-typewriter space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-rose-800 dark:text-rose-300">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>LIMITE DIÁRIO ATINGIDO (05/05) · VOLTE AMANHÃ</span>
                  </div>
                  <p className="leading-relaxed break-words text-stone-800 dark:text-stone-200">
                    {quota.message}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] tabular-nums text-stone-600 dark:text-stone-400">
                      Reinício: {quota.resetsAt} · ID: {quota.deviceIdShort}
                    </span>
                    <button
                      type="button"
                      onClick={handleAdminSignIn}
                      disabled={authLoading}
                      className="text-[11px] font-bold text-amber-900 dark:text-amber-300 underline underline-offset-2 cursor-pointer"
                    >
                      Entrar como ADM
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Transcribe Command Button — Directly below the link input, above Menu "transcritor" */}
              <button
                type="button"
                onClick={() => handleExecuteDiligence()}
                disabled={isProcessing || Boolean(quota?.blocked && selectedOption !== 8)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-typewriter font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-amber-800 dark:hover:bg-amber-700 disabled:opacity-50 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>
                  {quota?.blocked && selectedOption !== 8
                    ? 'Limite diário atingido — Volte amanhã'
                    : isProcessing
                      ? 'Processando transcrição...'
                      : 'Transcrever'}
                </span>
              </button>

              {/* Menu "transcritor" Trigger Button — Directly below Transcrever button */}
              <div className="flex items-center justify-end pt-0.5">
                <button
                  type="button"
                  onClick={handleTriggerTranscritorGreeting}
                  className="inline-flex items-center gap-1 text-xs font-typewriter text-amber-900 dark:text-amber-300 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Menu &quot;transcritor&quot;</span>
                </button>
              </div>

              {/* Compact 2x4 Grid of the 8 Official Menu Options */}
              <div className="grid grid-cols-2 gap-1.5">
                {COMPACT_OPTIONS.map((opt) => {
                  const active = selectedOption === opt.number;
                  return (
                    <button
                      key={opt.number}
                      type="button"
                      onClick={() => {
                        typewriterAudio.playKeyClack();
                        setSelectedOption(opt.number);
                      }}
                      className={`min-h-[44px] px-2.5 py-1.5 rounded border text-left font-typewriter transition-colors cursor-pointer flex flex-col justify-center ${
                        active
                          ? 'bg-stone-900 text-amber-100 border-stone-900 dark:bg-amber-900 dark:text-white dark:border-amber-700 font-bold'
                          : 'bg-[#FBF8F1] dark:bg-stone-900 text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-800 hover:bg-amber-50 dark:hover:bg-stone-800'
                      }`}
                    >
                      <span className="text-xs truncate">{opt.shortLabel}</span>
                      <span
                        className={`text-[10px] truncate ${
                          active ? 'text-amber-300 dark:text-amber-200' : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        {opt.modelCode}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Concise Instruction Input */}
            <textarea
              rows={3}
              value={userMessage}
              onChange={(e) => setUserMessage(e.target.value)}
              placeholder="Instrução ou trecho específico (ou digite 'transcritor')..."
              className="w-full p-3 text-xs sm:text-sm font-typewriter bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-800"
            />

            {/* Auto-DOCX Checkbox + Clear Button */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-typewriter text-stone-800 dark:text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={combineWithOption8}
                  onChange={(e) => setCombineWithOption8(e.target.checked)}
                  className="w-4 h-4 accent-amber-900 rounded cursor-pointer"
                />
                <span>Gerar DOCX automático (Opção 8)</span>
              </label>

              <button
                type="button"
                onClick={handleClearAll}
                disabled={!hasAnyContent}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-typewriter font-semibold text-rose-800 dark:text-rose-300 bg-[#FBF8F1] dark:bg-stone-800 hover:bg-rose-50 dark:hover:bg-stone-700 border border-stone-300 dark:border-stone-700 rounded disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar</span>
              </button>
            </div>

            {errorMessage && !quota?.blocked && (
              <div className="p-3 rounded bg-rose-950/10 dark:bg-rose-950/40 border border-rose-700/50 text-rose-900 dark:text-rose-200 text-xs font-typewriter flex flex-col gap-2.5 overflow-hidden">
                <span className="leading-relaxed break-words">{errorMessage}</span>
                <button
                  type="button"
                  onClick={() => handleExecuteDiligence()}
                  disabled={isProcessing}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-typewriter font-bold text-white bg-rose-800 hover:bg-rose-700 disabled:opacity-50 rounded transition-colors cursor-pointer whitespace-nowrap self-start"
                >
                  Tentar novamente
                </button>
              </div>
            )}
          </section>

          {/* RIGHT / BOTTOM PANEL: VINTAGE TYPEWRITER PAPER OUTPUT (7 Cols on Desktop) */}
          <section
            id="folha-datilografada"
            ref={paperViewportRef}
            className={`lg:col-span-7 space-y-3 ${
              mobileSection === 'entrada' ? 'hidden lg:block' : 'block'
            }`}
          >
            {/* Dossiê Tabs Bar + Quick Clear */}
            {records.length > 0 && (
              <div className="flex items-center justify-between gap-2 pb-1">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {records.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => {
                        typewriterAudio.playKeyClack();
                        setActiveRecordId(rec.id);
                      }}
                      className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-typewriter rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        activeRecord && rec.id === activeRecord.id
                          ? 'bg-stone-900 text-amber-100 border-stone-900 dark:bg-amber-900 dark:text-white font-bold'
                          : 'bg-[#EBE4D6] dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700'
                      }`}
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>{rec.caseRef}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleClearAll}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-typewriter font-semibold text-rose-800 dark:text-rose-300 bg-[#EBE4D6] dark:bg-stone-800 hover:bg-rose-50 dark:hover:bg-stone-700 border border-stone-300 dark:border-stone-700 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar</span>
                </button>
              </div>
            )}

            {isProcessing ? (
              <div className="typewriter-paper border border-stone-400 dark:border-stone-700 rounded-lg p-8 text-center space-y-2 font-typewriter">
                <p className="text-sm font-bold text-stone-900 dark:text-amber-100">
                  DATILOGRAFANDO DILIGÊNCIA...
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Estruturando marcas temporais em Courier New e Laudo Oficial.
                </p>
              </div>
            ) : activeRecord ? (
              <TypewriterPaper
                record={activeRecord}
                laudoMeta={laudoMeta}
                onExportDocx={handleExportDocx}
                isExportingDocx={isExportingDocx}
                onQuickFollowUp={(followUpPrompt) => {
                  setSelectedOption(5);
                  setUserMessage(followUpPrompt);
                  handleExecuteDiligence(followUpPrompt);
                }}
              />
            ) : (
              /* Clean Blank Vintage Typewriter Sheet (Empty Initial State) */
              <div className="relative">
                <div className="bg-stone-900 dark:bg-stone-950 text-stone-200 px-3 sm:px-4 py-2 rounded-t-lg border-b-2 border-amber-800/70 flex items-center justify-between gap-2">
                  <span className="font-typewriter text-xs font-bold tracking-wider text-amber-200 truncate">
                    FOLHA EM BRANCO · {laudoMeta.protocolNumber}
                  </span>
                  <span className="font-typewriter text-[11px] text-stone-400 whitespace-nowrap">
                    Aguardando material
                  </span>
                </div>
                <div className="bg-stone-800 text-stone-400 px-4 py-0.5 font-typewriter text-[10px] tracking-[0.22em] overflow-hidden whitespace-nowrap select-none border-b border-stone-700">
                  10····|····20····|····30····|····40····|····50····|····60····|····70
                </div>
                <div className="typewriter-paper relative border-x border-b border-stone-300 dark:border-stone-700 rounded-b-lg overflow-hidden">
                  <div className="paper-perforation-top h-2 w-full" />
                  <div className="flex min-h-[300px]">
                    <div className="w-8 sm:w-12 shrink-0 select-none flex flex-col items-center justify-around py-4 border-r-[3px] border-double border-rose-800/35 dark:border-rose-500/30 bg-stone-200/25 dark:bg-stone-900/30">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <span
                          key={idx}
                          className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-[#EAE3D5] dark:bg-[#141210] border border-stone-400/70 dark:border-stone-700 my-3 shadow-inner"
                        />
                      ))}
                    </div>
                    <div className="flex-1 p-6 sm:p-10 flex flex-col items-center justify-center text-center font-typewriter space-y-2.5">
                      <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-amber-100 uppercase tracking-wider">
                        Nenhuma transcrição ativa
                      </p>
                      <p className="text-xs text-stone-600 dark:text-stone-400 max-w-sm leading-relaxed">
                        Envie um áudio ou vídeo, grave voz ou informe um link público e toque em <strong>Transcrever</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* FIXED BOTTOM ACTION BAR (Ergonomic Thumb Zone for iOS, Android, Tablet, Mac & Windows) */}
      <footer className="fixed bottom-0 left-0 right-0 z-40 pb-safe bg-[#EBE4D6]/95 dark:bg-[#1A1714]/95 backdrop-blur-md border-t border-stone-300 dark:border-stone-800">
        <div className="max-w-[1360px] mx-auto px-2 sm:px-6 h-14 flex items-center justify-between gap-1.5 sm:gap-2.5">
          {/* 1. Attach Audio/Video */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-2 text-xs font-typewriter font-bold text-stone-900 dark:text-stone-100 bg-[#FBF8F1] dark:bg-stone-800 hover:bg-amber-100 border border-stone-400 dark:border-stone-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-amber-900 dark:text-amber-400 shrink-0" />
            <span className="hidden sm:inline">Mídia</span>
          </button>

          {/* 2. Live Mic Recording */}
          <button
            type="button"
            onClick={isRecording ? stopLiveRecording : startLiveRecording}
            className={`min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-2 text-xs font-typewriter font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
              isRecording
                ? 'bg-rose-700 text-white border-rose-800'
                : 'bg-[#FBF8F1] dark:bg-stone-800 text-stone-900 dark:text-stone-100 border-stone-400 dark:border-stone-700 hover:bg-rose-50'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">{formatDuration(recordingSeconds)}</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
                <span className="hidden sm:inline">Gravar</span>
              </>
            )}
          </button>

          {/* 3. Primary Execute Diligence Button */}
          <button
            type="button"
            onClick={() => handleExecuteDiligence()}
            disabled={isProcessing || Boolean(quota?.blocked && selectedOption !== 8)}
            className="min-h-[44px] flex-[2] sm:flex-1 max-w-xs inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-typewriter font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-amber-800 dark:hover:bg-amber-700 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>
              {quota?.blocked && selectedOption !== 8
                ? 'Volte amanhã'
                : isProcessing
                  ? 'Processando...'
                  : 'Transcrever'}
            </span>
          </button>

          {/* 4. Copy Active Markdown */}
          <button
            type="button"
            onClick={handleQuickCopyFooter}
            disabled={!activeRecord}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-2 text-xs font-typewriter font-bold text-stone-900 dark:text-stone-100 bg-[#FBF8F1] dark:bg-stone-800 hover:bg-amber-100 disabled:opacity-40 border border-stone-400 dark:border-stone-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedFooter ? (
              <>
                <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="hidden sm:inline text-emerald-800">Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Copiar</span>
              </>
            )}
          </button>

          {/* 5. Clear All Content */}
          <button
            type="button"
            onClick={handleClearAll}
            disabled={!hasAnyContent}
            aria-label="Limpar conteúdo"
            title="Limpar transcrição e campos"
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-2 text-xs font-typewriter font-bold text-rose-800 dark:text-rose-300 bg-[#FBF8F1] dark:bg-stone-800 hover:bg-rose-50 dark:hover:bg-stone-700 disabled:opacity-40 border border-stone-400 dark:border-stone-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Limpar</span>
          </button>

          {/* 6. Export Official DOCX */}
          <button
            type="button"
            onClick={() => handleExportDocx(activeRecord)}
            disabled={isExportingDocx || !activeRecord?.markdownBlock}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 text-xs font-typewriter font-bold text-amber-50 bg-amber-900 hover:bg-amber-800 disabled:opacity-40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span>DOCX</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
