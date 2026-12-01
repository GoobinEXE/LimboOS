import { MINIMUM_AGE } from './legal';

/** Idade a partir da qual a conta deixa de ser de adolescente. */
export const ADULT_AGE = 18;

/** Faixa etária guardada no aceite. A data de nascimento não vai para o banco. */
export type AgeBracket = 'child' | 'teen' | 'adult';

export interface BirthInput {
  day: number | null;
  month: number | null;
  year: number | null;
}

/** Dias do mês (28 a 31); sem mês ou ano escolhidos, 31. */
export function daysInMonth(month: number | null, year: number | null): number {
  if (!month) return 31;
  return new Date(Date.UTC(year ?? 2000, month, 0)).getUTCDate();
}

/**
 * Idade completa, mesma conta de backend/functions/legalAge.js com o dia informado.
 * Devolve null com data incompleta, inexistente (31 de abril) ou no futuro.
 */
export function ageFrom({ day, month, year }: BirthInput, now = new Date()): number | null {
  if (!day || !month || !year) return null;
  const nowYear = now.getUTCFullYear();
  if (month < 1 || month > 12 || year < nowYear - 120 || year > nowYear) return null;
  if (day < 1 || day > daysInMonth(month, year)) return null;
  if (Date.UTC(year, month - 1, day) > now.getTime()) return null;
  const nowMonth = now.getUTCMonth() + 1;
  const hadBirthday = nowMonth > month || (nowMonth === month && now.getUTCDate() >= day);
  return nowYear - year - (hadBirthday ? 0 : 1);
}

export function ageBracket(birth: BirthInput, now = new Date()): AgeBracket | null {
  const age = ageFrom(birth, now);
  if (age === null || age < 0) return null;
  if (age < MINIMUM_AGE) return 'child';
  if (age < ADULT_AGE) return 'teen';
  return 'adult';
}

/** Anos oferecidos no seletor, do mais recente ao mais antigo. */
export function birthYearOptions(now = new Date()): number[] {
  const current = now.getUTCFullYear();
  return Array.from({ length: 101 }, (_, i) => current - i);
}
