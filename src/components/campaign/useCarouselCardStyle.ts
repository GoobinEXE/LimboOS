import { useMemo } from 'react';
import { useTransform, type MotionValue } from 'motion/react';
import { useWebkitLite } from '../../lib/webkitLite';

interface CarouselCardOptions {
  index: number;
  step: number;
  dragX: MotionValue<number>;
  cardWidth: number;
  cardHeight: number;
}

/** Posição, escala e giro do cartão conforme a distância do centro do carrossel. */
export function useCarouselCardStyle({ index, step, dragX, cardWidth, cardHeight }: CarouselCardOptions) {
  const webkitLite = useWebkitLite();
  const cardX = useMemo(() => index * step, [index, step]);
  const relativePosition = useTransform(dragX, (val) => val + cardX);
  const distance = useTransform(relativePosition, Math.abs);

  const scale = useTransform(distance, [0, step, step * 2], [1, 0.86, 0.76], { clamp: true });
  const opacity = useTransform(distance, [0, step, step * 2], [1, 0.55, 0.25], { clamp: true });
  const rotateY = useTransform(relativePosition, [-step * 2, -step, 0, step, step * 2], [22, 14, 0, -14, -22], { clamp: true });
  const rotateX = useTransform(distance, [0, step], [0, 4], { clamp: true });
  const rotateZ = useTransform(relativePosition, [-step, 0, step], [-1.5, 0, 1.5], { clamp: true });
  const zIndex = useTransform(distance, [0, step], [10, 0]);
  const y = useTransform(distance, [0, step, step * 2], [0, 18, 32], { clamp: true });
  const filter = useTransform(
    distance,
    [0, step, step * 2],
    ['brightness(1)', 'brightness(0.65)', 'brightness(0.45)'],
    { clamp: true }
  );

  return webkitLite
    ? { scale, opacity, zIndex, y, width: cardWidth, height: cardHeight }
    : { scale, opacity, rotateY, rotateX, rotateZ, zIndex, y, filter, width: cardWidth, height: cardHeight };
}
