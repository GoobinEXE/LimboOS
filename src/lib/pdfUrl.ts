/**
 * O arquivo é um PDF? Vale a extensão ou a pasta `media/document/` do Storage, onde a
 * biblioteca só grava PDF: o nome do arquivo é cortado em 120 caracteres e pode perder
 * o `.pdf`. URLs do Storage guardam o caminho codificado (`%2F`) antes do `?`.
 */
export function isPdfUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  const path = url.split(/[?#]/)[0].replace(/%2F/gi, '/').toLowerCase();
  return path.endsWith('.pdf') || path.includes('/media/document/');
}
