import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title:"Resume Tailor", description:"An approval-first AI resume tailoring workspace." };
export default function RootLayout({children}:{children:React.ReactNode}) {
 return <html lang="en"><body>{children}</body></html>;
}