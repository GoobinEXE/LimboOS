import termsSource from './termos-de-uso.md?raw';
import privacySource from './politica-de-privacidade.md?raw';
import supportSource from './suporte.md?raw';
import { COPYRIGHT_HOLDER, WEBSITE_URL } from '../lib/appInfo';

/**
 * Versões dos documentos legais. Trocar uma delas obriga todo usuário a aceitar de
 * novo no próximo acesso (LegalConsentGate). A Function acceptLegalTerms só aceita
 * as versões listadas em backend/functions/index.js (LEGAL_VERSIONS): atualize as duas.
 * Formato AAAA-MM-DD.n, que hasCurrentConsent compara como texto.
 */
export const TERMS_VERSION = '2026-12-04.1';
export const PRIVACY_VERSION = '2026-12-25.1';
const TERMS_EFFECTIVE_DATE = '4 de dezembro de 2026';
const PRIVACY_EFFECTIVE_DATE = '25 de dezembro de 2026';

/** Canal de privacidade, denúncias e exclusão de conta (mesmo e-mail de suporte do Firebase Auth). */
export const LEGAL_CONTACT_EMAIL = 'marcelop.smile@gmail.com';

/** Idade mínima declarada no cadastro (Termos, seção 2). */
export const MINIMUM_AGE = 13;

export type LegalDocKind = 'terms' | 'privacy';

export const LEGAL_PATHS: Record<LegalDocKind, string> = {
  terms: '/termos',
  privacy: '/privacidade',
};

function fill(source: string, version = '', effectiveDate = ''): string {
  const vars: Record<string, string> = {
    version,
    effectiveDate,
    holder: COPYRIGHT_HOLDER,
    contactEmail: LEGAL_CONTACT_EMAIL,
    termsUrl: `${WEBSITE_URL}${LEGAL_PATHS.terms}`,
    privacyUrl: `${WEBSITE_URL}${LEGAL_PATHS.privacy}`,
  };
  return source.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? '');
}

export function getLegalDocument(kind: LegalDocKind): { version: string; markdown: string } {
  return kind === 'terms'
    ? { version: TERMS_VERSION, markdown: fill(termsSource, TERMS_VERSION, TERMS_EFFECTIVE_DATE) }
    : { version: PRIVACY_VERSION, markdown: fill(privacySource, PRIVACY_VERSION, PRIVACY_EFFECTIVE_DATE) };
}

export interface LegalAcceptance {
  termsVersion?: string;
  privacyVersion?: string;
  acceptedAt?: unknown;
  ageConfirmed?: boolean;
  /** Faixa etária calculada pelo servidor no aceite (a data de nascimento não é gravada). */
  ageBracket?: 'teen' | 'adult';
  guardianConsent?: boolean;
}

/** Página pública de suporte (/suporte), exigida pela ficha da App Store. */
export const SUPPORT_PATH = '/suporte';

export function getSupportMarkdown(): string {
  return fill(supportSource);
}

/**
 * Aceite igual ou mais novo que o deste app. Quem aceitou uma versão nova em outro
 * aparelho continua entrando no app antigo, que não tem como mostrar o texto novo.
 */
export function hasCurrentConsent(legal: LegalAcceptance | null | undefined): boolean {
  return (legal?.termsVersion ?? '') >= TERMS_VERSION && (legal?.privacyVersion ?? '') >= PRIVACY_VERSION;
}
