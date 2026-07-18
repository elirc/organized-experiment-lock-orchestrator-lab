import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/app/providers";

export const metadata: Metadata = {
  title: "Distributed Lock Orchestrator Lab",
  description: "Mock Next.js app for learning distributed locking and concurrency control."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-body text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
