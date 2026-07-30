import type { Metadata, Viewport } from "next";
import { Orbitron, Press_Start_2P, Rajdhani } from "next/font/google";
import "./globals.css";

const orbitron = Orbitron({
  variable: "--font-orbitron",
  subsets: ["latin"],
  display: "swap",
});

const pressStart = Press_Start_2P({
  variable: "--font-press-start",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const rajdhani = Rajdhani({
  variable: "--font-rajdhani",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Neon Grid Arcade",
    template: "%s — Neon Grid Arcade",
  },
  description:
    "A synthwave arcade of browser games — built with Next.js, TypeScript and a lot of neon.",
  openGraph: {
    title: "Neon Grid Arcade",
    description:
      "A synthwave arcade of browser games — built with Next.js, TypeScript and a lot of neon.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#07030f",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${orbitron.variable} ${pressStart.variable} ${rajdhani.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
