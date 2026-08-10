import './globals.css';

export const metadata = {
  title: 'Ghost Team',
  description: 'Your ghost team, live in minutes — a governed n8n provisioned into your own Railway account, delivered as a ready-to-use kit for Claude Code.',
  metadataBase: new URL(process.env.CONTROL_URL || 'http://localhost:3000'),
  openGraph: {
    title: 'Ghost Team',
    description: 'Your ghost team, live in minutes.',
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
