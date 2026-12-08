import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Small popover menu that closes on outside click or Escape. */
export function Menu({
  label,
  trigger,
  triggerClass = '',
  align = 'left',
  children,
}: {
  label: string;
  trigger: ReactNode;
  triggerClass?: string;
  align?: 'left' | 'right';
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  // Keep the open menu on screen: shift it back when it would stick out past either edge.
  useLayoutEffect(() => {
    const el = pop.current;
    if (!open || !el) return;
    el.style.translate = '';
    // Page coordinates: an overflowing menu may already have scrolled the page sideways.
    const r = el.getBoundingClientRect();
    const left = r.left + window.scrollX;
    const right = r.right + window.scrollX;
    const width = document.documentElement.clientWidth;
    const margin = 8;
    const shift = left < margin ? margin - left : right > width - margin ? width - margin - right : 0;
    if (shift) {
      el.style.translate = `${shift}px 0`;
      if (window.scrollX) window.scrollTo(0, window.scrollY);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu-wrap" ref={ref}>
      <button className={triggerClass} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {trigger}
      </button>
      {open && (
        <div className={`menu align-${align}`} role="menu" ref={pop}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
