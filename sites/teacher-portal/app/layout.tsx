import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Question Studio | Teacher Workspace",
  description: "Create and review source-backed question drafts.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
