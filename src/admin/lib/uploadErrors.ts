import { MAX_TEXT_BYTES, MAX_UPLOAD_BYTES, UploadError, type UploadErrorCode } from '../../lib/uploadPrep';
import { adminT } from './adminText';

export function uploadCodeText(code: UploadErrorCode): string {
  return adminT(`media.queue.${code}`, {
    max: code === 'textTooLong' ? MAX_TEXT_BYTES / 1024 : MAX_UPLOAD_BYTES / (1024 * 1024),
  });
}

/** Mensagem de um envio que falhou; `fallback` cobre o que não é culpa do arquivo. */
export function uploadErrorText(err: unknown, fallback: string): string {
  if (err instanceof UploadError) return uploadCodeText(err.code);
  return err instanceof Error && err.message ? err.message : fallback;
}
