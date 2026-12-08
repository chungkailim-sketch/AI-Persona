import type { Config } from 'tailwindcss';

/**
 * Tailwind consumes CSS custom properties only. No literal brand value appears here, so the
 * brand kit can be swapped in `app/globals.css` alone (prompt §20, PRD §20.1).
 */
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--color-bg)',
        surface: 'var(--color-surface)',
        'surface-raised': 'var(--color-surface-raised)',
        ink: 'var(--color-ink)',
        'ink-muted': 'var(--color-ink-muted)',
        'ink-subtle': 'var(--color-ink-subtle)',
        line: 'var(--color-line)',
        brand: 'var(--color-brand)',
        'brand-ink': 'var(--color-brand-ink)',
        'brand-soft': 'var(--color-brand-soft)',
        ok: 'var(--color-ok)', 'ok-soft': 'var(--color-ok-soft)',
        warn: 'var(--color-warn)', 'warn-soft': 'var(--color-warn-soft)',
        danger: 'var(--color-danger)', 'danger-soft': 'var(--color-danger-soft)',
        info: 'var(--color-info)', 'info-soft': 'var(--color-info-soft)',
        observed: 'var(--color-observed)',
        derived: 'var(--color-derived)',
        inferred: 'var(--color-inferred)',
        simulated: 'var(--color-simulated)',
      },
      fontFamily: {
        sans: 'var(--font-sans)',
        display: 'var(--font-display)',
        mono: 'var(--font-mono)',
      },
      borderRadius: { sm: 'var(--radius-sm)', DEFAULT: 'var(--radius)', lg: 'var(--radius-lg)' },
      boxShadow: { card: 'var(--shadow-card)', pop: 'var(--shadow-pop)' },
      maxWidth: { content: 'var(--width-content)', prose: 'var(--width-prose)' },
      transitionDuration: { fast: 'var(--motion-fast)', base: 'var(--motion-base)' },
    },
  },
  plugins: [],
};
export default config;
