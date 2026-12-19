import React, { useState } from 'react';
import { VisualIntel, type IntelBase } from '../../services/IntelEngine';

interface IntelThumbProps {
  intel: IntelBase;
  /** Ícone do tipo: vale para o que não é imagem e para imagem que não carregou. */
  fallback: React.ReactNode;
  className?: string;
}

/** Miniatura da imagem nas listas do aparelho. Decorativa: o título está na própria linha. */
export default function IntelThumb({ intel, fallback, className = '' }: IntelThumbProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = intel instanceof VisualIntel && !intel.isVideo() ? intel.mediaUrl : '';
  if (!url || failedUrl === url) return <>{fallback}</>;
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailedUrl(url)}
      className={`object-cover ${className}`}
    />
  );
}
