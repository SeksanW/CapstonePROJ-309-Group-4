import { useState } from "react";
import { Link } from "react-router-dom";
import { SizeChart } from "./SizeGuide";
import { CareContent } from "./CareGuide";

/* "Size chart & product care" — one page from the menu, with a toggle at
   the top to switch between the two. Each side keeps its own address
   (/size-guide, /care-guide), so links to either still land on the right
   one and the back button works. The content is the same as the product
   page's popup (SizeCareModal). */

const TABS = [
  { id: "size", label: "Size chart", to: "/size-guide" },
  { id: "care", label: "Product care", to: "/care-guide" },
];

const indexOf = (id) => TABS.findIndex((tab) => tab.id === id);

export default function Guides({ tab }) {
  /* Switching tabs slides the new content in from the side of the tab
     that was picked, the same as the product page's popup
     (.size-care__pane in global.css). Nothing on first load. */
  const [shown, setShown] = useState({ tab, dir: null });
  if (shown.tab !== tab) setShown({ tab, dir: indexOf(tab) > indexOf(shown.tab) ? "next" : "prev" });
  const dir = shown.tab === tab ? shown.dir : null;

  return (
    <div className="page guide">
      <nav className="guide-toggle" aria-label="Size chart or product care">
        {TABS.map((option) => (
          <Link
            key={option.id}
            to={option.to}
            replace
            className={tab === option.id ? "is-active" : ""}
            aria-current={tab === option.id ? "page" : undefined}
          >
            {option.label}
          </Link>
        ))}
      </nav>
      <div key={tab} className={`size-care__pane${dir ? ` size-care__pane--${dir}` : ""}`}>
        {tab === "care" ? <CareContent /> : <SizeChart />}
      </div>
    </div>
  );
}
