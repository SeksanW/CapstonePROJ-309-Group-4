import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useProducts } from "../context/ProductsContext";
import { usePageContent } from "../context/PageContentContext";
import ProductCard from "../components/ProductCard";

/* /about — the "About us" page. Reached from the menu's "About us" and
   the footer's "Our story".

   Sections, top to bottom: founders' letter beside their photo; brush
   divider; pull quote; "Every pair is…" values; photo + headline;
   scrolling tagline; the watercolour design; the koi's meanings; meet the
   founders; shop the collection; back to the store.

   Every text and photo is editable in the admin site (Main page edits →
   About us page, stored as page content `about`). Anything left empty
   there uses the built-in default below. */

export const ABOUT_DEFAULTS = {
  introImage: "/images/story/story-01.jpg",
  introHeading: "Serving to unleash the everyday warrior in you.",
  introSub: "Built for the ring. Made to last.",
  letter: [
    "We, Natalia & Elissa, are not building a community. We are part of one. As women who fell in love with the sport, we love everything Muay Thai represents: the strength, discipline, confidence, resilience and community.",
    "But when it came to fighter apparel, something was missing.",
    "We wanted shorts that celebrated and nurtured both sides of us, and acknowledged the everyday internal and external battles we face.",
    "Natela is a combination of our names, which in Aramaic means light, brightness and hope. That's what we want you to feel every time you step into the ring.",
  ].join("\n\n"),
  signature: "XO,\nNatalia & Elissa",
  quoteTag: "365 Warrior",
  quote:
    "You are the true hero fighting your own mind. When you wear our products, you are transformed and feel like the everyday warrior you are.",
  quoteBy: "Natalia & Elissa",
  valuesHeading: "Every pair is…",
  value1Title: "Wearable art",
  value1Text: "Original watercolour koi, a badge of honour inside and outside the ring.",
  value2Title: "Thoughtful fits",
  value2Text: "A women's Muay Thai brand, built around how you train.",
  value3Title: "Beautiful materials",
  value3Text: "Airy, light and breathable. Perfect for performance training.",
  value4Title: "Strong and feminine",
  value4Text: "Powerful and artistic, graceful and fierce.",
  splitImage: "/images/story/story-02.jpg",
  splitHeadline: "Strong and feminine. Powerful and artistic. Graceful and fierce.",
  marquee: "Unleash your everyday warrior",
  designImage: "/images/design/design-02.jpg",
  designHeading: "Wearable art, not graphic print.",
  designBody:
    "A unique watercolour koi design created for women's Muay Thai shorts, with fluid brushwork, soft yet vibrant colour transitions and organic details. Each koi has the character of a hand-painted piece, giving every pair an artistic, one-of-a-kind look.",
  designButton: "Shop now",
  koiHeading: "The koi",
  koiIntro:
    "Our koi are painted to look authentic, with watercolour and acrylic brush marks. We chose vibrant, juicy colours to bring out the inner warrior strength inside all of us. Each one stands for:",
  koiImage: "/images/design/design-01.jpg",
  // One meaning per line: "Word: what it means". The text after the colon
  // is what opens under the word (see koiMeanings below).
  koiMeanings: [
    "Evolution: In the old legend, a koi swims up the waterfall at the Dragon Gate and becomes a dragon. Every round and every session changes you the same way.",
    "Ambition: Koi swim against the current, not with it. It's the drive that gets you back in the gym on the days you'd rather not.",
    "Balance: Our koi come in pairs, circling each other. Strength and softness, discipline and rest: a fighter needs both.",
    "Good fortune: In Japanese and Chinese tradition the koi is a sign of luck. We like to think luck finds the people who keep showing up.",
    "Prosperity: Koi stand for abundance and success. Not only in money, but in the confidence and community the sport gives you.",
  ].join("\n"),
  foundersHeading: "Meet Natalia & Elissa",
  foundersImage: "/images/story/story-06.jpg",
  foundersQuote: "We are not building a community. We are part of one.",
  foundersName: "Natalia & Elissa",
  foundersRole: "Founders, Natela Fit",
  foundersBody:
    "Our vision became a women's Muay Thai brand built around thoughtful fits, beautiful materials and original artwork. Instead of treating shorts as just another piece of training gear, we wanted each design to feel like wearable art and a badge of honour, inside and outside the ring.",
  shopHeading: "Shop the collection",
};

