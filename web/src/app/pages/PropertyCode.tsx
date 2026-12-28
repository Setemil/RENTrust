import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { ApiError, api } from "../api";
import { useAuth } from "../auth";
import { Empty, Loading, Page } from "../ui";

// Where a property's QR code leads (rentrust.ng/p/RT-XXXX-XXXX, sent here by main.tsx). The app
// frame has already signed the visitor in, since the marketplace is never public.
export default function PropertyCode() {
  const { code = "" } = useParams();
  const { token } = useAuth();
  const [listingId, setListingId] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!token) return;
    api<{ listingId: string }>(`/listings/by-code/${encodeURIComponent(code)}`, { token })
      .then((r) => setListingId(r.listingId))
      .catch((err) => setProblem(err instanceof ApiError ? err.message : "Something went wrong. Try again."));
  }, [code, token]);

  if (listingId) return <Navigate to={`/app/listings/${listingId}`} replace />;
  if (problem) {
    return (
      <Page title={code.toUpperCase()}>
        <Empty title={problem} action={<Link to="/app/listings">Browse the marketplace</Link>}>
          Check the code on the sign. Only properties listed on RENTrust right now can be opened.
        </Empty>
      </Page>
    );
  }
  return <Loading rows={3} label="Opening the listing" />;
}
