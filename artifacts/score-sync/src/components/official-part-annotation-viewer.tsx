import { useEffect, useMemo, useRef, useState } from "react";
import {
  useCreateAnnotation,
  useAddAnnotationTargets,
  useDeleteAnnotation,
  useDeleteAnnotationTarget,
  useGetAnnotationPreferences,
  useGetAnnotationTargets,
  useListAnnotations,
  usePublishAnnotations,
  useReviewAnnotationSuggestion,
  useCreateAnnotationGlobalPlacement,
  useUpdateAnnotation,
  useUpdateAnnotationPreferences,
  type Annotation,
} from "@workspace/api-client-react";
import { Eye, Pencil, Send, Settings2, Share2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Target =
  | {
      kind: "official_part";
      id: string;
      versionNumber: number;
      originalFilename: string;
      signedUrl: string;
      pageCount: number | null;
    }
  | {
      kind: "conductor_score";
      versionNumber: number;
      originalFilename: string;
      signedUrl: string;
      pageCount: number | null;
    };

function pdfResponseStatus(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status?: unknown }).status)
    : undefined;
}
type Draft = {
  pageNumber: number;
  x: number;
  y: number;
  type: "text" | "symbol";
  value: string;
  measureNumber: string;
  color: string;
  id?: string;
};
type VisibilityFilters = {
  myPersonal: boolean;
  myShared: boolean;
  directorShared: boolean;
  leaderShared: boolean;
  otherPersonal: boolean;
};
const PERSONAL_COLORS = [
  "#7c3aed",
  "#c2410c",
  "#a16207",
  "#be185d",
  "#0e7490",
  "#a21caf",
  "#9a3412",
];
const SYMBOLS = ["●", "▲", "★", "!", "?", "↗", "↘"];
const DIRECTOR_SHARED_COLOR = "#2563eb";
const SECTION_LEADER_SHARED_COLOR = "#16a34a";
const defaultFilters: VisibilityFilters = {
  myPersonal: true,
  myShared: true,
  directorShared: true,
  leaderShared: true,
  otherPersonal: false,
};
const PAIRED_SHARED_COLORS: Record<string, string> = {
  "#7c3aed": "#5b21b6",
  "#c2410c": "#7c2d12",
  "#a16207": "#713f12",
  "#be185d": "#831843",
  "#0e7490": "#164e63",
  "#a21caf": "#86198f",
  "#9a3412": "#7c2d12",
};
const NORMALIZED_PERSONAL_COLORS: Record<string, string> = {
  "#1d4ed8": "#7c3aed",
  "#6d28d9": "#7c3aed",
  "#fecaca": "#c2410c",
  "#fed7aa": "#c2410c",
  "#fde68a": "#a16207",
  "#bbf7d0": "#0e7490",
  "#bfdbfe": "#7c3aed",
  "#ddd6fe": "#7c3aed",
  "#fbcfe8": "#be185d",
};
const OTHER_PERSONAL_COLOR = "#52525b";
const PENDING_SUGGESTION_COLOR = "#b45309";