// Admin values win, but only when actually filled in.
function withDefaults(saved) {
  const out = { ...ABOUT_DEFAULTS };
  for (const [key, value] of Object.entries(saved || {})) {
    if (typeof value === "string" && value.trim()) out[key] = value;
  }
  return out;
}

/* Descriptions for the original five words, used when the saved list has
   no "Word: description" text (e.g. the older comma-separated version). */
const KOI_DESCRIPTIONS = Object.fromEntries(
  ABOUT_DEFAULTS.koiMeanings.split("\n").map((line) => {
    const colonAt = line.indexOf(":");
    return [line.slice(0, colonAt).trim().toLowerCase(), line.slice(colonAt + 1).trim()];
  })
);

/* "Word: description" one per line, or the older "Word, Word, Word".
   A line without a colon is just a word; a known word still gets its
   built-in description. Returns [{ word, description }]. */
function koiMeanings(text) {
  const items = text.includes("\n") ? text.split("\n") : text.split(",");
  return items
    .map((item) => {
      const colonAt = item.indexOf(":");
      const word = (colonAt === -1 ? item : item.slice(0, colonAt)).trim();
      const own = colonAt === -1 ? "" : item.slice(colonAt + 1).trim();
      return { word, description: own || KOI_DESCRIPTIONS[word.toLowerCase()] || "" };
    })
    .filter((meaning) => meaning.word);
}

const paragraphs = (text) => text.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
const withBreaks = (text) =>
  text.split("\n").map((line, index) => (
    <span key={index}>
      {index > 0 && <br />}
      {line}
    </span>
  ));

