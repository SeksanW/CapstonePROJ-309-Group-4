import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { load, save } from "../lib/localStore";

/* The last page content this browser saw, so a returning visitor sees the
   real banner text and photo straight away instead of the built-in
   defaults flashing first. It's refreshed from the server on every visit. */
const CACHE_KEY = "natela.pageContent";

/* First-ever visit (nothing cached): the top bar and hero wait this long
   for the real content before falling back to the built-in defaults, so
   a slow server never leaves them blank. */
const WAIT_MS = 3000;

/* ---------------------------------------------------------
   PageContentContext — the homepage's editable copy (hero banner,
   collection banner, and the "Our story"/"Design" popups), loaded from
   product-service through the gateway (GET /page-content, public).

   Shared so the Store page, the intro gate and the story/design popups
   all read the same fetch instead of three separate ones, and so the
   intro gate can tell when this data (and the product catalogue) is
   actually ready before it advances past the loading screen.
   --------------------------------------------------------- */

const PageContentContext = createContext(null);

export function PageContentProvider({ children }) {
  const [cached] = useState(() => load(CACHE_KEY, null));
  const [content, setContent] = useState(cached ?? {});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  /* `ready`: OK to show the editable parts (top bar, hero). True at once
     when there's a cached copy; otherwise when the server answers, fails,
     or WAIT_MS passes, whichever comes first. */
  const [ready, setReady] = useState(Boolean(cached));

  useEffect(() => {
    let cancelled = false;
    const giveUp = setTimeout(() => setReady(true), WAIT_MS);
    api("/page-content")
      .then((data) => {
        if (cancelled) return;
        setContent(data ?? {});
        save(CACHE_KEY, data ?? {});
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (cancelled) return;
        clearTimeout(giveUp);
        setLoading(false);
        setReady(true);
      });
    return () => {
      cancelled = true;
      clearTimeout(giveUp);
    };
  }, []);

  const value = useMemo(() => ({ content, loading, error, ready }), [content, loading, error, ready]);

  return <PageContentContext.Provider value={value}>{children}</PageContentContext.Provider>;
}

export function usePageContent() {
  const ctx = useContext(PageContentContext);
  if (!ctx) throw new Error("usePageContent must be used inside <PageContentProvider>");
  return ctx;
}

/* One section of the page content with built-in defaults filled in: the
   admin's value wins, but only when it's actually filled in, so an empty
   field in "Main page edits" means "use the built-in text/photo".
   Pass a module-level `defaults` object so the memo stays stable. */
export function usePageSection(name, defaults) {
  const { content } = usePageContent();
  const saved = content[name];
  return useMemo(() => {
    const out = { ...defaults };
    for (const [key, value] of Object.entries(saved || {})) {
      if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
  }, [saved, defaults]);
}
