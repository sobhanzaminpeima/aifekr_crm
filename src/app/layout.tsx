import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import messages from '@/messages/fa.json';
import './globals.css';

export const metadata: Metadata = {
  title: messages.app.title,
  description: messages.app.description,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
