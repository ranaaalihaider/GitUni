import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Instrument_Sans, Jost, Source_Code_Pro } from "next/font/google";
import "./globals.css";

const jost = Jost({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-jost",
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-instrument-sans",
  display: "swap",
});

const sourceCodePro = Source_Code_Pro({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-source-code-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: "GitUni — Understand your codebase architecture in seconds",
  description:
    "Analyze Next.js and TypeScript GitHub repositories with deterministic static metrics, attributed dependency graphs, and architecture diagrams.",
};

export interface RootLayoutProps {
  readonly children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${jost.variable} ${instrumentSans.variable} ${sourceCodePro.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-surface text-on-surface font-body antialiased"
      >
        {children}
      </body>
    </html>
  );
}
