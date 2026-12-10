import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Plans for the Stuck Invoice Assistant: Starter, Growth and Enterprise, billed in USD or EUR. 14 days free.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
