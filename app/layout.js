import "./globals.css";

export const metadata = {
  title: "SolSleuth — Solana Token Due Diligence",
  description: "Evidence-linked Solana token screening with transparent SAFE, CAUTION, AVOID, and ABSTAIN outcomes.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
