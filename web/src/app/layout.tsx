import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NoticeSaathi",
  description:
    "Decode GST notices, shop licence letters, and electricity bills in Hindi or English.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full overflow-x-hidden bg-[#121214] font-sans text-zinc-100">
        {children}
      </body>
    </html>
  );
}
