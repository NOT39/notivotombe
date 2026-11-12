import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Notivotombe — O Ritual da Festa',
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
  themeColor: '#07070a',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className="dark">
      <body className="bg-void text-gray-100 min-h-screen flex flex-col selection:bg-ritual-crimson selection:text-white">
        <main className="flex-1 w-full max-w-md mx-auto px-4 py-6 sm:max-w-xl sm:px-6">
          {children}
        </main>
      </body>
    </html>
  );
}
