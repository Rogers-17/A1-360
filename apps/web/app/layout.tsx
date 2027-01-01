import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans } from 'next/font/google';
import { InstallSupport } from '@/components/shell/InstallSupport';
import './globals.css';

const plex = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'A1 360', template: '%s · A1 360' },
  description: 'Operations system for A-1 Technical Engineering Solutions Ltd',
  robots: { index: false, follow: false },
  icons: { icon: '/icons/favicon-64.png', apple: '/icons/apple-touch-icon.png' },
  // Opened from an iPhone home screen, it runs full screen like an app.
  appleWebApp: { capable: true, title: 'A1 360', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#140F39',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={plex.variable}>
      <body>
        {children}
        <InstallSupport />
      </body>
    </html>
  );
}
