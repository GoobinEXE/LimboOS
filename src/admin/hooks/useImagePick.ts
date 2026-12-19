import { useCallback, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { prepareImage } from '../../lib/uploadPrep';
import { uploadErrorText } from '../lib/uploadErrors';
import { useToast } from '../components/ToastProvider';

/** Ícone e avatar aparecem pequenos e o Storage limita a 5 MB. */
const ICON_SIDE = 1024;

/** Campo de imagem avulsa. Converte já na escolha, para a prévia abrir também com foto HEIC. */
export function useImagePick(onFile: (file: File | null) => void) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const [converting, setConverting] = useState(false);

  const onChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const input = e.target;
      const file = input.files?.[0];
      if (!file) return;
      setConverting(true);
      try {
        onFile(await prepareImage(file, ICON_SIDE));
      } catch (err) {
        console.warn('[useImagePick]', err);
        toast.error(uploadErrorText(err, t('intel.feedback.uploadFail')));
      } finally {
        input.value = '';
        setConverting(false);
      }
    },
    [onFile, t, toast],
  );

  return { onChange, converting };
}
