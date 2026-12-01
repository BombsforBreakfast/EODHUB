import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "./lib/ThemeContext";
import QueryProvider from "./providers/QueryProvider";
import { AuthProvider } from "./lib/auth/AuthProvider";
import SessionGuard from "./components/SessionGuard";
import AnalyticsTracker from "./components/AnalyticsTracker";
import ReferralCaptureTracker from "./components/ReferralCaptureTracker";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { MemorialNavModalProvider } from "./components/memorial/MemorialNavModalProvider";
import BugReportGate from "./components/BugReportGate";
import NativeShellBridge from "./components/NativeShellBridge";
import { OnlinePresenceProvider } from "./components/OnlinePresenceProvider";
import { ChatroomSheetProvider } from "./components/ChatroomSheetContext";
import ChatroomPeekSheetHost from "./components/ChatroomPeekSheetHost";
import { ToastProvider } from "./components/toast/ToastProvider";
import { ConfirmProvider } from "./components/confirm/ConfirmProvider";
import { HubSupportProvider } from "./components/support/HubSupportProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "EOD Hub",
  description: "The community platform for EOD professionals",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "EOD Hub",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Required on notched iOS/Android devices so env(safe-area-inset-*) is non-zero.
  viewportFit: "cover",
  // Shrink the layout viewport when the mobile keyboard opens so inputs stay visible.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const showVercelAnalytics = process.env.NODE_ENV === "production";
  // Browser extensions can add body attributes before hydration. Keep this
  // escape hatch on the body only so nested UI mismatches still surface.
  return (
    <html lang="en" data-theme="dark">
      <body
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
        data-dark="true"
      >
        <ThemeProvider>
          <QueryProvider>
          <AuthProvider>
          <ToastProvider>
          <ConfirmProvider>
          <HubSupportProvider>
          <MemorialNavModalProvider>
            <OnlinePresenceProvider>
              <ChatroomSheetProvider>
              <SessionGuard />
              <NativeShellBridge />
              <BugReportGate />
              <AnalyticsTracker />
              <ReferralCaptureTracker />
              <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                  // Security Enhancement: sanitize JSON output by replacing '<' to prevent XSS via </script> injection
                  __html: JSON.stringify({
                    "@context": "https://schema.org",
                    "@graph": [
                      {
                        "@type": "Organization",
                        "@id": "https://www.eod-hub.com/#organization",
                        name: "EOD Hub",
                        url: "https://www.eod-hub.com",
                        description:
                          "A professional network, job board, and community platform for the Explosive Ordnance Disposal (EOD) community.",
                        sameAs: [
                          "https://www.facebook.com/EODHUB",
                          "https://www.tiktok.com/@eodhub",
                        ],
                      },
                      {
                        "@type": "WebSite",
                        "@id": "https://www.eod-hub.com/#website",
                        url: "https://www.eod-hub.com",
                        name: "EOD Hub",
                        description:
                          "EOD Hub is a professional network and community platform for active duty technicians, veterans, and industry professionals in the Explosive Ordnance Disposal community.",
                        publisher: {
                          "@id": "https://www.eod-hub.com/#organization",
                        },
                        potentialAction: {
                          "@type": "SearchAction",
                          target: "https://www.eod-hub.com/units?q={search_term_string}",
                          "query-input": "required name=search_term_string",
                        },
                      },
                    ],
                  }).replace(/</g, "\\u003c"),
                }}
              />
              {children}
              <ChatroomPeekSheetHost />
              <footer
                aria-label="Site footer"
                style={{
                  fontSize: 12,
                  color: "var(--foreground)",
                  opacity: 0.62,
                  textAlign: "center",
                  padding: "18px 16px 20px",
                  borderTop: "1px solid rgba(128, 128, 128, 0.18)",
                  marginTop: 24,
                }}
              >
                © EOD Hub — A professional network for the Explosive Ordnance Disposal community
              </footer>
              {showVercelAnalytics ? (
                <>
                  <Analytics />
                  <SpeedInsights />
                </>
              ) : null}
              </ChatroomSheetProvider>
            </OnlinePresenceProvider>
          </MemorialNavModalProvider>
          </HubSupportProvider>
          </ConfirmProvider>
          </ToastProvider>
          </AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
