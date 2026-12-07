export const siteName = "Organic Foods Hub BD";

// Netlify sets URL to the site's primary address, so adding a custom domain needs no code change.
export const siteUrl = (
  process.env.SITE_URL ||
  process.env.URL ||
  "https://organicfoodshub.netlify.app"
).replace(/\/$/, "");
