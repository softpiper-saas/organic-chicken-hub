import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Old blog addresses, replaced when the articles were rewritten.
  async redirects() {
    return [
      [
        "antibiotic-resistance-in-bangladesh-why-switching-to-organic-chicken-matters",
        "antibiotic-resistance-in-bangladesh-what-chicken-buyers-should-know",
      ],
      [
        "top-benefits-of-eating-organic-chicken-in-bangladesh",
        "organic-chicken-in-bangladesh-what-the-label-can-and-cannot-tell-you",
      ],
      [
        "current-organic-chicken-prices-in-dhaka-a-2026-guide",
        "how-to-compare-organic-chicken-prices-in-dhaka",
      ],
      [
        "health-risks-of-antibiotics-in-broiler-chicken-and-safer-organic-alternatives-in-bangladesh",
        "handling-chicken-safely-at-home-broiler-deshi-or-organic",
      ],
      [
        "top-organic-chicken-providers-in-bangladesh-where-to-buy-in-2026",
        "buying-organic-chicken-in-bangladesh-questions-to-ask-a-seller",
      ],
    ].map(([from, to]) => ({
      source: `/blog/${from}`,
      destination: `/blog/${to}`,
      permanent: true,
    }));
  },
};

export default nextConfig;
