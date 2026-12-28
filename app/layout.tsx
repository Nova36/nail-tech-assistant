import localFont from 'next/font/local';

import type { Metadata } from 'next';

import './globals.css';

const fraunces = localFont({
  src: '../public/fonts/fraunces/Fraunces[SOFT,WONK,opsz,wght].woff2',
  variable: '--font-heading',
});

const inter = localFont({
  src: '../public/fonts/inter/InterVariable.woff2',
  variable: '--font-body',
});

export const metadata: Metadata = {
  title: 'Nail Tech Assistant',
  description: 'Project scaffold for the Nail Tech Assistant app.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    title: 'Nail Tech Assistant',
    statusBarStyle: 'default',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${fraunces.variable} ${inter.variable}`}>
        {children}
      </body>
    </html>
  );
}
