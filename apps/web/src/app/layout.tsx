import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import { DEFAULT_THEME_MODE, THEME_STORAGE_KEY } from "@/config/theme.config";
import { BRAND_ASSETS } from "@/config/brand.config";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});var m=(t==='light'||t==='dark')?t:${JSON.stringify(DEFAULT_THEME_MODE)};if(m==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export const metadata: Metadata = {
  title: "GitUni — Understand your codebase architecture in seconds",
  description:
    "Analyze Next.js and TypeScript GitHub repositories with deterministic static metrics, attributed dependency graphs, and architecture diagrams.",
  icons: {
    icon: [
      { url: BRAND_ASSETS.lightLogo, media: "(prefers-color-scheme: light)" },
      { url: BRAND_ASSETS.darkLogo, media: "(prefers-color-scheme: dark)" },
    ],
    shortcut: BRAND_ASSETS.lightLogo,
    apple: BRAND_ASSETS.lightLogo,
  },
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
      className={`${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-surface text-on-surface font-body antialiased"
      >
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
