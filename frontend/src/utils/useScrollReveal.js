import { useEffect, useRef, useState } from 'react';

function shouldStartVisible() {
  if (typeof window === 'undefined') return true;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return true;
  }
  return typeof IntersectionObserver === 'undefined';
}

/**
 * Lightweight IntersectionObserver hook for smooth GPU-accelerated
 * scroll-reveal animations. Triggers once and disconnects cleanly.
 */
export function useScrollReveal(options = {}) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(shouldStartVisible);

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: options.threshold ?? 0.12, rootMargin: options.rootMargin ?? '0px 0px -40px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, options.threshold, options.rootMargin]);

  return [ref, visible];
}
