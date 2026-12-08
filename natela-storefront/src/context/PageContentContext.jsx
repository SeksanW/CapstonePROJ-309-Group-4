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

/* ---------------------------------------------------------
   Preview of unsaved "Main page edits": the admin's Preview button opens
   the store with ?preview=<id>.<token>. This tab then shows that draft
   (GET /page-content/preview/:id/:token) instead of the live content, on
   every page, until "Exit preview" or the draft expires. The link is kept
   in sessionStorage (this tab only), so shoppers never see a draft, and
   the draft never goes in the cache above.
   --------------------------------------------------------- */
const PREVIEW_KEY = "natela.pagePreview";
const PREVIEW_PARAM = /^([A-Za-z0-9]{1,64})\.([a-f0-9]{32})$/;

/* The preview link this tab is showing ({ id, token }), or null. A new
   ?preview= in the address wins over one kept from before. */
function previewLink() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("preview");
    const raw = fromUrl || window.sessionStorage.getItem(PREVIEW_KEY);
    const match = raw ? PREVIEW_PARAM.exec(raw) : null;
    if (!match) return null;
    window.sessionStorage.setItem(PREVIEW_KEY, raw);
    if (fromUrl) {
      // Out of the address bar, so a copied link doesn't carry it on.
      const url = new URL(window.location.href);
      url.searchParams.delete("preview");
      window.history.replaceState(window.history.state, "", url);
    }
    return { id: match[1], token: match[2] };
  } catch {
    return null;
  }
}

/* Is this tab previewing a draft? (Its visits aren't counted in analytics.) */
export function isPreviewing() {
  try {
    return Boolean(window.sessionStorage.getItem(PREVIEW_KEY) || new URLSearchParams(window.location.search).get("preview"));
  } catch {
    return false;
  }
}

/* Leaves preview mode in this tab and shows the live store again. */
export function exitPreview() {
  try {
    window.sessionStorage.removeItem(PREVIEW_KEY);
  } catch {
    /* storage blocked: nothing kept anyway */
  }
  window.location.reload();
}

export function PageContentProvider({ children }) {
  const [cached] = useState(() => load(CACHE_KEY, null));
  const [content, setContent] = useState(cached ?? {});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  /* `ready`: OK to show the editable parts (top bar, hero). True at once
     when there's a cached copy; otherwise when the server answers, fails,
     or WAIT_MS passes, whichever comes first. */
  const [ready, setReady] = useState(Boolean(cached));
  const [link] = useState(previewLink);
  // { expiresAt } while showing a draft; { expired: true } if the link is
  // no good any more (the live content shows instead); null otherwise.
  const [preview, setPreview] = useState(link ? { loading: true } : null);

  useEffect(() => {
    let cancelled = false;
    const giveUp = setTimeout(() => setReady(true), WAIT_MS);
    const live = () =>
      api("/page-content").then((data) => {
        if (cancelled) return;
        setContent(data ?? {});
        save(CACHE_KEY, data ?? {});
      });
    const load = link
      ? api(`/page-content/preview/${encodeURIComponent(link.id)}/${encodeURIComponent(link.token)}`)
          .then((data) => {
            if (cancelled) return;
            setContent(data.content ?? {});
            setPreview({ expiresAt: data.expiresAt });
          })
          .catch(() => {
            if (cancelled) return;
            setPreview({ expired: true });
            return live();
          })
      : live();
    load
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

  // Search engines: never index a preview.
  useEffect(() => {
    if (!preview) return undefined;
    const tag = document.createElement("meta");
    tag.name = "robots";
    tag.content = "noindex";
    document.head.appendChild(tag);
    return () => tag.remove();
  }, [preview]);

  const value = useMemo(() => ({ content, loading, error, ready, preview }), [content, loading, error, ready, preview]);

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
