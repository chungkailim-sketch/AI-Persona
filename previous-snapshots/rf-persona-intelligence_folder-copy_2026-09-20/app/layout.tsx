import type { Metadata } from 'next';
import './globals.css';
import { HydrationMarker } from '@/ui/HydrationMarker';

export const metadata: Metadata = {
  title: 'Persona Intelligence',
  description: 'Evidence-grounded AI persona simulation and decision support',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">Skip to main content</a>
        {children}
        <HydrationMarker />
      </body>
    </html>
  );
}
