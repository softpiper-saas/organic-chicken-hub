function adminAuthorization() {
  const { ADMIN_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD } = process.env;
  if (ADMIN_SECRET) return `Bearer ${ADMIN_SECRET}`;
  if (ADMIN_USERNAME && ADMIN_PASSWORD) return `Basic ${btoa(`${ADMIN_USERNAME}:${ADMIN_PASSWORD}`)}`;
  return null;
}

// Starts one scrape and returns. The app does the work after responding, because
// scheduled functions stop after 30 seconds.
export default async function scheduledScrape() {
  const authorization = adminAuthorization();
  if (!authorization) throw new Error("Scheduled scrape needs admin credentials");

  const response = await fetch(new URL("/api/scrape", process.env.URL), {
    method: "POST",
    headers: { authorization, "content-type": "application/json" },
    body: JSON.stringify({ scheduled: true }),
  });

  if (!response.ok) throw new Error(`Scheduled scrape failed to start: ${response.status}`);
}

// Every 6 hours (UTC). Keep in step with SCHEDULE_HOURS in src/lib/scraper.ts.
export const config = { schedule: "17 */6 * * *" };
