import './globals.css';

export const metadata = {
  title: 'n8n-governance-kit',
  description: 'Deploy your own governed n8n on your Railway account in one click — free, self-hosted, delivered as a ready-to-use kit for Claude Code.',
  metadataBase: new URL(process.env.CONTROL_URL || 'http://localhost:3000'),
  openGraph: {
    title: 'n8n-governance-kit',
    description: 'Your own governed n8n, live in minutes.',
    type: 'website',
  },
};

export const viewport = { themeColor: '#000000' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}
