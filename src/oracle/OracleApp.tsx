import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { logout } from '../store/profile';
import { normalizeOracleCode, oracleService } from '../services/OracleService';
import { isNetworkError } from '../lib/connectivity';
import { isNative } from '../lib/native/platform';
import { pushService } from '../services/PushService';
import type { PublicOracleSlotResponse } from '../types/oracle';
import LoginScreen from '../components/LoginScreen';
import RetroLoading from '../components/player/RetroLoading';
import SlotAccessStep from './components/SlotAccessStep';
import OracleQuestionnaireFlow from './components/OracleQuestionnaireFlow';
import OracleWaitStep from './components/OracleWaitStep';
import OracleDossierStep from './components/OracleDossierStep';

const DRAFT_KEY_PREFIX = 'limboos.oracle.draft.';

interface LocalDraft {
  intakeData: Record<string, string>;
  answers: Record<string, string>;
  selectedWordIds: string[];
}

function readDraft(code: string): LocalDraft {
  try {
    const raw = window.localStorage.getItem(`${DRAFT_KEY_PREFIX}${code}`);
    if (!raw) return { intakeData: {}, answers: {}, selectedWordIds: [] };
    const parsed = JSON.parse(raw) as Partial<LocalDraft>;
    return {
      intakeData:
        parsed.intakeData && typeof parsed.intakeData === 'object' ? parsed.intakeData : {},
      answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
      selectedWordIds: Array.isArray(parsed.selectedWordIds) ? parsed.selectedWordIds : [],
    };
  } catch {
    return { intakeData: {}, answers: {}, selectedWordIds: [] };
  }
}

function sanitizeDraftForSlot(draft: LocalDraft, res: PublicOracleSlotResponse): LocalDraft {
  const validFieldIds = new Set((res.intakeFields || []).map((f) => f.id));
  const cleanIntake: Record<string, string> = {};
  for (const [k, v] of Object.entries(draft.intakeData || {})) {
    if (validFieldIds.has(k) && typeof v === 'string') {
      cleanIntake[k] = v;
    }
  }

  const cleanAnswers: Record<string, string> = {};
  for (const q of res.questions || []) {
    const chosenId = draft.answers?.[q.id];
    if (typeof chosenId === 'string' && q.options.some((opt) => opt.id === chosenId)) {
      cleanAnswers[q.id] = chosenId;
    }
  }

  const validWordIds = new Set((res.syncWords || []).map((w) => w.id));
  const reqWords = Math.max(0, Number(res.requiredWordCount ?? 0));
  const seenWords = new Set<string>();
  const cleanWords: string[] = [];
  for (const wid of draft.selectedWordIds || []) {
    if (
      typeof wid === 'string' &&
      validWordIds.has(wid) &&
      !seenWords.has(wid) &&
      cleanWords.length < reqWords
    ) {
      seenWords.add(wid);
      cleanWords.push(wid);
    }
  }

  return {
    intakeData: cleanIntake,
    answers: cleanAnswers,
    selectedWordIds: cleanWords,
  };
}

function writeDraft(code: string, draft: LocalDraft): void {
  try {
    window.localStorage.setItem(`${DRAFT_KEY_PREFIX}${code}`, JSON.stringify(draft));
  } catch {
    /* storage indisponível */
  }
}

function clearDraft(code: string): void {
  try {
    window.localStorage.removeItem(`${DRAFT_KEY_PREFIX}${code}`);
  } catch {
    /* noop */
  }
}

