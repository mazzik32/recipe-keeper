"use client";

import { useEffect, useRef, useState } from "react";
import { Printer, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BookPreviewProps {
  html: string;
  locale: "en" | "de";
  onClose: () => void;
}

export function BookPreview({ html, locale, onClose }: BookPreviewProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [pages, setPages] = useState(0);
  const [warnings, setWarnings] = useState(0);
  const de = locale === "de";

  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; state?: string; pages?: number; missingImages?: number; lowResolutionImages?: number };
      if (!data || data.type !== "recipe-book") return;
      if (data.state === "ready") {
        setPages(data.pages || 0);
        setWarnings((data.missingImages || 0) + (data.lowResolutionImages || 0));
        setState("ready");
      } else if (data.state === "progress" && typeof data.pages === "number") {
        setPages(data.pages);
      } else if (data.state === "error") setState("error");
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);

  return (
    <section className="mt-8 rounded-xl border border-warm-gray-200 bg-white overflow-hidden" aria-label={de ? "Buchvorschau" : "Book preview"}>
      <div className="p-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-warm-gray-600" role="status">
          {state === "loading" && <Loader2 className="inline h-4 w-4 mr-2 animate-spin" />}
          {state === "loading" ? (de ? "Das Buch wird gesetzt …" : "Typesetting your book …") + (pages ? ` ${pages}` : "") : state === "error" ? (de ? "Vorschau fehlgeschlagen. Bitte erneut erstellen." : "Preview failed. Please generate it again.") : `${pages} ${de ? "Seiten" : "pages"}`}
        </p>
        <div className="flex gap-2">
          <Button disabled={state !== "ready"} onClick={() => frame.current?.contentWindow?.postMessage({ type: "recipe-book-print" }, window.location.origin)}>
            <Printer className="h-4 w-4 mr-2" />{de ? "Drucken / PDF speichern" : "Print / Save PDF"}
          </Button>
          <Button variant="ghost" onClick={onClose} aria-label={de ? "Vorschau schließen" : "Close preview"}><X className="h-4 w-4" /></Button>
        </div>
      </div>
      {warnings > 0 && <p className="px-4 pb-3 text-sm text-amber-800" role="status">{de ? `${warnings} Bilder fehlen oder haben eine geringe Druckauflösung. Bitte prüfe die Vorschau.` : `${warnings} photos are missing or have low print resolution. Please check the preview.`}</p>}
      {state === "ready" && <p className="px-4 pb-3 text-xs text-warm-gray-500">{de ? "Beim Drucken: passende Papiergröße, 100 % Skalierung und Browser-Kopf-/Fußzeilen ausschalten. Für ein gebundenes Buch beidseitig an der langen Kante drucken." : "When printing: use the selected paper size, 100% scale, and turn off browser headers and footers. For a bound book, print double-sided on the long edge."}</p>}
      <iframe ref={frame} title={de ? "Rezeptbuch: Druckvorschau" : "Recipe book print preview"} srcDoc={html} sandbox="allow-scripts allow-same-origin allow-modals" className="w-full h-[75vh] border-t border-warm-gray-200 bg-warm-gray-100" />
    </section>
  );
}
