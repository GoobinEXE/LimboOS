import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Check, Circle, ShieldCheck, X } from 'lucide-react';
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

/** pending: ainda não dá para julgar (campo vazio); unmet só aparece depois de digitar. */
type Status = 'pending' | 'met' | 'unmet' | 'info';

const ICONS = {
  pending: { Icon: Circle, tone: 'text-ash-600' },
  met: { Icon: Check, tone: 'text-phosphor-300' },
  unmet: { Icon: X, tone: 'text-error' },
  info: { Icon: ShieldCheck, tone: 'text-ash-500' },
} as const;

function Rule({ status, title, detail, aside }: { status: Status; title: string; detail: string; aside?: React.ReactNode }) {
  const { t } = useTranslation('player');
  const { Icon, tone } = ICONS[status];
  return (
    <li className="flex items-start gap-3 py-2">
      <span
        className={`mt-0.5 w-5 h-5 shrink-0 rounded-full flex items-center justify-center transition-colors duration-200 ${
          status === 'met' ? 'bg-phosphor-500/15' : status === 'unmet' ? 'bg-error-container/40' : 'bg-surface-raised'
        }`}
        aria-hidden
      >
        <Icon size={status === 'pending' ? 7 : 12} strokeWidth={status === 'pending' ? 3 : 2.5} className={tone} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className={`text-sm leading-snug transition-colors duration-200 ${status === 'met' ? 'text-phosphor-300' : 'text-ash-200'}`}>
            {(status === 'met' || status === 'unmet') && (
              <span className="sr-only">{status === 'met' ? t('auth.password.met') : t('auth.password.unmet')} </span>
            )}
            {title}
          </span>
          {aside}
        </span>
        <span className="block mt-0.5 text-xs leading-relaxed text-ash-500 break-words">{detail}</span>
      </span>
    </li>
  );
}

/**
 * Requisitos da senha nova, sempre visíveis (inclusive com o campo vazio). Cada item tem
 * um título curto e o detalhe embaixo; o estado só vira erro depois de digitar.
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
  const typed = count > 0;
  const judge = (ok: boolean): Status => (!typed ? 'pending' : ok ? 'met' : 'unmet');
  const matchStatus: Status = !confirm || !typed ? 'pending' : confirm === password ? 'met' : 'unmet';
  const limits = { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH };

  return (
    <section aria-labelledby={titleId} className="rounded-card bg-surface-sunken/60 shadow-hairline px-4 pt-3.5 pb-3">
      <div className="flex items-center justify-between gap-3 pb-1">
        <h3 id={titleId} className="text-protocol text-ash-300 whitespace-nowrap">{t('auth.password.title')}</h3>
        <div className={`flex items-center gap-2 transition-opacity duration-200 ${typed ? 'opacity-100' : 'opacity-0'}`} aria-live="polite">
          <div className="grid grid-cols-4 gap-1 w-12 sm:w-16" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={`h-1 rounded-full transition-colors duration-200 ${i < Math.max(score, 1) ? SCORE_COLORS[score] : 'bg-surface-raised'}`}
              />
            ))}
          </div>
          <span className="text-[11px] font-display uppercase tracking-wider text-ash-400">
            {typed ? t(`auth.password.score.${score}`) : ''}
          </span>
        </div>
      </div>

      <ul aria-live="polite">
        <Rule
          status={judge(checks.length)}
          title={t('auth.password.ruleShort.length', limits)}
          detail={t('auth.password.ruleDetail.length')}
          aside={
            <span
              className={`text-mono-ui text-[11px] tabular-nums whitespace-nowrap ${checks.length ? 'text-phosphor-300' : 'text-ash-400'}`}
              aria-label={t('auth.password.counter', { count, min: PASSWORD_MIN_LENGTH })}
            >
              {t('auth.password.lengthCount', { count, min: PASSWORD_MIN_LENGTH })}
            </span>
          }
        />
        <Rule status={judge(checks.notCommon)} title={t('auth.password.ruleShort.notCommon')} detail={t('auth.password.ruleDetail.notCommon')} />
        <Rule status={judge(checks.notPersonal)} title={t('auth.password.ruleShort.notPersonal')} detail={t('auth.password.ruleDetail.notPersonal')} />
        <Rule status={matchStatus} title={t('auth.password.ruleShort.match')} detail={t('auth.password.ruleDetail.match')} />
        <Rule status="info" title={t('auth.password.ruleShort.breach')} detail={t('auth.password.ruleDetail.breach')} />
      </ul>

      <p className="mt-1 pt-3 border-t border-border-subtle text-xs leading-relaxed text-ash-400">{t('auth.password.allowShort')}</p>
    </section>
  );
}
