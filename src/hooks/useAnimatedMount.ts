import { useEffect, useState } from 'react';

/**
 * Keeps an overlay mounted while its exit animation finishes, and reveals on next animation frame
 * so CSS enter/exit transitions run smoothly at 60fps.
 */
export function useAnimatedMount(isOpen: boolean, exitDurationMs = 250) {
  const [mounted, setMounted] = useState(isOpen);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }

    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [isOpen, exitDurationMs]);

  return { mounted, visible };
}
