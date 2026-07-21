import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type PrivatePdfViewerProps = {
  originalFilename: string;
  signedUrl: string;
  onRefreshSignedUrl: () => Promise<string | null>;
};

function responseStatus(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status?: unknown }).status)
    : undefined;
}

function isExpiredLinkError(error: unknown): boolean {
  const status = responseStatus(error);
  return status === 400 || status === 403 || /unexpected server response \((400|403)\)/i.test(
    error instanceof Error ? error.message : "",
  );
}

/** Renders personal private PDFs with the same one-time expired-link recovery as official PDFs. */
export function PrivatePdfViewer({ originalFilename, signedUrl, onRefreshSignedUrl }: PrivatePdfViewerProps) {
  const pagesRef = useRef<HTMLDivElement>(null);
  const retriedRef = useRef(false);
  const [pdfUrl, setPdfUrl] = useState(signedUrl);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    retriedRef.current = false;
    setPdfError(null);
    setPdfUrl(signedUrl);
  }, [signedUrl]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: { promise: Promise<any>; destroy: () => Promise<void> } | null = null;
    const container = pagesRef.current;
    if (!container) return;
    container.replaceChildren();

    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
        loadingTask = pdfjs.getDocument({ url: pdfUrl });
        const pdf = await loadingTask.promise;
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          const width = Math.min(900, Math.max(360, container.clientWidth - 40));
          const viewport = page.getViewport({ scale: width / base.width });
          const canvas = document.createElement("canvas");
          canvas.className = "mx-auto mb-5 block bg-white shadow-md";
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          canvas.style.width = `${Math.ceil(viewport.width)}px`;
          canvas.style.height = `${Math.ceil(viewport.height)}px`;
          container.appendChild(canvas);
          await page.render({ canvas, viewport }).promise;
        }
      } catch (error) {
        if (cancelled) return;
        const expired = isExpiredLinkError(error);
        if (expired && !retriedRef.current) {
          retriedRef.current = true;
          console.warn("[private-pdf] signed_url_expired; requesting one fresh URL", { viewer: "personal" });
          try {
            const freshUrl = await onRefreshSignedUrl();
            if (!cancelled && freshUrl) {
              setPdfUrl(freshUrl);
              return;
            }
          } catch (refreshError) {
            console.warn("[private-pdf] signed_url_refresh_failed", {
              viewer: "personal",
              reason: responseStatus(refreshError) === 401 || responseStatus(refreshError) === 403 ? "access_denied" : "request_failed",
            });
          }
        }
        console.warn("[private-pdf] render_failed", { viewer: "personal", reason: expired ? "expired_or_rejected_url" : "render_failed" });
        setPdfError(expired
          ? "This private PDF link expired or was rejected. Refresh the PDF to request a new secure link."
          : "This PDF could not be rendered. Your access is unchanged; try refreshing the PDF.");
      }
    })();

    return () => {
      cancelled = true;
      void loadingTask?.destroy().catch(() => undefined);
    };
  }, [onRefreshSignedUrl, pdfUrl]);

  async function refreshPdf() {
    setPdfError(null);
    try {
      const freshUrl = await onRefreshSignedUrl();
      if (!freshUrl) throw new Error("No signed URL returned");
      retriedRef.current = true;
      setPdfUrl(freshUrl);
    } catch (error) {
      console.warn("[private-pdf] manual_refresh_failed", { viewer: "personal", reason: responseStatus(error) === 401 || responseStatus(error) === 403 ? "access_denied" : "request_failed" });
      setPdfError("Could not refresh this private PDF. Check that you still have access and try again.");
    }
  }

  return <div className="h-full overflow-y-auto p-4" aria-label={originalFilename}>
    {pdfError && <div className="mb-4 flex items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-3"><p className="text-sm text-muted-foreground">{pdfError}</p><Button size="sm" variant="outline" onClick={() => void refreshPdf()}>Refresh PDF</Button></div>}
    <div ref={pagesRef} />
  </div>;
}
