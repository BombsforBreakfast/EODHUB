"use client";

import { useAuth } from "../lib/auth/AuthProvider";
import { isProposalReviewer } from "../lib/auth/proposalReviewer";

export default function ProposalReviewerBanner() {
  const { user } = useAuth();
  if (!isProposalReviewer(user)) return null;

  return (
    <p className="border-b border-current/15 px-4 py-2 text-center text-sm">
      Proposal review · Read-only access
    </p>
  );
}
