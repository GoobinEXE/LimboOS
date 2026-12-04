import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { logout } from '../store/profile';
import { inviteService } from '../services/InviteService';
import type { InvitePreview } from '../types/workspace';
import LoginScreen from '../components/LoginScreen';
import RetroLoading from '../components/player/RetroLoading';
import RetroSpinner from '../components/player/RetroSpinner';
import { dialogPop } from '../lib/motion';
import { isNetworkError, useOnlineStatus } from '../lib/connectivity';

const ADMIN_WORKSPACE_KEY = 'limboos.admin.workspace';

/**
 * `/convite/:token`: mostra o que o convite concede, pede login se preciso e
 * aceita. Co-mestre vai para o painel da pasta; jogador vai para a seleção de
 * agentes, onde o agente novo da mesa já aparece.
 */
export default function InviteApp() {
  const { token = '' } = useParams();
  const { t } = useTranslation('common');
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [previewError, setPreviewError] = useState<'network' | 'unexpected' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const online = useOnlineStatus();
  const [codinome, setCodinome] = useState('');
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    let cancelled = false;
    setPreviewError(null);
    inviteService
      .preview(token)
      .then((p) => {
        if (!cancelled) setPreview(p);
      })
      .catch((err) => {
        if (!cancelled) setPreviewError(isNetworkError(err) ? 'network' : 'unexpected');
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  // Voltou o sinal com o cartão de falha na tela: tenta de novo sozinho.
  useEffect(() => {
    if (online && previewError === 'network') setAttempt((n) => n + 1);
  }, [online, previewError]);

  if (previewError && !preview) {
    return (
      <div className="w-full min-h-dvh flex items-center justify-center bg-surface relative overflow-hidden">
        <div className="noise-overlay" />
        <div className="scanlines" />
        <div className="vignette" />
        <div className="relative z-10 max-w-md w-full mx-4 bg-surface-container-low rounded-panel shadow-panel machined-edge p-8 space-y-5">
          <h1 className="font-display text-2xl font-bold text-bone uppercase tracking-tight text-center">
            {t('invite.invalidTitle')}
          </h1>
          <p role="alert" className="text-sm text-ash-400 text-center">{t(`invite.reason.${previewError}`)}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="lmb-btn lmb-btn-primary w-full justify-center">
            {t('invite.retry')}
          </button>
          <a href="/" className="lmb-btn w-full justify-center">{t('invite.goHome')}</a>
        </div>
      </div>
    );
  }

  if (user === undefined || preview === null) {
    return <RetroLoading fullScreen message={t('invite.loading')} />;
  }

  if (preview.valid && !user) {
    return (
      <div className="min-h-dvh bg-surface">
        <p className="text-center text-protocol text-accent pt-[max(1.5rem,env(safe-area-inset-top))] px-4">
          {t('invite.loginFirst', { campaign: preview.campaignName, workspace: preview.workspaceName })}
        </p>
        <LoginScreen initialView="signup" onLogin={() => { /* onAuthStateChanged atualiza a tela */ }} />
      </div>
    );
  }

  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accepting) return;
    setAccepting(true);
    setError(null);
    try {
      const result = await inviteService.accept(token, codinome.trim() || undefined);
      if (result.kind === 'cogm') {
        try {
          window.localStorage.setItem(ADMIN_WORKSPACE_KEY, result.wsId);
        } catch {
          /* storage indisponível: o painel abre na pasta padrão */
        }
        window.location.assign('/admin');
      } else {
        window.location.assign('/');
      }
    } catch (err) {
      console.error('[InviteApp] acceptInvite failed:', err);
      const blocked = (err as { details?: { reason?: string } })?.details?.reason === 'table-blocked';
      setError(t(blocked ? 'invite.blocked' : 'invite.acceptFail'));
      setAccepting(false);
    }
  };

  return (
    <div className="w-full min-h-dvh flex items-center justify-center bg-surface relative overflow-hidden">
      <div className="noise-overlay" />
      <div className="scanlines" />
      <div className="vignette" />
      <motion.div
        variants={dialogPop}
        initial="hidden"
        animate="visible"
        className="relative z-10 max-w-md w-full mx-4 bg-surface-container-low rounded-panel shadow-panel machined-edge p-8 space-y-5"
      >
        {!preview.valid ? (
          <>
            <h1 className="font-display text-2xl font-bold text-bone uppercase tracking-tight text-center">
              {t('invite.invalidTitle')}
            </h1>
            <p className="text-sm text-ash-400 text-center">{t(`invite.reason.${preview.reason || 'not-found'}`)}</p>
            <a href="/" className="lmb-btn w-full justify-center">{t('invite.goHome')}</a>
          </>
        ) : (
          <form onSubmit={accept} className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-bone uppercase tracking-tight text-center text-balance">
              {preview.kind === 'cogm' ? t('invite.cogmTitle') : t('invite.playerTitle')}
            </h1>
            <p className="text-sm text-ash-300 text-center text-pretty">
              {preview.kind === 'cogm'
                ? t('invite.cogmBody', { campaign: preview.campaignName, workspace: preview.workspaceName })
                : t('invite.playerBody', { campaign: preview.campaignName, workspace: preview.workspaceName })}
            </p>
            {preview.kind === 'player' && (
              <label className="block space-y-2">
                <span className="text-[10px] font-display font-bold uppercase tracking-wider text-ash-500">{t('invite.codinome')}</span>
                <input
                  value={codinome}
                  onChange={(e) => setCodinome(e.target.value)}
                  maxLength={60}
                  placeholder={t('invite.codinomePlaceholder')}
                  className="w-full bg-black/40 rounded-sm px-3 py-2 text-sm text-bone font-mono uppercase outline-none focus:bg-accent-10"
                />
                <span className="block text-xs leading-relaxed text-ash-500">{t('invite.codinomeHint')}</span>
              </label>
            )}
            <p className="text-xs leading-relaxed text-ash-500 text-center">
              {t('invite.signedAs', { name: user?.displayName || user?.email || '' })}{' '}
              <button type="button" onClick={() => void logout()} className="underline hover:text-bone">{t('invite.switchAccount')}</button>
            </p>
            {error && <p role="alert" className="text-xs text-red-400 text-center">{error}</p>}
            <button type="submit" disabled={accepting} className="lmb-btn lmb-btn-primary w-full justify-center">
              {accepting ? <RetroSpinner size="sm" /> : t('invite.accept')}
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
