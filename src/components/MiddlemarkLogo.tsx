import { useEffect, useId, useState } from 'react';

const ROPE = 'M3 24 C 9 24, 10 8, 16 8 S 23 24, 29 24';

/** Logo: a rope with its middle mark — the check the app is named after. */
export function MiddlemarkLogo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d={ROPE} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <rect x="13.5" y="4.5" width="5" height="7" rx="1.5" fill="var(--paper)" />
    </svg>
  );
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * For waiting: the middle mark slides along the rope from end to end. With reduced motion it
 * stays in the middle and gently pulses instead.
 */
export function MiddlemarkSpinner({ label, size = 20, className = '' }: { label?: string; size?: number; className?: string }) {
  const id = useId();
  const [still, setStill] = useState(reducedMotion);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const q = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setStill(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return (
    <span className={`mm-spinner ${className}`} role="status">
      <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
        <path id={id} d={ROPE} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
        {still ? (
          <rect className="mm-spinner-still" x="13.5" y="4.5" width="5" height="7" rx="1.5" fill="var(--paper)" />
        ) : (
          <rect x="-2.5" y="-3.5" width="5" height="7" rx="1.5" fill="var(--paper)">
            <animateMotion dur="1.8s" repeatCount="indefinite" rotate="auto" keyPoints="0;1;0" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1">
              <mpath href={`#${id}`} />
            </animateMotion>
          </rect>
        )}
      </svg>
      {label && <span>{label}</span>}
    </span>
  );
}
