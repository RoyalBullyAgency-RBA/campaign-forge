import { useEffect } from "react";

export function useDocumentMeta({ title, description }: { title: string; description?: string }) {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = title;

    let metaEl: HTMLMetaElement | null = null;
    let prevContent: string | null = null;
    let createdMeta = false;

    if (description) {
      metaEl = document.querySelector('meta[name="description"]');
      if (!metaEl) {
        metaEl = document.createElement("meta");
        metaEl.setAttribute("name", "description");
        document.head.appendChild(metaEl);
        createdMeta = true;
      } else {
        prevContent = metaEl.getAttribute("content");
      }
      metaEl.setAttribute("content", description);
    }

    return () => {
      document.title = prevTitle;
      if (metaEl) {
        if (createdMeta) metaEl.remove();
        else if (prevContent !== null) metaEl.setAttribute("content", prevContent);
      }
    };
  }, [title, description]);
}
