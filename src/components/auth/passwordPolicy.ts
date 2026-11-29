/**
 * Regra de senha, alinhada ao NIST SP 800-63B rev. 4 e ao OWASP ASVS:
 * comprimento mínimo de 12, aceita frases-senha longas (até 128, sem truncar,
 * espaços e qualquer caractere valem), nada de exigir maiúscula/número/símbolo,
 * bloqueio de senhas comuns, de senhas com nome ou e-mail e de senhas que aparecem
 * em vazamentos (Pwned Passwords, por k-anonimato: só os 5 primeiros caracteres do
 * SHA-1 saem do aparelho). Ligue a política de senha no console do Firebase com o
 * mesmo mínimo para valer também no servidor.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON = new Set([
  '123456789012', '1234567890ab', 'password1234', 'passwordpassword', 'senha1234567', 'senhasenha12',
  'qwertyuiop12', 'qwertyuiopas', 'abc123456789', 'abcdefghijkl', 'iloveyou1234', 'admin1234567',
  'brasil123456', 'flamengo1234', 'corinthians1', 'palmeiras123', 'limboos12345', 'limbo1234567',
  'mudar1234567', 'trocar123456', 'bemvindo1234', 'welcome12345', 'letmein12345', 'princesa1234',
]);

export interface PasswordCheck {
  length: boolean;
  notCommon: boolean;
  notPersonal: boolean;
}

export interface PasswordEvaluation {
  checks: PasswordCheck;
  score: 0 | 1 | 2 | 3 | 4;
  ok: boolean;
}

function isTrivialPattern(password: string): boolean {
  if (/^(.)\1+$/.test(password)) return true;
  // Sequência pura (abcdef..., 123456..., 987654...).
  const codes = [...password.toLowerCase()].map((c) => c.charCodeAt(0));
  const step = codes[1] - codes[0];
  return Math.abs(step) === 1 && codes.every((c, i) => i === 0 || c - codes[i - 1] === step);
}

export function evaluatePassword(password: string, personal: string[] = []): PasswordEvaluation {
  const lower = password.toLowerCase();
  const tokens = personal
    .flatMap((value) => value.toLowerCase().split(/[@.\s_-]+/))
    .filter((token) => token.length >= 4);

  const checks: PasswordCheck = {
    length: password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH,
    notCommon: !COMMON.has(lower) && !isTrivialPattern(password),
    notPersonal: !tokens.some((token) => lower.includes(token)),
  };
  const ok = Object.values(checks).every(Boolean);

  // Medidor orientado a comprimento; variedade de caracteres só soma um ponto.
  let score = 0;
  if (password.length >= PASSWORD_MIN_LENGTH) score += 1;
  if (password.length >= 16) score += 1;
  if (password.length >= 20) score += 1;
  const classes = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\d]/u].filter((re) => re.test(password)).length;
  if (classes >= 3 || /\s/.test(password.trim())) score += 1;
  if (!ok) score = Math.min(score, 1);

  return { checks, ok, score: Math.min(score, 4) as PasswordEvaluation['score'] };
}

/**
 * Quantas vezes a senha aparece em vazamentos conhecidos (Have I Been Pwned, range API).
 * Só o prefixo de 5 caracteres do hash SHA-1 é enviado; a comparação acontece aqui.
 * Devolve null se a consulta falhar: a checagem não deve impedir o cadastro offline.
 */
export async function countPasswordBreaches(password: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const data = new TextEncoder().encode(password);
    const digest = await crypto.subtle.digest('SHA-1', data);
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const prefix = hex.slice(0, 5);
    const suffix = hex.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal,
    });
    if (!res.ok) return null;
    const body = await res.text();
    for (const line of body.split('\n')) {
      const [hashSuffix, count] = line.trim().split(':');
      if (hashSuffix === suffix) return Number(count) || 0;
    }
    return 0;
  } catch {
    return null;
  }
}

/** Validação simples de formato; a palavra final é do Firebase Auth. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
