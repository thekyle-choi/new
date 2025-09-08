import type { Metadata } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

export const metadata: Metadata = {
  title: 'v0 App',
  description: 'Created with v0',
  generator: 'v0.app',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ko" className="h-full">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </head>
      <body className={`min-h-[100svh] h-full font-sans ${GeistSans.variable} ${GeistMono.variable} flex flex-col bg-background text-foreground`}>
        <header className="sticky top-0 z-20 border-b bg-card/70 backdrop-blur supports-[backdrop-filter]:bg-card/60">
          <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600" />
              <span className="text-sm sm:text-base font-semibold tracking-tight">MISO AI Assistant</span>
            </div>
          </div>
        </header>
        <main className="flex-1">
          {children}
        </main>
        <footer className="border-t bg-card/70">
          <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-3 text-xs text-muted-foreground">
            © {new Date().getFullYear()} MISO. All rights reserved.
          </div>
        </footer>
        <Analytics />
      </body>
    </html>
  )
}
