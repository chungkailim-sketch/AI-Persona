'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '../cn';

const SECTIONS = [
  { href: '/dashboard', label: 'Home' },
  { href: '/projects', label: 'Projects' },
  { href: '/datasets', label: 'Datasets' },
  { href: '/personas', label: 'Personas' },
  { href: '/runs', label: 'Simulations' },
  { href: '/reports', label: 'Reports' },
  { href: '/presets', label: 'Presets' },
  { href: '/settings', label: 'Settings' },
] as const;

export function SideNav({ isAdmin = false }: { isAdmin?: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Sections" className="w-full">
      <ul className="flex flex-col gap-0.5">
        {SECTIONS.map((s) => {
          if (s.href === '/presets' && !isAdmin) return null;
          const active = pathname === s.href || pathname.startsWith(`${s.href}/`);
          return (
            <li key={s.href}>
              <Link
                href={s.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'block rounded px-3 py-1.5 text-sm transition-colors duration-fast',
                  active ? 'bg-brand-soft font-medium text-brand' : 'text-ink-muted hover:bg-bg hover:text-ink',
                )}
              >
                {s.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
