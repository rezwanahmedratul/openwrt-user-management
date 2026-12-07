import React from 'react';
import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
} from '@tanstack/react-router';
import appCss from '../index.css?url';
import { AppProvider } from '../lib/app-context';

const APP_TITLE = 'OpenWrt Access Manager';
const APP_DESCRIPTION =
  'Minimal monochrome access control panel and router sync system for managing per-device internet access, group schedules, draft-and-publish diffs, and OpenWrt firewall and ethers configurations.';

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('openwrt_theme');if(s==='light'){document.documentElement.classList.remove('dark');}else{document.documentElement.classList.add('dark');}}catch(e){document.documentElement.classList.add('dark');}})();`;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1.0, viewport-fit=cover' },
      { title: APP_TITLE },
      { name: 'description', content: APP_DESCRIPTION },
      { property: 'og:title', content: APP_TITLE },
      { property: 'og:description', content: APP_DESCRIPTION },
      { property: 'og:type', content: 'website' },
      { name: 'theme-color', content: '#0a0a0b' },
    ],
    links: [
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon.png' },
      { rel: 'shortcut icon', href: '/favicon.ico' },
      { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' },
      { rel: 'stylesheet', href: appCss },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
  notFoundComponent: NotFoundScreen,
  errorComponent: RootErrorScreen,
});

function RootDocument({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          media="print"
          onLoad={(e) => {
            e.currentTarget.media = 'all';
          }}
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="antialiased selection:bg-accent selection:text-on-accent">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  return (
    <AppProvider>
      <Outlet />
    </AppProvider>
  );
}

function NotFoundScreen() {
  return (
    <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-3xl card-surface p-6 sm:p-8 space-y-4 text-center">
        <div className="text-xs font-mono text-ink-subtle">404</div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Page not found</h1>
        <p className="text-xs text-ink-muted">
          The page you requested does not exist in OpenWrt Access Manager.
        </p>
        <Link
          to="/"
          className="inline-flex items-center justify-center h-10 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover transition-colors"
        >
          Back to Overview
        </Link>
      </div>
    </div>
  );
}

function RootErrorScreen({ reset }: { reset: () => void }) {
  return (
    <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-3xl card-surface p-6 sm:p-8 space-y-4 text-center">
        <div className="text-xs font-mono text-ink-subtle">Error</div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Something went wrong</h1>
        <p className="text-xs text-ink-muted">
          An unexpected error occurred. Please try again or reload the page.
        </p>
        <div className="flex items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center h-10 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover transition-colors"
          >
            Try again
          </button>
          <Link
            to="/"
            className="inline-flex items-center justify-center h-10 px-4 rounded-xl border border-hairline-strong bg-surface text-ink text-xs font-semibold hover:bg-surface-hover transition-colors"
          >
            Back to Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
