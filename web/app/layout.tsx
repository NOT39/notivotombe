export const metadata = {
  title: 'Notivotombe',
  description: 'Jogo ritualístico de desafios para festas',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, backgroundColor: '#0a0a0a', color: '#e0e0e0' }}>
        {children}
      </body>
    </html>
  );
}
