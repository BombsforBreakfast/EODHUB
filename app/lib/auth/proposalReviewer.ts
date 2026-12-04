type ProposalIdentity = { app_metadata?: Record<string, unknown> };

export function isProposalReviewer(identity: ProposalIdentity | null | undefined): boolean {
  return identity?.app_metadata?.eod_proposal_reviewer === true;
}

// These are the read endpoints used while browsing the Hub. Every other
// endpoint requires member access, including GET routes that change state.
const BROWSE_ENDPOINTS = new Set([
  "/api/account",
  "/api/account/hub-profile",
  "/api/arcade/access",
  "/api/auth/session-check",
  "/api/billing/entitlements",
  "/api/business-org-pages",
  "/api/business-org-pages/products",
  "/api/chatroom/messages",
  "/api/chatroom/peek",
  "/api/circuit",
  "/api/commerce/products",
  "/api/commerce/sources",
  "/api/giphy",
  "/api/hub-support/options",
  "/api/hub-support/progress",
  "/api/hub-support/status",
  "/api/maintenance/status",
  "/api/me/is-founder",
  "/api/profile-connections",
  "/api/public-signup-count",
  "/api/rentals/photo",
  "/api/rentals/service-rating",
  "/api/sidebar/conversations",
  "/api/ticketing/flyer",
  "/api/units",
  "/api/units/pending-summary",
  "/api/user-blocks",
]);

export function proposalCanBrowseApi(pathname: string, method: string): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  return BROWSE_ENDPOINTS.has(pathname)
    || /^\/api\/business-org-pages\/by-auth-user\/[^/]+$/.test(pathname)
    || /^\/api\/circuit\/[^/]+\/engage$/.test(pathname)
    || /^\/api\/units\/[^/]+(?:\/(?:events|members|posts(?:\/[^/]+\/comments)?))?$/.test(pathname);
}
