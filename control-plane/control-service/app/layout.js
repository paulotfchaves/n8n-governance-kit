export const metadata = {
  title: 'Equipe Invisível',
  description: 'Provisionamento do seu n8n governado.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
