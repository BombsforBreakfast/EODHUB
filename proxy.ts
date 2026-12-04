import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getRequestCountryCode, isDeniedGeoCountry } from "@/app/lib/geoAccess";
import { RENTAL_ROLE, RENTAL_PORTAL, bearerClaimsRental, rentalApiAllowed } from "@/app/lib/rentals/provider";
import { TICKETING_ROLE, TICKETING_ROOT, bearerClaimsTicketing, ticketingApiAllowed } from "@/app/lib/ticketing/access";
import { accountApiAllowed,isPortalOnlyIdentity,PORTAL_ROLE } from "@/app/lib/account/access";
import { isProposalReviewer, proposalCanBrowseApi } from "@/app/lib/auth/proposalReviewer";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Public policy and support pages must remain reachable worldwide. */
function isPublicPolicyPath(pathname: string) {
  return ["/privacy", "/terms", "/support", "/guidelines", "/account-deletion"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

/**
 * Paths that are accessible without a session.
 * Everything else redirects to /login when the user is not authenticated.
 */
function isPublicPath(pathname: string) {
  if(pathname==="/account" || pathname.startsWith("/account/"))return true;
  if (pathname === TICKETING_ROOT || pathname.startsWith(`${TICKETING_ROOT}/`)) return true;
  // Public promotion intake and voluntary contributions need no member session.
  if (pathname === "/promote" || pathname.startsWith("/promote/")) return true;
  if (pathname === "/support-the-hub" || pathname.startsWith("/support-the-hub/")) return true;
  if (isPublicPolicyPath(pathname)) return true;
  const publicRoutes = [
    "/login",
    "/reset-password",
    "/auth/callback",
    "/auth/app-callback",
    "/business-org",
    "/business-org/onboarding",
    "/email-verified",
    "/unavailable",
  ];
  return publicRoutes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Server-to-server routes that must not be geo-blocked (cron / webhooks). */
function isGeoExemptPath(pathname: string) {
  return (
    isPublicPolicyPath(pathname) ||
    pathname.startsWith("/api/cron/") ||
    pathname.startsWith("/api/stripe/") ||
    pathname.startsWith("/api/webhooks/") ||
    pathname === "/api/admin-pending-alert" ||
    pathname.startsWith("/api/import-")
  );
}

/** Supabase auth cookies — skip network auth when none are present. */
function hasSupabaseAuthCookies(request: NextRequest): boolean {
  return request.cookies.getAll().some((cookie) => cookie.name.includes("-auth-token"));
}

function tokenClaimsProposalReviewer(token: string | undefined): boolean {
  if (!token) return false;
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    return isProposalReviewer(claims);
  } catch {
    return false;
  }
}

async function isProposalApiRequest(request: NextRequest): Promise<boolean> {
  // Claims are used only to deny access. Each route still validates its own credentials.
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (tokenClaimsProposalReviewer(bearer)) return true;
  if (!supabaseUrl || !supabaseKey || !hasSupabaseAuthCookies(request)) return false;

  const client = createServerClient(supabaseUrl, supabaseKey, {
    cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
  });
  const { data } = await client.auth.getSession();
  return tokenClaimsProposalReviewer(data.session?.access_token);
}

function geoBlockResponse(request: NextRequest): NextResponse {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Not available in your region." },
      { status: 403 },
    );
  }
  const unavailable = new URL("/unavailable", request.url);
  return NextResponse.rewrite(unavailable);
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // Geo hard-block first (before auth). Fail open when country header is missing (local/dev).
  if (!isGeoExemptPath(path) && path !== "/unavailable") {
    const country = getRequestCountryCode(request.headers);
    if (isDeniedGeoCountry(country)) {
      return geoBlockResponse(request);
    }
  }

  if (path === "/promote/rentals" || path.startsWith("/promote/rentals/")) {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  // API routes handle their own auth; after geo check, pass through.
  if (path.startsWith("/api/")) {
    if (!proposalCanBrowseApi(path, request.method) && await isProposalApiRequest(request)) {
      return NextResponse.json({ error: "Proposal access is read-only." }, { status: 403 });
    }
    if (path.startsWith("/api/job-report/")) return NextResponse.next();
    const shared=process.env.NEXT_PUBLIC_SHARED_PORTAL_AUTH_ENABLED==="1" || process.env.SHARED_PORTAL_AUTH_ENABLED==="1";
    if(!accountApiAllowed(path) && !rentalApiAllowed(path,request.method) && !ticketingApiAllowed(path)){
      let role:string|undefined;
      const header=request.headers.get("authorization");
      try{if(header?.startsWith("Bearer "))role=JSON.parse(Buffer.from(header.slice(7).split(".")[1],"base64url").toString()).role;}catch{/* Deny-only hint. */}
      if(isPortalOnlyIdentity({role})&&(shared||role===PORTAL_ROLE))return NextResponse.json({error:"Hub access is required for this action."},{status:403});
      if(supabaseUrl && supabaseKey && hasSupabaseAuthCookies(request)){
        const client=createServerClient(supabaseUrl,supabaseKey,{cookies:{getAll:()=>request.cookies.getAll(),setAll:()=>{}}});
        const candidate=(await client.auth.getSession()).data.session?.user;
        if(isPortalOnlyIdentity(candidate)&&(shared||candidate?.role===PORTAL_ROLE))return NextResponse.json({error:"Hub access is required for this action."},{status:403});
      }
    }
    if (!shared && !ticketingApiAllowed(path)) {
      if (bearerClaimsTicketing(request.headers.get("authorization"))) return NextResponse.json({ error: "This account has access to ticketing only." }, { status: 403 });
      if (supabaseUrl && supabaseKey && hasSupabaseAuthCookies(request)) {
        const client = createServerClient(supabaseUrl, supabaseKey, { cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } });
        const { data } = await client.auth.getSession();
        if (data.session?.user.role === TICKETING_ROLE) return NextResponse.json({ error: "This account has access to ticketing only." }, { status: 403 });
      }
    }
    if (!shared && !rentalApiAllowed(path, request.method) && !ticketingApiAllowed(path)) {
      // Deny-only inspection. Modified/forged tokens still fail each API's
      // real authentication; this shortcut never authorizes a request.
      if (bearerClaimsRental(request.headers.get("authorization"))) {
        return NextResponse.json({ error: "This account has access to the property portal only." }, { status: 403 });
      }
      if (supabaseUrl && supabaseKey && hasSupabaseAuthCookies(request)) {
        const client = createServerClient(supabaseUrl, supabaseKey, { cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } });
        const { data } = await client.auth.getSession();
        if (data.session?.user.role === RENTAL_ROLE) return NextResponse.json({ error: "This account has access to the property portal only." }, { status: 403 });
      }
    }
    return NextResponse.next();
  }

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.next();
  }

  if (isPublicPath(path)) {
    return NextResponse.next();
  }

  if (!hasSupabaseAuthCookies(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    // If the auth check itself throws, fail open on public paths and
    // redirect to login for protected paths rather than crashing the request.
  }

  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if(isPortalOnlyIdentity(user)&&(user.role===PORTAL_ROLE || process.env.NEXT_PUBLIC_SHARED_PORTAL_AUTH_ENABLED==="1" || process.env.SHARED_PORTAL_AUTH_ENABLED==="1")) {
    if(["/onboarding","/pending","/verify-email"].includes(path))return supabaseResponse;
    return NextResponse.redirect(new URL(process.env.NEXT_PUBLIC_SHARED_PORTAL_AUTH_ENABLED==="1"||process.env.SHARED_PORTAL_AUTH_ENABLED==="1"?"/account":"/pending",request.url));
  }
  if (user.role === RENTAL_ROLE) return NextResponse.redirect(new URL(RENTAL_PORTAL, request.url));
  if (user.role === TICKETING_ROLE) return NextResponse.redirect(new URL(TICKETING_ROOT, request.url));

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/api/:path*",
    /*
     * Run on pages and API routes — skip Next internals and static assets.
     * Geo-block applies to both; API auth remains route-owned after the geo check.
     */
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?|ttf|map|txt|json|webmanifest)$).*)",
  ],
};
