import type { Metadata, Viewport } from "next";
import { Cairo, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const cairo = Cairo({
  variable: "--font-cairo",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "TriqRadar — Road Safety & Radar Intelligence · Morocco",
  description:
    "Inspect any Moroccan route before driving with OSRM Route X-Ray, 200m Haversine filtering, live community alerts, and audio Co-Pilot guidance.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#09090B",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} ${cairo.variable} dark h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="h-full bg-[#09090B] text-zinc-100 overflow-hidden selection:bg-blue-500/25 selection:text-zinc-100"
      >
        {children}
      </body>
    </html>
  );
}