export default function OracleApp() {
  const { slotCode: rawParam } = useParams<{ slotCode?: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation('common');

  const paramCode = rawParam ? normalizeOracleCode(rawParam) : '';
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [slot, setSlot] = useState<PublicOracleSlotResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(paramCode));
  const [refreshing, setRefreshing] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [intakeData, setIntakeData] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [selectedWordIds, setSelectedWordIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  const loadSlot = useCallback(
    async (code: string, background = false) => {
      const seq = ++requestSeqRef.current;
      setSubmitError(null);

      if (!code) {
        setSlot(null);
        setAccessError(null);
        setIntakeData({});
        setAnswers({});
        setSelectedWordIds([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (!background) setLoading(true);
      else setRefreshing(true);
      setAccessError(null);

      try {
        const res = await oracleService.getSlot(code);
        if (seq !== requestSeqRef.current) return;

        if (!res.found) {
          setSlot(null);
          setAccessError(
            t(
              res.reason === 'expired'
                ? 'oracle.access.expired'
                : res.reason === 'disqualified'
                  ? 'oracle.access.disqualified'
                  : 'oracle.access.notFound',
            ),
          );
        } else {
          setSlot(res);
          if (res.status === 'pending') {
            const sanitized = sanitizeDraftForSlot(readDraft(code), res);
            setIntakeData(sanitized.intakeData);
            setAnswers(sanitized.answers);
            setSelectedWordIds(sanitized.selectedWordIds);
          } else {
            clearDraft(code);
          }
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        console.error('[OracleApp] getSlot failed:', err);
        const errCode = (err as { code?: string })?.code || '';
        setAccessError(
          errCode.includes('resource-exhausted')
            ? t('oracle.access.tooManyAttempts')
            : isNetworkError(err) ? t('oracle.error.network') : t('oracle.error.unexpected'),
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [t],
  );

  useEffect(() => {
    if (!user) return;
    void loadSlot(paramCode);
  }, [user, paramCode, loadSlot]);

  // App nativo: registra o aparelho da conta para o aviso do resultado.
  useEffect(() => {
    if (!isNative() || !user) return;
    void pushService.attach(user.uid).catch((err) => console.warn('[Oracle] push:', err));
  }, [user]);

  // Aviso desta vaga com o app aberto aqui: a própria tela atualiza e mostra a ficha.
  // Qualquer outro aviso não tem onde aparecer nesta tela e vira notificação do sistema.
  const currentCode = slot?.slotCode || '';
  useEffect(() => {
    if (!isNative() || !currentCode) return;
    return pushService.onForeground(({ data }) => {
      if (data.category !== 'oracle' || data.slotCode !== currentCode) return false;
      void loadSlot(currentCode, true);
      return true;
    });
  }, [currentCode, loadSlot]);

  useEffect(() => {
    if (slot?.status !== 'pending' || !slot.slotCode) return;
    writeDraft(slot.slotCode, { intakeData, answers, selectedWordIds });
  }, [slot?.status, slot?.slotCode, intakeData, answers, selectedWordIds]);

  const handleOpenCode = (code: string) => {
    const normalized = normalizeOracleCode(code);
    if (normalized === paramCode) {
      void loadSlot(paramCode);
    } else {
      navigate(`/oraculo/${encodeURIComponent(normalized)}`);
    }
  };

  const handleSwitchCode = () => {
    requestSeqRef.current += 1;
    setSlot(null);
    setAccessError(null);
    setSubmitError(null);
    setIntakeData({});
    setAnswers({});
    setSelectedWordIds([]);
    navigate('/oraculo');
  };

  const handleIntakeChange = (next: Record<string, string>) => {
    if (submitError) setSubmitError(null);
    setIntakeData(next);
  };

  const handleAnswersChange = (next: Record<string, string>) => {
    if (submitError) setSubmitError(null);
    setAnswers(next);
  };

  const handleWordsChange = (next: string[]) => {
    if (submitError) setSubmitError(null);
    setSelectedWordIds(next);
  };

  const handleSubmit = async () => {
    if (!slot?.slotCode || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const updated = await oracleService.submitSlot({
        slotCode: slot.slotCode,
        intakeData,
        answers,
        selectedWordIds,
      });
      clearDraft(slot.slotCode);
      setSlot(updated);
    } catch (err: unknown) {
      console.error('[OracleApp] submitSlot failed:', err);
      const code = (err as { code?: string })?.code || '';
      if (code.includes('already-exists')) {
        clearDraft(slot.slotCode);
        await loadSlot(slot.slotCode);
      } else {
        setSubmitError(
          (err as { message?: string })?.message || t('oracle.error.submitFail'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (user === undefined) {
    return <RetroLoading fullScreen message={t('oracle.loading')} />;
  }

  if (!user) {
    return (
      <div className="min-h-dvh bg-surface flex flex-col">
        <div className="relative z-10 text-center pt-[max(1.5rem,env(safe-area-inset-top))] px-4 space-y-1">
          <p className="text-protocol text-accent">
            {paramCode
              ? `Vaga ${paramCode} · Faça login no LimboOS para acessar o formulário e vincular seu personagem`
              : 'Faça login no LimboOS para acessar o Oráculo e vincular seu personagem'}
          </p>
        </div>
        <div className="flex-1">
          <LoginScreen onLogin={() => { /* onAuthStateChanged atualiza a tela e abre o link */ }} />
        </div>
      </div>
    );
  }

  if (loading && !slot) {
    return <RetroLoading fullScreen message={t('oracle.loading')} />;
  }

  const accountLabel =
    user.displayName ||
    (user.email?.endsWith('@limboos.local')
      ? user.email.replace('@limboos.local', '')
      : user.email) ||
    'Agente';

  return (
    <div className="min-h-dvh w-full bg-surface relative overflow-y-auto flex flex-col items-center justify-start sm:justify-center p-4 sm:p-6 safe-area-pad [--safe-pad:1rem]">
      <div className="noise-overlay" />
      <div className="scanlines" />
      <div className="vignette" />

      <div className="relative z-10 w-full max-w-4xl flex flex-wrap items-center justify-between gap-2 mb-3 px-1 text-[11px] font-mono text-ash-400">
        <span>
          Conta: <strong className="text-bone">{accountLabel}</strong>
        </span>
        <div className="flex items-center gap-3">
          <Link to="/" className="hover:text-bone underline">
            Meus agentes
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            className="hover:text-bone underline cursor-pointer"
          >
            Trocar conta
          </button>
        </div>
      </div>

      <main className="relative z-10 w-full flex flex-col items-center">
        {!slot || !slot.found ? (
          <SlotAccessStep
            key={paramCode || 'empty'}
            initialCode={paramCode}
            loading={loading}
            error={accessError}
            onSubmitCode={handleOpenCode}
          />
        ) : slot.status === 'pending' ? (
          <OracleQuestionnaireFlow
            key={slot.slotCode}
            slot={slot}
            intakeData={intakeData}
            onIntakeChange={handleIntakeChange}
            answers={answers}
            onAnswersChange={handleAnswersChange}
            selectedWordIds={selectedWordIds}
            onWordsChange={handleWordsChange}
            submitting={submitting}
            submitError={submitError}
            onConfirmSubmit={() => void handleSubmit()}
          />
        ) : slot.status === 'submitted' ? (
          <OracleWaitStep
            key={slot.slotCode}
            slot={slot}
            refreshing={refreshing}
            onRefresh={() => {
              if (slot.slotCode) void loadSlot(slot.slotCode, true);
            }}
            onSwitchCode={handleSwitchCode}
          />
        ) : (
          <OracleDossierStep
            key={slot.slotCode}
            slot={slot}
            onFlavorSaved={(customFlavor) =>
              setSlot((prev) => (prev ? { ...prev, customFlavor } : prev))
            }
            onSwitchCode={handleSwitchCode}
          />
        )}
      </main>
    </div>
  );
}
