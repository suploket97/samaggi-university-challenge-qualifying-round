import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Thai, Outfit, Poppins } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// Headers, titles, scores and timers (poster theme).
const poppins = Poppins({ weight: ["500", "600", "700"], subsets: ["latin"], variable: "--font-poppins", display: "swap" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });
// Thai questions and answers: a modern loopless sans-serif. Only downloaded when Thai text appears.
const thai = Noto_Sans_Thai({ subsets: ["thai"], variable: "--font-thai", display: "swap" });

export const metadata: Metadata = {
  title: "Samaggi University Challenge – Qualifying Round",
  description: "Samaggi University Challenge qualifying round: live quiz with projector stage, host console and phone controllers.",
};

export const viewport: Viewport = {
  themeColor: "#0b2d4a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${outfit.variable} ${thai.variable} ${poppins.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
