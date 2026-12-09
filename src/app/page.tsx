import { CostCalculator } from "@/components/cost-calculator";
import { ProductList } from "@/components/product-list";
import { Button } from "@/components/ui/button";
import { siteName, siteUrl } from "@/lib/site";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Home() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteName,
    url: siteUrl,
    description: 'Compare protein food prices from online sellers in Bangladesh.',
  };

  return (
    <div className="min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* Hero Section */}
      <section className="bg-gradient-to-b from-green-50 to-white py-12 px-4">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-6 text-center lg:text-left">
            <h1 className="text-4xl md:text-6xl font-bold tracking-tight text-green-900">
              Compare Organic Food Prices in Bangladesh
            </h1>
            <p className="text-xl text-muted-foreground">
              See chicken, eggs, fish, dal, and more from online sellers side by side. You order directly from the seller.
            </p>
            <div className="flex flex-col sm:flex-row justify-center lg:justify-start gap-4">
              <Button className="bg-green-600 hover:bg-green-700 text-lg px-8 py-6" asChild>
                <Link href="/protein-budget-planner">Plan Protein Budget</Link>
              </Button>
              <Button variant="outline" className="text-lg px-8 py-6" asChild>
                <Link href="#products">Browse Products</Link>
              </Button>
            </div>
          </div>
          
          <div className="w-full">
            <CostCalculator />
          </div>
        </div>
      </section>

      {/* Product List Section */}
      <section id="products" className="scroll-mt-16 py-8 px-4 bg-gray-50">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold mb-2">Compare Prices by Seller</h2>
            <p className="text-muted-foreground">
              Collected from seller websites. &quot;Vendor claims organic&quot; is the seller&apos;s own claim; we do not verify it. Confirm the price before you order.
            </p>
          </div>
          <ProductList />
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-gray-900 text-white py-12 px-4">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h3 className="text-xl font-bold mb-4">Organic Foods Hub BD</h3>
            <p className="text-gray-400">
              We compare prices and link to sellers. We do not sell or deliver food.
            </p>
          </div>
          <div>
            <h3 className="text-xl font-bold mb-4">Quick Links</h3>
            <ul className="space-y-2 text-gray-400">
              <li><Link href="/" className="hover:text-white">Home</Link></li>
              <li><Link href="/blog" className="hover:text-white">Blog</Link></li>
              <li><Link href="/protein-budget-planner" className="hover:text-white">Protein Planner</Link></li>
            </ul>
          </div>
        </div>
        <div className="max-w-6xl mx-auto mt-12 pt-8 border-t border-gray-800 text-center text-gray-500">
          <p>&copy; 2026 Organic Foods Hub BD. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
