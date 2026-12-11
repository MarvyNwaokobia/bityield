import type { Metadata } from "next";
import { Inter, Space_Grotesk, JetBrains_Mono } from "next/font/google";
import { WalletProvider } from "@/lib/stacks/wallet";
import { ReferralCapture } from "./components/ReferralCapture";
import "./globals.css";
import { ZEST_V2_OPEN } from "@/lib/strategies";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const spaceGrotesk = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin"] });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "BitYield: Hold Bitcoin. Earn Bitcoin.",
  description: `A simple front door to Bitcoin yield on Stacks. Non-custodial, zero gas fees, and sBTC is the only token you need.${
    ZEST_V2_OPEN ? "" : " Deposits are paused while yield routes are updated."
  }`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} antialiased`}
    >
      <body className="font-sans">
        <ReferralCapture />
        <WalletProvider>{children}</WalletProvider>
      </body>
    </html>
  );
}
