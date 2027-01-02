import { useEffect } from "react";

/** Context-first tab title; the in-app app bar stays "InQRess". */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} – InQRess` : "InQRess";
  }, [title]);
}
