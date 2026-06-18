import './globals.css';

export const metadata = {
  title: 'Equipe Invisível — by the author',
  description: 'Provisione, em minutos, seu próprio n8n governado por uma equipe que você não vê.',
  metadataBase: new URL('https://<control>.<SEU-DOMINIO>'),
  openGraph: {
    title: 'Equipe Invisível',
    description: 'Sua equipe invisível, no ar em minutos.',
    type: 'website',
  },
};

export const viewport = { themeColor: '#000000' };

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}