export default function About() {
  const navigate = useNavigate();
  const { products } = useProducts();
  const { content } = usePageContent();
  const about = useMemo(() => withDefaults(content.about), [content.about]);
  const live = useMemo(() => products.filter((product) => product.status === "live").slice(0, 4), [products]);

  const values = [1, 2, 3, 4]
    .map((number) => ({ title: about[`value${number}Title`], text: about[`value${number}Text`] }))
    .filter((brandValue) => brandValue.title || brandValue.text);
  const meanings = koiMeanings(about.koiMeanings);

  // Land at the top, not wherever the previous page was scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  /* Go to the homepage and scroll to one of its sections ("latest" =
     Latest release, "new" = the product grid). Without the scroll, the
     homepage would open at whatever height this page was scrolled to,
     usually the very bottom. The homepage may still be rendering, so it
     retries for a few frames. */
  function goToHomeSection(event, id) {
    event.preventDefault();
    navigate("/");
    let tries = 0;
    const scroll = () => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      else if (tries++ < 30) requestAnimationFrame(scroll);
    };
    requestAnimationFrame(scroll);
  }
  const goShop = (event) => goToHomeSection(event, "new");

  return (
    <div className="about">
      {/* 1. Founders' letter */}
      <section className="page about-intro">
        <div className="about-intro__photo">
          <img src={about.introImage} alt={about.foundersName} />
        </div>
        <div className="about-intro__text">
          <h1 className="about-h1">{about.introHeading}</h1>
          <p className="about-sub">{about.introSub}</p>
          <div className="about-letter">
            {paragraphs(about.letter).map((paragraph, index) => (
              <p key={index}>{withBreaks(paragraph)}</p>
            ))}
            <p className="about-letter__sign">{withBreaks(about.signature)}</p>
          </div>
        </div>
      </section>

      {/* 2. Brush divider */}
      <div className="about-divider" aria-hidden="true">
        <svg viewBox="0 0 1200 40" preserveAspectRatio="none">
          <defs>
            <linearGradient id="about-brush" x1="0" x2="1">
              <stop offset="0" stopColor="#FBB040" />
              <stop offset="1" stopColor="#E93E3A" />
            </linearGradient>
          </defs>
          <path
            d="M10 24 C 160 6, 300 36, 460 20 S 760 4, 900 22 S 1120 34, 1190 16"
            fill="none"
            stroke="url(#about-brush)"
            strokeWidth="6"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* 3. Pull quote */}
      <section className="page about-quote">
        <p className="about-quote__tag">{about.quoteTag}</p>
        <blockquote>
          <p>“{about.quote}”</p>
          <footer>{about.quoteBy}</footer>
        </blockquote>
      </section>

      {/* 4. Values */}
      {values.length > 0 && (
        <section className="page about-values">
          <h2 className="about-h2">{about.valuesHeading}</h2>
          <ul>
            {values.map((brandValue, index) => (
              <li key={index}>
                <strong>{brandValue.title}</strong>
                <span>{brandValue.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 5. Photo + headline */}
      <section className="page about-split">
        <img src={about.splitImage} alt="" />
        <h2 className="about-display">{about.splitHeadline}</h2>
      </section>

      {/* 6. Scrolling tagline */}
      <div className="about-marquee" aria-label={about.marquee}>
        <div className="about-marquee__track" aria-hidden="true">
          {Array.from({ length: 2 }).map((_, half) => (
            <span key={half} className="about-marquee__half">
              {Array.from({ length: 6 }).map((__, index) => (
                <span key={index}>
                  {about.marquee}
                  <span className="about-marquee__dot">✦</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* 7. The design */}
      <section className="page about-design">
        <img src={about.designImage} alt="" />
        <div>
          <h2 className="about-h2">{about.designHeading}</h2>
          {paragraphs(about.designBody).map((paragraph, index) => (
            <p key={index} className="about-body">
              {withBreaks(paragraph)}
            </p>
          ))}
          <a href="/#new" className="btn btn--grad" onClick={goShop}>
            {about.designButton}
          </a>
        </div>
      </section>

      {/* 8. The koi's meanings */}
      <section className="page about-koi">
        <h2 className="about-eyebrow">{about.koiHeading}</h2>
        <p className="about-body about-koi__intro">{about.koiIntro}</p>
        <div className="about-koi__layout">
          <img src={about.koiImage} alt="" />
          {/* Each meaning drops open to show what it stands for. */}
          <ol>
            {meanings.map(({ word, description }, index) => (
              <li key={index}>
                <KoiMeaning num={index + 1} word={word} description={description} />
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 9. Meet the founders */}
      <section className="page about-founders">
        <h2 className="about-eyebrow">{about.foundersHeading}</h2>
        <div className="about-founders__layout">
          <img src={about.foundersImage} alt={about.foundersName} />
          <div>
            <p className="about-founders__quote">“{about.foundersQuote}”</p>
            <p className="about-founders__name">
              <strong>{about.foundersName}</strong>
              <br />
              {about.foundersRole}
            </p>
            {paragraphs(about.foundersBody).map((paragraph, index) => (
              <p key={index} className="about-body">
                {withBreaks(paragraph)}
              </p>
            ))}
          </div>
        </div>
      </section>

      {/* 10. Shop the collection */}
      {live.length > 0 && (
        <section className="page about-shop">
          <h2 className="about-h2">{about.shopHeading}</h2>
          <div className="grid grid--3">
            {live.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      <p className="page about-back">
        <a href="/#latest" onClick={(event) => goToHomeSection(event, "latest")}>
          ← Back to the store
        </a>
      </p>
    </div>
  );
}

/* One of the koi's meanings: number + word; when it has a description,
   clicking or tapping drops it open (and closed) with an animation.
   A button with aria-expanded instead of <details>, because <details>
   can't animate closing in every browser. Animation: .about-koi__panel
   in global.css. */
function KoiMeaning({ num, word, description }) {
  const [open, setOpen] = useState(false);
  const id = `koi-meaning-${num}`;
  const head = (
    <>
      <span className="about-koi__num">{String(num).padStart(2, "0")}</span>
      <span className="about-koi__word">{word}</span>
    </>
  );
  if (!description) return <div className="about-koi__item about-koi__item--plain">{head}</div>;
  return (
    <div className={`about-koi__item${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="about-koi__toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((prevOpen) => !prevOpen)}
      >
        {head}
        <span className="about-koi__chevron" aria-hidden="true" />
      </button>
      <div id={id} className="about-koi__panel" inert={open ? undefined : ""}>
        <div className="about-koi__panel-inner">
          <p className="about-koi__desc">{description}</p>
        </div>
      </div>
    </div>
  );
}
