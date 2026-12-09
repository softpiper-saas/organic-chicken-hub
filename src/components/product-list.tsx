"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ProductImage } from "@/components/product-image";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LayoutGrid, List } from "lucide-react";
import { bestValueIds, compareByPrice } from "@/lib/product-pricing";

type Product = {
  id: string;
  name: string;
  description: string | null;
  vendor: string;
  price: number;
  category: string | null;
  foodType: string | null;
  packageSize: number | null;
  packageUnit: string | null;
  normalizedPricePerKg: number | null;
  normalizedPricePerUnit: number | null;
  imageUrl: string | null;
  url: string;
  isOrganic: boolean;
  inStock: boolean | null;
  lastScrapedAt: string | null;
};

type ProductCategory = {
  id: string;
  name: string;
  slug: string;
};

type SortOption = "price-asc" | "price-desc" | "name";
type ViewMode = "grid" | "table";
type CategoryFilter = "all" | string;

export function ProductList() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<SortOption>("price-asc");
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");

  useEffect(() => {
    async function fetchProducts() {
      try {
        const res = await fetch("/api/products");
        if (res.ok) {
          const data = await res.json();
          setProducts(data);
        }
        const categoryRes = await fetch("/api/categories");
        if (categoryRes.ok) {
          setCategories(await categoryRes.json());
        }
      } catch (error) {
        console.error("Failed to fetch products", error);
      } finally {
        setLoading(false);
      }
    }

    fetchProducts();
  }, []);

  const productCategories = Array.from(
    new Set(products.map((product) => product.category).filter(Boolean))
  ) as string[];
  const categoryOptions = categories.length > 0
    ? categories.map((category) => category.slug)
    : productCategories;

  const filteredProducts = products.filter((product) =>
    categoryFilter === "all" ? true : product.category === categoryFilter
  );

  const sortedProducts = [...filteredProducts].sort((a, b) => {
    if (sortBy === "price-asc") return compareByPrice(a, b);
    if (sortBy === "price-desc") return compareByPrice(a, b, -1);
    if (sortBy === "name") return a.name.localeCompare(b.name);
    return 0;
  });

  const bestValueProductIds = bestValueIds(products.filter((product) => product.isOrganic));

  if (loading) {
    return <div className="text-center py-10">Loading products...</div>;
  }

  if (products.length === 0) {
    return (
      <div className="text-center py-10">
        <p className="text-muted-foreground">No products found yet. Please check back soon.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-muted/30 p-4 rounded-lg">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Category:</span>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {categoryOptions.map((category) => (
                  <SelectItem key={category} value={category}>
                    {categoryLabel(category)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
          <span className="text-sm font-medium">Sort by:</span>
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="price-asc">Price: Low to High</SelectItem>
              <SelectItem value="price-desc">Price: High to Low</SelectItem>
              <SelectItem value="name">Name</SelectItem>
            </SelectContent>
          </Select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={viewMode === "grid" ? "default" : "outline"}
            size="icon"
            onClick={() => setViewMode("grid")}
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>
          <Button
            variant={viewMode === "table" ? "default" : "outline"}
            size="icon"
            onClick={() => setViewMode("table")}
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Grid View */}
      {viewMode === "grid" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedProducts.map((product) => (
            <Card key={product.id} className={`overflow-hidden hover:shadow-lg transition-shadow flex flex-col ${bestValueProductIds.has(product.id) ? 'ring-2 ring-primary' : ''}`}>
              <div className="relative h-48 w-full shrink-0">
                <ProductImage src={product.imageUrl} alt={product.name} />
                <div className="absolute top-2 right-2 flex flex-col gap-2 items-end">
                    {product.isOrganic && (
                    <Badge className="bg-green-600 hover:bg-green-700">Vendor claims organic</Badge>
                    )}
                    {product.category && (
                        <Badge variant="secondary">{categoryLabel(product.category)}</Badge>
                    )}
                    {bestValueProductIds.has(product.id) && (
                        <Badge className="bg-yellow-500 hover:bg-yellow-600 text-black">Best Value</Badge>
                    )}
                </div>
              </div>
              <CardHeader>
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-sm text-muted-foreground">{product.vendor}</p>
                    <CardTitle className="text-lg line-clamp-2">{product.name}</CardTitle>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex-grow">
                <p className="text-2xl font-bold text-primary">{packagePriceLabel(product)}</p>
                <p className="mb-2 text-sm text-muted-foreground">{comparisonPriceLabel(product)}</p>
                <PriceCheckedDate value={product.lastScrapedAt} />
                {product.description && (
                  <p className="text-sm text-muted-foreground line-clamp-3">{product.description}</p>
                )}
              </CardContent>
              <CardFooter className="mt-auto">
                <Button className="w-full" asChild>
                  <a href={product.url} target="_blank" rel="noopener noreferrer">Buy Now</a>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {/* Table View */}
      {viewMode === "table" && (
        <div className="border rounded-md overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[100px]">Image</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Price</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedProducts.map((product) => (
                <TableRow key={product.id} className={bestValueProductIds.has(product.id) ? "bg-muted/50" : ""}>
                  <TableCell>
                    <div className="relative h-16 w-16 rounded overflow-hidden">
                        <ProductImage src={product.imageUrl} alt={product.name} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{product.name}</div>
                    {product.category && <Badge variant="secondary" className="mr-2 mt-1">{categoryLabel(product.category)}</Badge>}
                    {product.isOrganic && <Badge variant="outline" className="text-green-600 border-green-600 mt-1">Vendor claims organic</Badge>}
                    {bestValueProductIds.has(product.id) && <Badge variant="secondary" className="ml-2 bg-yellow-100 text-yellow-800 hover:bg-yellow-200">Best Value</Badge>}
                    {product.description && <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{product.description}</p>}
                  </TableCell>
                  <TableCell>{product.vendor}</TableCell>
                  <TableCell>
                    <p className="font-bold text-lg">{packagePriceLabel(product)}</p>
                    <p className="text-xs text-muted-foreground">{comparisonPriceLabel(product)}</p>
                    <PriceCheckedDate value={product.lastScrapedAt} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" asChild>
                      <a href={product.url} target="_blank" rel="noopener noreferrer">Buy</a>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

const STALE_PRICE_DAYS = 14;

function PriceCheckedDate({ value }: { value: string | null }) {
  // Read once per mount so rendering stays pure.
  const [now] = useState(() => Date.now());
  if (!value) return null;

  const checkedAt = new Date(value);
  const isStale = now - checkedAt.getTime() > STALE_PRICE_DAYS * 24 * 60 * 60 * 1000;
  const label = checkedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <p className={isStale ? "mb-2 text-xs text-amber-700" : "mb-2 text-xs text-muted-foreground"}>
      Checked {label}{isStale && " (may be outdated)"}
    </p>
  );
}

function packageUnitLabel(unit: string) {
  if (unit === "pc") return "pc";
  return unit;
}

function packageLabel(product: Product) {
  if (!product.packageSize || !product.packageUnit) return null;
  return `${product.packageSize} ${packageUnitLabel(product.packageUnit)}`;
}

function packagePriceLabel(product: Product) {
  const productPackage = packageLabel(product);
  return productPackage ? `${product.price} Tk / ${productPackage}` : `${product.price} Tk`;
}

function comparisonPriceLabel(product: Product) {
  if (product.normalizedPricePerKg) return `${product.normalizedPricePerKg} Tk/kg`;
  if (product.normalizedPricePerUnit) return `${product.normalizedPricePerUnit} Tk/pc`;
  return "Package price";
}

function categoryLabel(category: string) {
  return category.charAt(0).toUpperCase() + category.slice(1);
}
