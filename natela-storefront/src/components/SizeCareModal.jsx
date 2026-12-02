import { useEffect, useRef, useState } from "react";
import { SizeChart } from "../pages/SizeGuide";
import { CareContent } from "../pages/CareGuide";

/* "Size chart & product care" popup on the product page. Opens over the
   page (no navigation), with a tab for each. The content is the same as
   the /size-guide and /care-guide pages, so admin edits to those show
   here too. Escape, the × or a click outside closes it. */

const TABS = [
  { id: "size", label: "Size chart" },
  { id: "care", label: "Product care" },
];

export default function SizeCareModal({ onClose, initialTab = "size" }) {
  const [tab, setTab] = useState(initialTab);
  // Which way the new tab's content slides in: from the right when moving
  // to a tab further right (Product care), from the left going back.
  const [dir, setDir] = useState(null);
  const closeRef = useRef(null);
  const bodyRef = useRef(null);

  function choose(id) {
    if (id === tab) return;
    const index = (tabId) => TABS.findIndex((option) => option.id === tabId);
    setDir(index(id) > index(tab) ? "next" : "prev");
    setTab(id);
    bodyRef.current?.scrollTo(0, 0); // new tab starts at its top
  }

  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const opener = document.activeElement;
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus?.(); // back to the button that opened it
    };
  }, [onClose]);

  return (
    <div className="content-modal__overlay" onClick={onClose}>
      <div
        className="content-modal size-care"
        role="dialog"
        aria-modal="true"
        aria-label="Size chart and product care"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="size-care__head">
          <div className="size-care__tabs" role="tablist">
            {TABS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="tab"
                id={`size-care-tab-${option.id}`}
                aria-selected={tab === option.id}
                aria-controls="size-care-panel"
                className={tab === option.id ? "is-active" : ""}
                onClick={() => choose(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button ref={closeRef} type="button" className="size-care__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div id="size-care-panel" role="tabpanel" aria-labelledby={`size-care-tab-${tab}`} className="size-care__body" ref={bodyRef}>
          {/* `key` makes a fresh wrapper per tab, so its slide-in plays on
              every switch (none on first open). See .size-care__pane. */}
          <div key={tab} className={`size-care__pane${dir ? ` size-care__pane--${dir}` : ""}`}>
            {tab === "size" ? <SizeChart /> : <CareContent />}
          </div>
        </div>
      </div>
    </div>
  );
}
