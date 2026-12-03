'use client';

import { useEffect, useState } from 'react';

/** A section counts as long when, opened, it is more than this many screens tall. */
const SCREENS = 3;

/**
 * Two buttons fixed to the bottom right of the window while you read inside a long open section
 * (more than three screens tall, any collapsible section on any page): one returns to the top of the
 * section, the other collapses it and brings its title back into view. They appear once the
 * section's title has scrolled out of view, for the innermost long section the reader is in.
 */
export function SectionNav() {
  const [current, setCurrent] = useState<HTMLDetailsElement | null>(null);

  useEffect(() => {
    let frame = 0;
    const pick = () => {
      frame = 0;
      const vh = window.innerHeight;
      const middle = vh / 2;
      let found: HTMLDetailsElement | null = null;
      for (const d of document.querySelectorAll<HTMLDetailsElement>('details[open]')) {
        if (d.closest('[data-no-section-nav]')) continue;
        const r = d.getBoundingClientRect();
        const summary = d.querySelector(':scope > summary');
        const titleGone = summary ? summary.getBoundingClientRect().bottom < 72 : r.top < 0;
        // Long, in view across the middle of the window, and its title already scrolled past.
        if (r.height > SCREENS * vh && r.top < middle && r.bottom > middle && titleGone) {
          // Later matches are nested deeper: the innermost long section wins.
          if (!found || found.contains(d)) found = d;
        }
      }
      setCurrent((prev) => (prev === found ? prev : found));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(pick);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('toggle', schedule, true);
    // Content that loads or refreshes inside an open section changes its height.
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    schedule();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('toggle', schedule, true);
      ro.disconnect();
    };
  }, []);

  if (!current) return null;
  const BTN = 'inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-semibold shadow-card hover:opacity-90';
  return (
    <div className="no-print fixed bottom-6 right-6 z-40 flex flex-col items-end gap-2 sm:flex-row" data-section-nav>
      <button
        type="button"
        className={`${BTN} border border-line bg-surface text-ink`}
        onClick={() => current.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      >
        <span aria-hidden>↑</span>
        Top of section
      </button>
      <button
        type="button"
        className={`${BTN} bg-brand-deep text-brand-deep-ink`}
        onClick={() => {
          current.open = false;
          current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      >
        <span aria-hidden>▲</span>
        Collapse section
      </button>
    </div>
  );
}