export function OfficialPartAnnotationViewer({
  pieceId,
  target,
  userId,
  isDirector,
  isSectionLeader,
  assignedPartId,
  shareableParts,
  onRefreshSignedUrl,
}: {
  pieceId: string;
  target: Target;
  userId?: string;
  isDirector: boolean;
  isSectionLeader: boolean;
  assignedPartId?: string;
  shareableParts: Array<{ id: string; instrument: string; subtypeLabel?: string | null; partLabel: string }>;
  onRefreshSignedUrl: () => Promise<string | null>;
}) {
  const pagesRef = useRef<HTMLDivElement>(null);
  const signedUrlRetryRef = useRef(0);
  const isPart = target.kind === "official_part";
  const canPersonal =
    isDirector || (isPart && (isSectionLeader || assignedPartId === target.id));
  const canShared = isDirector || (isPart && isSectionLeader);
  const canSuggest = !isDirector && !isSectionLeader && isPart && assignedPartId === target.id;
  const [interactionMode, setInteractionMode] = useState<"view" | "annotate">(
    "view",
  );
  const [newVisibility, setNewVisibility] = useState<"personal" | "shared" | "suggested">(
    isDirector ? "shared" : "personal",
  );
  const [filters, setFilters] = useState<VisibilityFilters>(defaultFilters);
  const [annotationSearch, setAnnotationSearch] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [renderKey, setRenderKey] = useState(0);
  const [preferredColor, setPreferredColor] = useState("#7c3aed");
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [selectedForPublish, setSelectedForPublish] = useState<string[]>([]);
  const [unpublishId, setUnpublishId] = useState<string | null>(null);
  const [deleteAnnotationId, setDeleteAnnotationId] = useState<string | null>(null);
  const [shareAnnotationId, setShareAnnotationId] = useState<string | null>(null);
  const [selectedTargetPartIds, setSelectedTargetPartIds] = useState<string[]>([]);
  const [draftTargetPartIds, setDraftTargetPartIds] = useState<string[]>([]);
  const [emphasizedMarkerId, setEmphasizedMarkerId] = useState<string | null>(
    null,
  );
  const [emphasizedSidebarId, setEmphasizedSidebarId] = useState<string | null>(
    null,
  );
  const [placementAnnotationId, setPlacementAnnotationId] = useState<string | null>(null);
  const [globalPlacementConfirmation, setGlobalPlacementConfirmation] = useState<string | null>(null);
  const markerEmphasisTimerRef = useRef<number | null>(null);
  const sidebarEmphasisTimerRef = useRef<number | null>(null);
  const sidebarEntryRefs = useRef<Record<string, HTMLElement | null>>({});
  const [pdfUrl, setPdfUrl] = useState(target.signedUrl);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const { data: annotations = [], refetch } = useListAnnotations(pieceId);
  const { data: preferences } = useGetAnnotationPreferences();
  const createAnnotation = useCreateAnnotation();
  const updateAnnotation = useUpdateAnnotation();
  const deleteAnnotation = useDeleteAnnotation();
  const updatePreferences = useUpdateAnnotationPreferences();
  const publishAnnotations = usePublishAnnotations();
  const addAnnotationTargets = useAddAnnotationTargets();
  const deleteAnnotationTarget = useDeleteAnnotationTarget();
  const createAnnotationGlobalPlacement = useCreateAnnotationGlobalPlacement();
  const reviewAnnotationSuggestion = useReviewAnnotationSuggestion();
  const { data: annotationTargets, refetch: refetchAnnotationTargets } = useGetAnnotationTargets(
    pieceId,
    shareAnnotationId ?? "",
    { query: { enabled: Boolean(shareAnnotationId) } as any },
  );
  const { data: editingAnnotationTargets, refetch: refetchEditingAnnotationTargets } = useGetAnnotationTargets(
    pieceId,
    draft?.id ?? "",
    { query: { enabled: Boolean(draft?.id && newVisibility === "shared") } as any },
  );
  const sharedColor = isDirector
    ? DIRECTOR_SHARED_COLOR
    : SECTION_LEADER_SHARED_COLOR;
  const personalDisplayColor =
    NORMALIZED_PERSONAL_COLORS[preferredColor] ?? preferredColor;
  const targetAnnotations = useMemo(
    () =>
      annotations.filter(
        (note) =>
          (note.targetKind === target.kind &&
            note.officialPartVersion === target.versionNumber &&
            (target.kind === "conductor_score" || note.officialPartId === target.id)) ||
          (target.kind === "official_part" &&
            note.disseminationTargets.some(
              (share) => share.targetPartId === target.id,
            )),
      ),
    [annotations, target],
  );
  const isCrossPartShare = (note: Annotation) =>
    target.kind === "official_part" &&
    note.officialPartId !== target.id &&
    note.disseminationTargets.some((share) => share.targetPartId === target.id);
  const globalPlacement = (note: Annotation) =>
    target.kind === "official_part"
      ? note.globalPlacements.find(
          (placement) => placement.targetPartId === target.id && placement.targetPartVersion === target.versionNumber,
        )
      : undefined;
  const isSidebarOnlyShare = (note: Annotation) =>
    isCrossPartShare(note) && !globalPlacement(note);
  const markerPosition = (note: Annotation) => globalPlacement(note) ?? note;
  const sharedFromLabel = (note: Annotation) =>
    target.kind === "official_part"
      ? note.disseminationTargets.find((share) => share.targetPartId === target.id)
          ?.sourcePartLabel
      : undefined;
  const matchesFilter = (note: (typeof annotations)[number]) => {
    if (note.visibility === "suggested") return true;
    if (note.visibility === "personal")
      return note.authorId === userId
        ? filters.myPersonal
        : isDirector && filters.otherPersonal;
    if (note.authorRole === "director")
      return note.authorId === userId
        ? filters.myShared
        : filters.directorShared;
    return note.authorId === userId ? filters.myShared : filters.leaderShared;
  };
  const visibleAnnotations = useMemo(
    () => targetAnnotations.filter(matchesFilter),
    [targetAnnotations, filters, userId, isDirector],
  );
  const filteredAnnotations = useMemo(() => {
    const query = annotationSearch.trim().toLocaleLowerCase();
    if (!query) return visibleAnnotations;
    return visibleAnnotations.filter(
      (note) =>
        note.value.toLocaleLowerCase().includes(query) ||
        String(note.measureNumber).includes(query),
    );
  }, [annotationSearch, visibleAnnotations]);
  const ownPersonalPartNotes = targetAnnotations.filter(
    (note) =>
      canShared &&
      note.authorId === userId &&
      note.visibility === "personal",
  );
  const ownSharedNotes = targetAnnotations.filter(
    (note) =>
      canShared && note.authorId === userId && note.visibility === "shared",
  );
  const displayColor = (note: Annotation) => {
    if (note.visibility === "suggested") return PENDING_SUGGESTION_COLOR;
    if (note.approverRole === "director") return DIRECTOR_SHARED_COLOR;
    if (note.approverRole === "section_leader") return SECTION_LEADER_SHARED_COLOR;
    if (note.visibility === "personal")
      return note.authorId === userId
        ? personalDisplayColor
        : OTHER_PERSONAL_COLOR;
    if (note.authorRole === "director") return DIRECTOR_SHARED_COLOR;
    if (note.authorRole === "section_leader")
      return SECTION_LEADER_SHARED_COLOR;
    if (note.authorId === userId)
      return PAIRED_SHARED_COLORS[personalDisplayColor] ?? "#5b21b6";
    return OTHER_PERSONAL_COLOR;
  };

  useEffect(() => {
    if (!canShared && newVisibility === "shared") setNewVisibility(canSuggest ? "suggested" : "personal");
    if (!canSuggest && newVisibility === "suggested") setNewVisibility("personal");
  }, [canShared, canSuggest, newVisibility]);
  useEffect(() => {
    if (preferences?.personalColor)
      setPreferredColor(preferences.personalColor);
  }, [preferences?.personalColor]);
  useEffect(() => {
    signedUrlRetryRef.current = 0;
    setPdfError(null);
    setSelectedForPublish([]);
    setPlacementAnnotationId(null);
    setGlobalPlacementConfirmation(null);
    setAnnotationSearch("");
  }, [target.kind, target.versionNumber, isPart ? target.id : "conductor"]);
  useEffect(() => {
    setPdfUrl(target.signedUrl);
  }, [target.signedUrl]);
  useEffect(
    () => () => {
      if (markerEmphasisTimerRef.current)
        window.clearTimeout(markerEmphasisTimerRef.current);
      if (sidebarEmphasisTimerRef.current)
        window.clearTimeout(sidebarEmphasisTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    let loadingTask: {
      promise: Promise<any>;
      destroy: () => Promise<void>;
    } | null = null;
    const container = pagesRef.current;
    if (!container) return;
    container.replaceChildren();
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.mjs",
          import.meta.url,
        ).toString();
        loadingTask = pdfjs.getDocument({ url: pdfUrl });
        const pdf = await loadingTask.promise;
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          const width = Math.min(
            900,
            Math.max(360, container.clientWidth - 40),
          );
          const viewport = page.getViewport({ scale: width / base.width });
          const pageBox = document.createElement("div");
          pageBox.className = "relative mx-auto mb-5 w-fit bg-white shadow-md";
          pageBox.dataset.page = String(pageNumber);
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          canvas.style.width = `${Math.ceil(viewport.width)}px`;
          canvas.style.height = `${Math.ceil(viewport.height)}px`;
          pageBox.appendChild(canvas);
          container.appendChild(pageBox);
          await page.render({ canvas, viewport }).promise;
          if (cancelled) return;
          if (interactionMode === "annotate" || placementAnnotationId) {
            const overlay = document.createElement("button");
            let pointerStart: { x: number; y: number; at: number } | null =
              null;
            overlay.type = "button";
            overlay.className = "absolute inset-0 z-0 h-full w-full bg-transparent" +
              (placementAnnotationId ? " cursor-cell" : " cursor-crosshair");
            overlay.setAttribute(
              "aria-label",
              placementAnnotationId ? `Place shared annotation on page ${pageNumber}` : `Add annotation on page ${pageNumber}`,
            );
            overlay.onpointerdown = (event) => {
              pointerStart = {
                x: event.clientX,
                y: event.clientY,
                at: Date.now(),
              };
            };
            overlay.onclick = (event) => {
              const start = pointerStart;
              if (
                !start ||
                Math.hypot(event.clientX - start.x, event.clientY - start.y) >
                  8 ||
                Date.now() - start.at > 450 ||
                (placementAnnotationId
                  ? false
                  : newVisibility === "personal"
                    ? !canPersonal
                    : newVisibility === "suggested"
                      ? !canSuggest
                      : !canShared)
              )
                return;
              const rect = overlay.getBoundingClientRect();
              if (placementAnnotationId) {
                void savePlacement(placementAnnotationId, pageNumber,
                  (event.clientX - rect.left) / rect.width,
                  (event.clientY - rect.top) / rect.height);
                return;
              }
              setDraft({
                pageNumber,
                x: (event.clientX - rect.left) / rect.width,
                y: (event.clientY - rect.top) / rect.height,
                type: "text",
                value: "",
                measureNumber: "",
                color:
                  newVisibility === "shared"
                    ? sharedColor
                    : personalDisplayColor,
              });
            };
            pageBox.appendChild(overlay);
          }
        }
        if (!cancelled) setRenderKey((value) => value + 1);
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : "Could not render PDF.";
        const status =
          typeof error === "object" && error !== null && "status" in error
            ? Number((error as { status?: unknown }).status)
            : undefined;
        const expired =
          status === 400 ||
          status === 403 ||
          /unexpected server response \((400|403)\)|signed.*url|expired/i.test(
            message,
          );
        try {
          await loadingTask?.destroy();
        } catch {
          /* Already destroyed. */
        }
        if (expired && signedUrlRetryRef.current === 0) {
          signedUrlRetryRef.current = 1;
          console.warn("[private-pdf] signed_url_expired; requesting one fresh URL", {
            viewer: target.kind,
            versionNumber: target.versionNumber,
          });
          try {
            const freshUrl = await onRefreshSignedUrl();
            if (!cancelled && freshUrl) {
              setPdfError(null);
              setPdfUrl(freshUrl);
              return;
            }
          } catch (refreshError) {
            console.warn("[private-pdf] signed_url_refresh_failed", {
              viewer: target.kind,
              reason: pdfResponseStatus(refreshError) === 401 || pdfResponseStatus(refreshError) === 403 ? "access_denied" : "request_failed",
            });
          }
        }
        console.warn("[private-pdf] render_failed", {
          viewer: target.kind,
          reason: expired ? "expired_or_rejected_url" : "render_failed",
        });
        if (!cancelled)
          setPdfError(expired
            ? "This private PDF link is no longer valid. Refresh the PDF to request a new secure link."
            : "This PDF could not be rendered. Your access is unchanged; try refreshing the PDF.");
      }
    })();
    return () => {
      cancelled = true;
      void loadingTask?.destroy().catch(() => undefined);
    };
  }, [
    canPersonal,
    canShared,
    interactionMode,
    placementAnnotationId,
    newVisibility,
    onRefreshSignedUrl,
    pdfUrl,
    personalDisplayColor,
    sharedColor,
    target,
  ]);

  useEffect(() => {
    const container = pagesRef.current;
    if (!container) return;
    container
      .querySelectorAll("[data-annotation-marker]")
      .forEach((marker) => marker.remove());
    for (const note of filteredAnnotations) {
      if (isSidebarOnlyShare(note)) continue;
      const position = markerPosition(note);
      const page = container.querySelector<HTMLElement>(
        `[data-page="${position.pageNumber}"]`,
      );
      if (!page) continue;
      const marker = document.createElement("button");
      marker.type = "button";
      marker.dataset.annotationMarker = "true";
      marker.dataset.annotationMarkerId = note.id;
      marker.textContent = note.type === "symbol" ? note.value : "●";
      marker.title = `M. ${note.measureNumber}: ${note.value}`;
      marker.className = `absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-white font-bold shadow-md transition-transform duration-150 ${note.type === "symbol" ? "px-1.5 text-lg" : "px-1 text-sm"} ${emphasizedMarkerId === note.id ? "scale-150 ring-2 ring-slate-700" : ""} cursor-pointer`;
      marker.style.left = `${position.x * 100}%`;
      marker.style.top = `${position.y * 100}%`;
      marker.style.color = displayColor(note);
      marker.style.backgroundColor = "white";
      marker.style.borderColor = displayColor(note);
      marker.onclick = () => {
        if (interactionMode === "annotate" && note.authorId === userId && note.visibility !== "suggested" && !note.approvedBy && !isCrossPartShare(note)) {
          setNewVisibility(note.visibility);
          setDraft({
            id: note.id,
            pageNumber: note.pageNumber,
            x: note.x,
            y: note.y,
            type: note.type,
            value: note.value,
            measureNumber: String(note.measureNumber),
            color: note.color,
          });
        } else if (note.type === "symbol") emphasizeMarker(note);
        else highlightSidebarEntry(note.id);
      };
      page.appendChild(marker);
    }
  }, [
    emphasizedMarkerId,
    interactionMode,
    personalDisplayColor,
    renderKey,
    userId,
    filteredAnnotations,
  ]);

  async function savePlacement(annotationId: string, pageNumber: number, x: number, y: number) {
    if (!isPart) return;
    try {
      const data = { targetPartId: target.id, targetPartVersion: target.versionNumber, pageNumber, x, y };
      await createAnnotationGlobalPlacement.mutateAsync({ pieceId, annotationId, data });
      setPlacementAnnotationId(null);
      await refetch();
      toast.success("Shared placement was saved.");
    } catch (error) {
      setPlacementAnnotationId(null);
      toast.error(error instanceof Error ? error.message : "Could not save placement. Refresh to see the latest shared location.");
    }
  }
  async function save() {
    if (!draft || !draft.value.trim() || !/^\d+$/.test(draft.measureNumber)) {
      toast.error("Enter a measure number and annotation content.");
      return;
    }
    const data = {
      targetKind: target.kind,
      officialPartId: isPart ? target.id : null,
      officialPartVersion: target.versionNumber,
      pageNumber: draft.pageNumber,
      x: draft.x,
      y: draft.y,
      measureNumber: Number(draft.measureNumber),
      type: draft.type,
      value: draft.value,
      color: newVisibility === "shared" ? sharedColor : draft.color,
      visibility: newVisibility,
    } as const;
    try {
      const saved = draft.id
        ? await updateAnnotation.mutateAsync({
          pieceId,
          annotationId: draft.id,
          data,
        })
        : await createAnnotation.mutateAsync({ pieceId, data });
      if (newVisibility === "shared" && draftTargetPartIds.length > 0) {
        await addAnnotationTargets.mutateAsync({
          pieceId,
          annotationId: saved.id,
          data: { partIds: draftTargetPartIds },
        });
      }
      setDraft(null);
      setDraftTargetPartIds([]);
      await refetch();
      toast.success(draft.id ? "Annotation updated." : "Annotation saved.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save annotation.",
      );
    }
  }
  async function publish() {
    try {
      await publishAnnotations.mutateAsync({
        pieceId,
        data: { annotationIds: selectedForPublish },
      });
      setSelectedForPublish([]);
      await refetch();
      toast.success(
        "Selected annotations are now shared.",
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not publish annotations.",
      );
    }
  }
  async function reviewSuggestion(annotationId: string, action: "approve" | "disregard") {
    try {
      await reviewAnnotationSuggestion.mutateAsync({ pieceId, annotationId, data: { action } });
      await refetch();
      toast.success(action === "approve" ? "Suggestion approved and shared to this part." : "Suggestion was moved to the musician's personal notes.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not review suggestion.");
    }
  }
  async function refreshPdf() {
    setPdfError(null);
    try {
      const freshUrl = await onRefreshSignedUrl();
      if (!freshUrl) throw new Error();
      signedUrlRetryRef.current = 1;
      setPdfUrl(freshUrl);
    } catch (error) {
      console.warn("[private-pdf] manual_refresh_failed", {
        viewer: target.kind,
        reason: pdfResponseStatus(error) === 401 || pdfResponseStatus(error) === 403 ? "access_denied" : "request_failed",
      });
      setPdfError(
        "Could not refresh this private PDF. Check your access and try again.",
      );
    }
  }
  function isVisibleWithin(element: HTMLElement, container: HTMLElement) {
    const bounds = container.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
  }
  function emphasizeMarker(note: Annotation) {
    const container = pagesRef.current;
    const marker = container?.querySelector<HTMLElement>(
      `[data-annotation-marker-id="${note.id}"]`,
    );
    if (marker && container && !isVisibleWithin(marker, container))
      marker.scrollIntoView({ behavior: "smooth", block: "center" });
    setEmphasizedMarkerId(note.id);
    if (markerEmphasisTimerRef.current)
      window.clearTimeout(markerEmphasisTimerRef.current);
    markerEmphasisTimerRef.current = window.setTimeout(
      () => setEmphasizedMarkerId(null),
      700,
    );
  }
  function highlightSidebarEntry(annotationId: string) {
    const entry = sidebarEntryRefs.current[annotationId];
    const sidebar = entry?.closest<HTMLElement>("aside");
    if (entry && sidebar && !isVisibleWithin(entry, sidebar))
      entry.scrollIntoView({ behavior: "smooth", block: "center" });
    setEmphasizedSidebarId(annotationId);
    if (sidebarEmphasisTimerRef.current)
      window.clearTimeout(sidebarEmphasisTimerRef.current);
    sidebarEmphasisTimerRef.current = window.setTimeout(
      () => setEmphasizedSidebarId(null),
      700,
    );
  }
  function openSidebarAnnotation(note: Annotation) {
    highlightSidebarEntry(note.id);
    if (isSidebarOnlyShare(note)) return;
    if (interactionMode === "annotate" && note.authorId === userId && note.visibility !== "suggested" && !note.approvedBy && !isCrossPartShare(note)) {
      setNewVisibility(note.visibility);
      setDraft({
        id: note.id,
        pageNumber: note.pageNumber,
        x: note.x,
        y: note.y,
        type: note.type,
        value: note.value,
        measureNumber: String(note.measureNumber),
        color: note.color,
      });
      return;
    }
    emphasizeMarker(note);
  }
  async function unpublish() {
    if (!unpublishId) return;
    const note = ownSharedNotes.find((item) => item.id === unpublishId);
    try {
      if (note)
        await updateAnnotation.mutateAsync({
          pieceId,
          annotationId: note.id,
          data: {
            targetKind: note.targetKind,
            officialPartId: note.officialPartId,
            officialPartVersion: note.officialPartVersion,
            pageNumber: note.pageNumber,
            x: note.x,
            y: note.y,
            measureNumber: note.measureNumber,
            type: note.type,
            value: note.value,
            color: note.color,
            visibility: "personal",
          },
        });
      setUnpublishId(null);
      await refetch();
      toast.success("Annotation is now personal. Its target shares are dormant until it is shared again.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not unpublish annotation.",
      );
    }
  }
  async function removeAnnotation() {
    if (!deleteAnnotationId) return;
    try {
      await deleteAnnotation.mutateAsync({ pieceId, annotationId: deleteAnnotationId });
      setDeleteAnnotationId(null);
      setDraft(null);
      setDraftTargetPartIds([]);
      await refetch();
      toast.success("Annotation deleted.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete annotation.");
    }
  }
  async function addTargets() {
    if (!shareAnnotationId || selectedTargetPartIds.length === 0) return;
    try {
      await addAnnotationTargets.mutateAsync({
        pieceId,
        annotationId: shareAnnotationId,
        data: { partIds: selectedTargetPartIds },
      });
      setSelectedTargetPartIds([]);
      await Promise.all([refetchAnnotationTargets(), refetch()]);
      toast.success("Annotation shared to selected parts.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not share annotation.");
    }
  }
  async function removeTarget(targetPartId: string) {
    if (!shareAnnotationId) return;
    try {
      await deleteAnnotationTarget.mutateAsync({ pieceId, annotationId: shareAnnotationId, targetPartId });
      await Promise.all([refetchAnnotationTargets(), refetch()]);
      toast.success("Target share removed.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove target share.");
    }
  }
  async function removeEditingTarget(targetPartId: string) {
    if (!draft?.id) return;
    try {
      await deleteAnnotationTarget.mutateAsync({ pieceId, annotationId: draft.id, targetPartId });
      await Promise.all([refetchEditingAnnotationTargets(), refetch()]);
      toast.success("Target share removed.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove target share.");
    }
  }
  const toggle = (key: keyof VisibilityFilters) =>
    setFilters((value) => ({ ...value, [key]: !value[key] }));
  const roleFilters = isDirector
    ? ([
        ["myPersonal", "My personal notes"],
        ["myShared", "My published/shared notes"],
        ["leaderShared", "Section-leader shared notes"],
        ["otherPersonal", "Other users’ personal notes"],
      ] as const)
    : isSectionLeader
      ? ([
          ["myPersonal", "My personal notes"],
          ["myShared", "My shared section notes"],
          ["directorShared", "Director shared notes"],
        ] as const)
      : ([
          ["myPersonal", "My personal notes"],
          ["directorShared", "Director shared notes"],
          ["leaderShared", "Section-leader shared notes"],
        ] as const);
  const filterColor = (key: keyof VisibilityFilters) => {
    if (key === "directorShared") return DIRECTOR_SHARED_COLOR;
    if (key === "leaderShared") return SECTION_LEADER_SHARED_COLOR;
    if (key === "otherPersonal") return OTHER_PERSONAL_COLOR;
    if (key === "myPersonal") return personalDisplayColor;
    if (key === "myShared")
      return isDirector
        ? DIRECTOR_SHARED_COLOR
        : isSectionLeader
          ? SECTION_LEADER_SHARED_COLOR
          : (PAIRED_SHARED_COLORS[personalDisplayColor] ?? "#5b21b6");
    return OTHER_PERSONAL_COLOR;
  };
  const draftTargetOptions = draft?.id
    ? editingAnnotationTargets?.eligibleParts ?? []
    : shareableParts
        .filter((part) => target.kind === "conductor_score" || part.id !== target.id)
        .map((part) => ({
          partId: part.id,
          label: [part.instrument, part.subtypeLabel, part.partLabel].filter(Boolean).join(" / "),
        }));
  const editingPersistedShared = Boolean(
    draft?.id && annotations.find((note) => note.id === draft.id)?.visibility === "shared",
  );

  return (
    <div className="flex h-full min-w-0">
      <section className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-l-md border bg-muted/30">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">
              {target.originalFilename}{" "}
              <span className="text-muted-foreground">
                · v{target.versionNumber}
              </span>
            </p>
            <div className="mt-1 flex gap-1">
              <Button
                size="sm"
                variant={interactionMode === "view" ? "default" : "outline"}
                onClick={() => setInteractionMode("view")}
              >
                <Eye className="mr-1 h-3.5 w-3.5" />
                View
              </Button>
              <Button
                size="sm"
                variant={interactionMode === "annotate" ? "default" : "outline"}
                onClick={() => setInteractionMode("annotate")}
              >
                <Pencil className="mr-1 h-3.5 w-3.5" />
                Annotate
              </Button>
              {interactionMode === "annotate" && (
                <div className="ml-1 flex rounded border p-0.5">
                  <Button
                    size="sm"
                    variant={newVisibility === "personal" ? "default" : "ghost"}
                    disabled={!canPersonal}
                    onClick={() => setNewVisibility("personal")}
                  >
                    Personal
                  </Button>
                  {canShared && (
                    <Button
                      size="sm"
                      variant={newVisibility === "shared" ? "default" : "ghost"}
                      onClick={() => setNewVisibility("shared")}
                    >
                      {isDirector ? "Shared to part" : "Shared to section"}
                    </Button>
                  )}
                  {canSuggest && (
                    <Button
                      size="sm"
                      variant={newVisibility === "suggested" ? "default" : "ghost"}
                      onClick={() => setNewVisibility("suggested")}
                    >
                      Suggestion
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {placementAnnotationId
              ? "Choose the exact location for the shared note, then click once on the PDF."
              : interactionMode === "annotate"
              ? "Click a blank location to add a note, or a marker to edit your note."
              : "Scroll, zoom, and read."}
          </p>
        </div>
        <div ref={pagesRef} className="flex-1 overflow-auto p-4" />
        {pdfError && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/90 p-6">
            <div className="max-w-sm rounded-md border bg-card p-4 text-center shadow-sm">
              <p className="text-sm text-muted-foreground">{pdfError}</p>
              <Button
                className="mt-3"
                size="sm"
                onClick={() => void refreshPdf()}
              >
                Refresh PDF
              </Button>
            </div>
          </div>
        )}
      </section>
      <aside className="w-72 shrink-0 overflow-y-auto border border-l-0 bg-card p-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Annotations</h2>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setPreferencesOpen(true)}
          >
            <Settings2 className="mr-1 h-3.5 w-3.5" />
            Preferences
          </Button>
        </div>
        <fieldset className="mt-3 space-y-2 rounded border p-2">
          <legend className="px-1 text-xs font-medium text-muted-foreground">
            Show
          </legend>
          {roleFilters.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={filters[key]}
                onChange={() => toggle(key)}
              />
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: filterColor(key) }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="relative mt-3">
          <Input
            aria-label="Search visible annotations"
            value={annotationSearch}
            onChange={(event) => setAnnotationSearch(event.target.value)}
            placeholder="Search text or measure"
            type="search"
          />
          {annotationSearch && (
            <Button
              aria-label="Clear annotation search"
              className="absolute right-1 top-1 h-7 w-7"
              onClick={() => setAnnotationSearch("")}
              size="icon"
              type="button"
              variant="ghost"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
        {canShared && (
          <Button
            className="mt-3 w-full"
            size="sm"
            variant="outline"
            onClick={() => setManageOpen(true)}
          >
            Manage visibility
          </Button>
        )}
        <div className="mt-3 space-y-2">
          {filteredAnnotations.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {annotationSearch.trim()
                ? "No visible annotations match your search."
                : "No visible annotations for this PDF."}
            </p>
          ) : (
            filteredAnnotations.map((note) => {
              const sidebarOnly = isSidebarOnlyShare(note);
              const crossPartShare = isCrossPartShare(note);
              const global = globalPlacement(note);
              const canEdit = note.authorId === userId && !note.approvedBy && note.visibility !== "suggested" && !sidebarOnly && !crossPartShare;
              const canReview = note.visibility === "suggested" && (isDirector || isSectionLeader);
              return (
                <article
                  key={note.id}
                  ref={(element) => {
                    sidebarEntryRefs.current[note.id] = element;
                  }}
                  className={`rounded border-l-4 bg-muted/30 p-2 text-sm transition-transform duration-150 ${emphasizedSidebarId === note.id ? "scale-[1.03] ring-2 ring-slate-400" : ""}`}
                  style={{ borderLeftColor: displayColor(note) }}
                  onClick={() => openSidebarAnnotation(note)}
                >
                  <div className="flex items-start gap-1">
                    <p className="min-w-0 flex-1 font-medium">
                      {sidebarOnly
                        ? `Shared note · M. ${note.measureNumber}`
                        : crossPartShare && global
                          ? `M. ${note.measureNumber} · p. ${global.pageNumber}`
                          : `M. ${note.measureNumber} · p. ${note.pageNumber}`}
                    </p>
                    {canEdit && (
                      <span className="flex">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        aria-label="Edit annotation"
                        onClick={(event) => {
                          event.stopPropagation();
                          setInteractionMode("annotate");
                          setNewVisibility(note.visibility);
                          setDraft({
                            id: note.id,
                            pageNumber: note.pageNumber,
                            x: note.x,
                            y: note.y,
                            type: note.type,
                            value: note.value,
                            measureNumber: String(note.measureNumber),
                            color: note.color,
                          });
                        }}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-destructive"
                        aria-label="Delete annotation"
                        onClick={(event) => {
                          event.stopPropagation();
                          setDeleteAnnotationId(note.id);
                        }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                      </span>
                    )}
                  </div>
                  <p className="mt-1 break-words">{note.value}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {note.authorName} · {note.authorRole.replace("_", " ")} ·{" "}
                    {note.visibility === "suggested" ? "Pending review" : note.visibility === "shared" ? "Shared" : "Personal"}
                    {note.publishedFromAnnotationId ? " · Published copy" : ""}
                  </p>
                  {note.visibility === "suggested" && (
                    <div className="mt-1 inline-flex rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      Pending review
                    </div>
                  )}
                  {note.approvedBy && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Approved by {note.approvedBy?.slice(0, 8)} · {note.approverRole?.replace("_", " ")} · {note.approvedAt ? new Date(note.approvedAt).toLocaleDateString() : ""}
                    </p>
                  )}
                  {canReview && (
                    <div className="mt-2 flex gap-2" onClick={(event) => event.stopPropagation()}>
                      <Button size="sm" disabled={reviewAnnotationSuggestion.isPending} onClick={() => void reviewSuggestion(note.id, "approve")}>Approve</Button>
                      <Button size="sm" variant="outline" disabled={reviewAnnotationSuggestion.isPending} onClick={() => void reviewSuggestion(note.id, "disregard")}>Disregard</Button>
                    </div>
                  )}
                  {sidebarOnly && (
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-primary">
                        Shared from {sharedFromLabel(note)} · source p. {note.pageNumber}
                      </p>
                      <span className="shrink-0 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        Needs placement
                      </span>
                    </div>
                  )}
                  {crossPartShare && (
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-xs" onClick={(event) => event.stopPropagation()}>
                      {!global && <Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs" onClick={() => setGlobalPlacementConfirmation(note.id)}>Needs placement</Button>}
                    </div>
                  )}
                  {crossPartShare && global && (
                    <p className="mt-1 text-xs font-medium text-primary">
                      Shared from {sharedFromLabel(note)} · placed on p. {global.pageNumber}
                    </p>
                  )}
                </article>
              );
            })
          )}
        </div>
      </aside>
      <Dialog
        open={Boolean(draft)}
        onOpenChange={(open) => {
          if (!open) { setDraft(null); setDraftTargetPartIds([]); }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {draft?.id ? "Edit annotation" : "Add annotation"}
            </DialogTitle>
            <DialogDescription>
              Page {draft?.pageNumber} · normalized location is saved for this
              exact PDF version.
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={draft.type === "text" ? "default" : "outline"}
                  onClick={() =>
                    setDraft({ ...draft, type: "text", value: "" })
                  }
                >
                  Text
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={draft.type === "symbol" ? "default" : "outline"}
                  onClick={() =>
                    setDraft({ ...draft, type: "symbol", value: SYMBOLS[0] })
                  }
                >
                  Symbol
                </Button>
              </div>
              <label className="grid gap-1 text-sm font-medium">
                Measure number
                <Input
                  inputMode="numeric"
                  value={draft.measureNumber}
                  onChange={(event) =>
                    setDraft({ ...draft, measureNumber: event.target.value })
                  }
                />
              </label>
              {draft.type === "text" ? (
                <label className="grid gap-1 text-sm font-medium">
                  Text
                  <textarea
                    className="min-h-20 rounded-md border bg-background p-2 text-sm"
                    maxLength={500}
                    value={draft.value}
                    onChange={(event) =>
                      setDraft({ ...draft, value: event.target.value })
                    }
                  />
                </label>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {SYMBOLS.map((symbol) => (
                    <Button
                      key={symbol}
                      type="button"
                      variant={draft.value === symbol ? "default" : "outline"}
                      onClick={() => setDraft({ ...draft, value: symbol })}
                    >
                      {symbol}
                    </Button>
                  ))}
                </div>
              )}
              {(canShared || canSuggest) && (
                <section className="space-y-2 rounded border p-3">
                  <p className="text-sm font-medium">Creation mode</p>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant={newVisibility === "personal" ? "default" : "outline"} onClick={() => setNewVisibility("personal")}>Personal</Button>
                    {canShared && <Button type="button" size="sm" variant={newVisibility === "shared" ? "default" : "outline"} onClick={() => setNewVisibility("shared")}>Shared</Button>}
                    {canSuggest && <Button type="button" size="sm" variant={newVisibility === "suggested" ? "default" : "outline"} onClick={() => setNewVisibility("suggested")}>Suggestion</Button>}
                  </div>
                  {newVisibility === "shared" && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs text-muted-foreground">Optional: share to other uploaded official parts. Recipients can place each shared note on their own PDF.</p>
                      {draft.id && editingAnnotationTargets?.targets.map((part) => (
                        <div key={part.partId} className="flex items-center justify-between gap-2 rounded border p-2 text-xs">
                          <span>{part.label}</span>
                          {editingPersistedShared ? <Button type="button" size="sm" variant="outline" disabled={deleteAnnotationTarget.isPending} onClick={() => void removeEditingTarget(part.partId)}>Remove</Button> : <span className="text-muted-foreground">Reactivates on save</span>}
                        </div>
                      ))}
                      {draftTargetOptions.map((part) => (
                        <label key={part.partId} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={draftTargetPartIds.includes(part.partId)} onChange={() => setDraftTargetPartIds((ids) => ids.includes(part.partId) ? ids.filter((id) => id !== part.partId) : [...ids, part.partId])} />
                          {part.label}
                        </label>
                      ))}
                    </div>
                  )}
                </section>
              )}
              <p className="text-sm text-muted-foreground">
                {newVisibility === "suggested"
                  ? "Suggestions are visible only to you and the reviewers for this exact part."
                  : newVisibility === "shared"
                  ? `Shared notes use the ${isDirector ? "director" : "section-leader"} palette.`
                  : "Personal notes use your saved preference."}
              </p>
            </div>
          )}
          <DialogFooter>
            {draft?.id && (
              <Button
                type="button"
                variant="destructive"
                onClick={() => setDeleteAnnotationId(draft.id!)}
              >
                <Trash2 className="mr-1 h-4 w-4" />
                Delete
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setDraft(null)}
            >
              <X className="mr-1 h-4 w-4" />
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                createAnnotation.isPending || updateAnnotation.isPending
              }
              onClick={() => void save()}
            >
              Save annotation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={preferencesOpen} onOpenChange={setPreferencesOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Annotation preferences</DialogTitle>
            <DialogDescription>
              Choose how your personal annotations appear to you.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-3">
            {PERSONAL_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Use ${color} as personal default`}
                className={`h-9 w-9 rounded-full border-2 ${personalDisplayColor === color ? "border-foreground" : "border-transparent"}`}
                style={{ backgroundColor: color }}
                onClick={() => {
                  setPreferredColor(color);
                  void updatePreferences
                    .mutateAsync({ data: { personalColor: color } })
                    .then(() =>
                      toast.success("Personal annotation color saved."),
                    )
                    .catch((error) =>
                      toast.error(
                        error instanceof Error
                          ? error.message
                          : "Could not save color.",
                      ),
                    );
                }}
              />
            ))}
          </div>
          <DialogFooter>
            <Button onClick={() => setPreferencesOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={manageOpen} onOpenChange={setManageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manage visibility</DialogTitle>
            <DialogDescription>
              Publishing changes the selected note to Shared. Taking it back to
              Personal hides its target shares until the same note is shared again.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <section>
              <p className="mb-2 text-sm font-medium">Publish personal notes</p>
              {ownPersonalPartNotes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No personal notes are available to publish.
                </p>
              ) : (
                ownPersonalPartNotes.map((note) => (
                  <label
                    key={note.id}
                    className="mb-2 flex items-center gap-2 rounded border p-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selectedForPublish.includes(note.id)}
                      onChange={() =>
                        setSelectedForPublish((ids) =>
                          ids.includes(note.id)
                            ? ids.filter((id) => id !== note.id)
                            : [...ids, note.id],
                        )
                      }
                    />
                    M. {note.measureNumber} · {note.value}
                  </label>
                ))
              )}
              <Button
                className="mt-2"
                size="sm"
                disabled={
                  selectedForPublish.length === 0 ||
                  publishAnnotations.isPending
                }
                onClick={() => void publish()}
              >
                <Send className="mr-1 h-3.5 w-3.5" />
                Publish selected
              </Button>
            </section>
            <section>
              <p className="mb-2 text-sm font-medium">Your shared notes</p>
              {ownSharedNotes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No shared notes for this PDF.
                </p>
              ) : (
                ownSharedNotes.map((note) => (
                  <div
                    key={note.id}
                    className="mb-2 flex items-center justify-between gap-2 rounded border p-2 text-sm"
                  >
                    <span>
                      M. {note.measureNumber} · {note.value}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <Button size="sm" variant="outline" onClick={() => { setShareAnnotationId(note.id); setSelectedTargetPartIds([]); }}>
                        <Share2 className="mr-1 h-3.5 w-3.5" /> Share to parts
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setUnpublishId(note.id)}>Unpublish</Button>
                    </span>
                  </div>
                ))
              )}
            </section>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManageOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(shareAnnotationId)} onOpenChange={(open) => { if (!open) { setShareAnnotationId(null); setSelectedTargetPartIds([]); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share to parts</DialogTitle>
            <DialogDescription>
              Shares start as sidebar-only notes on other PDFs. Source coordinates are never copied; an eligible viewer may set one shared target location.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <section>
              <p className="mb-2 text-sm font-medium">Already shared to</p>
              {annotationTargets?.targets.length ? annotationTargets.targets.map((part) => (
                <div key={part.partId} className="mb-2 flex items-center justify-between gap-2 rounded border p-2 text-sm">
                  <span>{part.label}</span>
                  <Button size="sm" variant="outline" disabled={deleteAnnotationTarget.isPending} onClick={() => void removeTarget(part.partId)}>Remove</Button>
                </div>
              )) : <p className="text-sm text-muted-foreground">Not shared to another part yet.</p>}
            </section>
            <section>
              <p className="mb-2 text-sm font-medium">Available official parts</p>
              {annotationTargets?.eligibleParts.length ? annotationTargets.eligibleParts.map((part) => (
                <label key={part.partId} className="mb-2 flex items-center gap-2 rounded border p-2 text-sm">
                  <input type="checkbox" checked={selectedTargetPartIds.includes(part.partId)} onChange={() => setSelectedTargetPartIds((ids) => ids.includes(part.partId) ? ids.filter((id) => id !== part.partId) : [...ids, part.partId])} />
                  {part.label}
                </label>
              )) : <p className="text-sm text-muted-foreground">No additional official parts are available to you.</p>}
              <Button className="mt-2" size="sm" disabled={selectedTargetPartIds.length === 0 || addAnnotationTargets.isPending} onClick={() => void addTargets()}>
                <Share2 className="mr-1 h-3.5 w-3.5" /> Share selected
              </Button>
            </section>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setShareAnnotationId(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={Boolean(unpublishId)}
        onOpenChange={(open) => {
          if (!open) setUnpublishId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unpublish this annotation?</AlertDialogTitle>
            <AlertDialogDescription>
              This annotation will become Personal. Its saved target shares will
              stay dormant and reactivate only if you share this same note again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void unpublish()}>
              Unpublish
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={Boolean(deleteAnnotationId)}
        onOpenChange={(open) => {
          if (!open) setDeleteAnnotationId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this annotation?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the annotation and every target share.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void removeAnnotation()}
            >
              Delete annotation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(globalPlacementConfirmation)} onOpenChange={(open) => { if (!open) setGlobalPlacementConfirmation(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Place for everyone?</AlertDialogTitle>
            <AlertDialogDescription>
              Your next deliberate PDF click will create the shared location visible to everyone allowed to view this official part. The first confirmed placement wins.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (!globalPlacementConfirmation) return;
              setPlacementAnnotationId(globalPlacementConfirmation);
              setGlobalPlacementConfirmation(null);
            }}>Continue</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
