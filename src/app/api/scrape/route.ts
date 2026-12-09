import { after, NextResponse } from "next/server";
import { withAdmin } from "@/lib/admin-auth";
import { scrapeNextScheduledSource, scrapeProducts } from "@/lib/scraper";

export const POST = withAdmin(async (req) => {
  try {
    let body: { sourceId?: string; productId?: string; scheduled?: boolean } = {};

    try {
      body = await req.json();
    } catch {
      body = {};
    }

    if (body.scheduled) {
      after(() =>
        scrapeNextScheduledSource().catch((error) => console.error("Scheduled scrape failed:", error))
      );
      return NextResponse.json({ success: true }, { status: 202 });
    }

    const results = await scrapeProducts({
      sourceId: body.sourceId,
      productId: body.productId,
    });

    if (results.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "No products were scraped. Check the source URL, page type, or vendor access rules.",
          data: [],
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true, data: results });
  } catch (error) {
    console.error("Scraping failed:", error);
    return NextResponse.json({ error: "Scraping failed" }, { status: 500 });
  }
});
