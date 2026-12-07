function decodeBasicCredentials(authHeader: string) {
  const encoded = authHeader.replace(/^Basic\s+/i, "");
  try {
    const decoded = atob(encoded);
    const separatorIndex = decoded.indexOf(":");
    if (separatorIndex === -1) return null;

    return {
      username: decoded.slice(0, separatorIndex),
      password: decoded.slice(separatorIndex + 1),
    };
  } catch {
    return null;
  }
}

function hasValidBearer(authHeader: string | null) {
  const adminSecret = process.env.ADMIN_SECRET;
  return Boolean(adminSecret) && authHeader === `Bearer ${adminSecret}`;
}

function hasValidBasic(authHeader: string | null) {
  const adminUsername = process.env.ADMIN_USERNAME;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminUsername || !adminPassword || !authHeader?.startsWith("Basic ")) {
    return false;
  }

  const credentials = decodeBasicCredentials(authHeader);
  return credentials?.username === adminUsername && credentials.password === adminPassword;
}

function hasAdminCredentials() {
  return Boolean(
    process.env.ADMIN_SECRET ||
    (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD)
  );
}

function unauthorized(message = "Authentication required") {
  return new Response(message, {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Organic Foods Hub Admin"',
    },
  });
}

// Browsers attach saved Basic credentials to requests started by other sites.
// Requiring a JSON content type forces a CORS preflight, which this app never allows.
function rejectCrossSiteWrite(request: Request) {
  if (request.method === "GET" || request.method === "HEAD") return null;

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return new Response("Cross-site requests are not allowed", { status: 403 });
  }

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return new Response("Content-Type must be application/json", { status: 415 });
  }

  return null;
}

/** Returns a rejection response, or null when the request may proceed. */
export function rejectUnauthorizedAdmin(request: Request): Response | null {
  const authHeader = request.headers.get("authorization");

  // Browsers never send bearer tokens on their own, so scripts and cron jobs skip the CSRF check.
  if (hasValidBearer(authHeader)) return null;

  if (!hasAdminCredentials()) {
    if (process.env.NODE_ENV !== "development") {
      return unauthorized("Admin credentials are not configured");
    }
  } else if (!hasValidBasic(authHeader)) {
    return unauthorized();
  }

  return rejectCrossSiteWrite(request);
}

/** Enforces admin access inside a route, so protection does not depend on the proxy alone. */
export function withAdmin(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => rejectUnauthorizedAdmin(request) ?? handler(request);
}
