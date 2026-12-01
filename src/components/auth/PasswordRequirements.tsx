import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Check, Info, X } from 'lucide-react';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type PasswordCheck,
  type PasswordEvaluation,
} from './passwordPolicy';

const SCORE_COLORS = ['bg-error', 'bg-error', 'bg-accent', 'bg-phosphor-500', 'bg-phosphor-300'];

/**
 * Motivo concreto de a senha ainda não valer, no primeiro requisito que falta.
 * Vai no erro do campo; a lista completa fica em PasswordRequirements.
 */
export function passwordProblem(t: TFunction, password: string, checks: PasswordCheck): string | null {
  const count = password.length;
  if (count === 0) return t('auth.password.problem.empty', { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH });
  if (count < PASSWORD_MIN_LENGTH) {
    return t('auth.password.problem.short', { count: PASSWORD_MIN_LENGTH - count, length: count, min: PASSWORD_MIN_LENGTH });
  }
  if (count > PASSWORD_MAX_LENGTH) return t('auth.password.problem.long', { count, max: PASSWORD_MAX_LENGTH });
  if (!checks.notCommon) return t('auth.password.problem.common');
  if (!checks.notPersonal) return t('auth.password.problem.personal');
  return null;
}

/** Erro da confirmação: vazia ou diferente da senha. */
export function confirmProblem(t: TFunction, password: string, confirm: string): string | null {
  if (!confirm) return t('auth.password.problem.confirmEmpty');
  return confirm === password ? null : t('auth.password.problem.mismatch');
}

type Status = 'met' | 'unmet' | 'info';

function Item({ status, children }: { status: Status; children: React.ReactNode }) {
  const { t } = useTranslation('player');
  const tone = status === 'met' ? 'text-phosphor-300' : status === 'unmet' ? 'text-ash-300' : 'text-ash-400';
  const Icon = status === 'met' ? Check : status === 'unmet' ? X : Info;
  return (
    <li className={`flex items-start gap-2 text-xs leading-relaxed ${tone}`}>
      <Icon size={13} className={`mt-0.5 shrink-0 ${status === 'unmet' ? 'text-error' : ''}`} aria-hidden />
      <span className="min-w-0 break-words">
        {status !== 'info' && (
          <span className="sr-only">{status === 'met' ? t('auth.password.met') : t('auth.password.unmet')} </span>
        )}
        {children}
      </span>
    </li>
  );
}

/**
 * Requisitos da senha nova, sempre visíveis (inclusive com o campo vazio), com o
 * estado de cada um em tempo real e a conferência da confirmação.
 */
export default function PasswordRequirements({
  password,
  confirm,
  evaluation,
}: {
  password: string;
  confirm: string;
  evaluation: PasswordEvaluation;
}) {
  const { t } = useTranslation('player');
  const titleId = useId();
  const { checks, score } = evaluation;
  const count = password.length;
  const lengthStatus: Status = checks.length ? 'met' : 'unmet';
  const typed = count > 0;
  const matchStatus: Status = confirm && confirm === password && typed ? 'met' : 'unmet';

  return (
    <section
      aria-labelledby={titleId}
      className="rounded-card bg-surface-sunken/60 shadow-hairline px-4 py-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 id={titleId} className="text-protocol text-ash-300">{t('auth.password.title')}</h3>
        {typed && (
          <div className="flex items-center gap-2" aria-live="polite">
            <div className="grid grid-cols-4 gap-1 w-20" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`h-1 rounded-full transition-colors duration-200 ${i < Math.max(score, 1) ? SCORE_COLORS[score] : 'bg-surface-raised'}`}
                />
              ))}
            </div>
            <span className="text-[11px] font-display uppercase tracking-wider text-ash-400">
              {t(`auth.password.score.${score}`)}
            </span>
          </div>
        )}
      </div>

      <p className="text-[11px] font-display uppercase tracking-wider text-ash-500">{t('auth.password.mustTitle')}</p>
      <ul className="space-y-1.5" aria-live="polite">
        <Item status={lengthStatus}>
          {t('auth.password.rule.length', { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH })}{' '}
          <span className="tabular-nums text-ash-400 whitespace-nowrap">
            {t('auth.password.counter', { count, min: PASSWORD_MIN_LENGTH })}
          </span>
        </Item>
        <Item status={typed && checks.notCommon ? 'met' : 'unmet'}>{t('auth.password.rule.notCommon')}</Item>
        <Item status={typed && checks.notPersonal ? 'met' : 'unmet'}>{t('auth.password.rule.notPersonal')}</Item>
        <Item status={matchStatus}>{t('auth.password.rule.match')}</Item>
        <Item status="info">{t('auth.password.rule.breach')}</Item>
      </ul>

      <p className="text-[11px] font-display uppercase tracking-wider text-ash-500">{t('auth.password.mayTitle')}</p>
      <ul className="space-y-1.5">
        <Item status="info">{t('auth.password.allow.characters')}</Item>
        <Item status="info">{t('auth.password.allow.spaces')}</Item>
        <Item status="info">{t('auth.password.allow.optional')}</Item>
      </ul>
    </section>
  );
}
