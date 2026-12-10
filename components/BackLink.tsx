"use client";

import { useRouter } from "next/navigation";

/**
 * Back means "where I just was", not a fixed list page. A detail page can be
 * reached from Home, a listing, or Join, so a hard-coded href always strands
 * the visitor somewhere they did not intend. History back covers in-app
 * navigation; the fallback is only for direct arrivals (shared links), where
 * there is nowhere in the app to go back to.
 */
export function BackLink({
  label = "Back",
  fallbackHref = "/",
}: {
  label?: string;
  fallbackHref?: string;
}) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => {
        if (window.history.length > 1) {
          router.back();
        } else {
          router.push(fallbackHref);
        }
      }}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--ink-3)] transition hover:text-[var(--pitch)]"
    >
      <span aria-hidden>←</span> {label}
    </button>
  );
}
