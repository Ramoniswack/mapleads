import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "mapleads — business leads from OpenStreetMap",
  description:
    "Find every cafe, hotel, dentist or travel agency in a city with phone numbers, websites and emails. Filter for businesses without a website and export to Excel. Free, no sign-up, no scraping.",
  applicationName: "mapleads",
  keywords: [
    "lead generation",
    "google maps scraper alternative",
    "business leads",
    "businesses without website",
    "OpenStreetMap",
    "Overpass",
    "Nepal",
    "export to csv",
  ],
  openGraph: {
    title: "mapleads — business leads from OpenStreetMap",
    description: "Every business in a city with phone, website and email. Find the ones without a website. Export to Excel.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f9fc" },
    { media: "(prefers-color-scheme: dark)", color: "#0e111a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="h-full overflow-hidden">
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
