import type { Metadata } from "next";
import "./globals.css";
import PageViewTracker from "@/components/track/PageViewTracker";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.verifika2.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Portal inmobiliario y seguridad jurídica — Verifika2",
    template: "%s — Verifika2",
  },
  description:
    "Casas en venta y alquiler. Cada anuncio enseña qué está comprobado y qué falta: encargo, nota simple, cargas y certificado energético.",
  applicationName: "Verifika2",
  icons: [{ rel: "icon", url: "/favicon.ico" }],
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "Verifika2",
    title: "Portal inmobiliario y seguridad jurídica — Verifika2",
    description:
      "Cada anuncio enseña qué está comprobado y qué falta, antes de que llames.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {children}
        <PageViewTracker />
      </body>
    </html>
  );
}
