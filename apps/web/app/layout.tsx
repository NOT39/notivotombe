import type { Metadata, Viewport } from 'next';
import './globals.css';
import { IntentionSigilWatermark } from '@/components/ui/IntentionSigilWatermark';

export const metadata: Metadata = {
  title: 'Notivotombe — Santuário da Intenção',
  description: 'Desafios, julgamentos em tempo real e redenção ritualística.',
  applicationName: 'Notivotombe',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Notivotombe',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0a0505',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className="dark">
      <body className="bg-void text-bone-muted font-sans min-h-screen flex flex-col selection:bg-intention-crimson selection:text-bone-aged relative overflow-x-hidden">
        {/* Marcas d'Água do Santuário */}
        <div className="fixed -top-24 -left-24 z-0 pointer-events-none">
          <IntentionSigilWatermark className="w-[440px] h-[440px]" />
        </div>
        <div className="fixed -bottom-28 -right-28 z-0 pointer-events-none">
          <IntentionSigilWatermark className="w-[500px] h-[500px]" />
        </div>

        <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6">
          {children}
        </main>
      </body>
    </html>
  );
}
