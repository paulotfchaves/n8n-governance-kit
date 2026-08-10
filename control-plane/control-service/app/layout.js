import './globals.css';

export const metadata = {
  title: 'Invisible Team',
  description: 'Provision your own governed n8n instance in minutes — managed by a team you never see.',
  metadataBase: new URL(process.env.CONTROL_URL || 'http://localhost:3000'),
  openGraph: {
    title: 'Invisible Team',
    description: 'Your invisible team, live in minutes.',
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
