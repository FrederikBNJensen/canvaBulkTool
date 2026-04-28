import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Canva Bulk Upload',
  description: 'Upload a folder of images to Canva and get an Excel of edit links.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen text-neutral-900 antialiased">{children}</body>
    </html>
  );
}
