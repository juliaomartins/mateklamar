import type { Metadata, Viewport } from "next";
import {
  Atkinson_Hyperlegible_Mono,
  Atkinson_Hyperlegible_Next,
  Imbue,
} from "next/font/google";
import { copy } from "@/lib/content/copy";
import { color } from "@/lib/design/tokens";
import "./globals.css";

/*
 * The next/font compiler accepts only explicitly written literals in loader
 * options, so `variable` and `fallback` cannot reference `font` from
 * `@/lib/design/tokens`. They are copied here, and `app/layout.test.tsx`
 * asserts that each literal equals its token.
 */

/** Display face: wordmark and section display headings only. */
const displayFont = Imbue({
  subsets: ["latin"],
  display: "swap",
  axes: ["opsz"],
  variable: "--font-imbue",
  fallback: ["Didot", "Bodoni MT", "Georgia", "Times New Roman", "serif"],
});

/** Body face: scenario text, questions, answers, and controls. */
const bodyFont = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-atkinson-next",
  fallback: [
    "Atkinson Hyperlegible",
    "system-ui",
    "Segoe UI",
    "Roboto",
    "Helvetica Neue",
    "Arial",
    "sans-serif",
  ],
});

/** Utility face: progress and RULE numerals only. */
const utilityFont = Atkinson_Hyperlegible_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-atkinson-mono",
  fallback: [
    "ui-monospace",
    "SFMono-Regular",
    "Menlo",
    "Consolas",
    "Liberation Mono",
    "monospace",
  ],
});

export const metadata: Metadata = {
  title: copy.wordmark,
  description: `${copy.wordmark}: ${copy.tagline} ${copy.supporting}`,
};

export const viewport: Viewport = {
  themeColor: color.abyss,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${displayFont.variable} ${bodyFont.variable} ${utilityFont.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
