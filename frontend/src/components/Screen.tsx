import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, BookOpen, ChartColumn, Check, MessageCircle, Cog as SettingsIcon, Square, Sun, Volume2, type LucideIcon } from "lucide-react";
import { useSpeech, type SpeechPart } from "../speech";
import { usePlace } from "../place";

interface ScreenProps {
  title: string;
  /** Where "Πίσω" goes. Every screen except the home screen has one, always in the same place. */
  back?: string | (() => void);
  /** What "Άκου" reads. Defaults to the title. */
  listen?: SpeechPart[];
  /** Read the screen aloud when it opens (only if the student wants that). */
  autoRead?: boolean;
  /** Supporter view: no student menu. */
  hideNav?: boolean;
  /** Under the title (e.g. the date on «Σήμερα»). */
  subtitle?: ReactNode;
  /** Next to the title (the mascot in its circle, ui-redesign 9.1). Decorative. */
  aside?: ReactNode;
  children: ReactNode;
}

export function Screen({ title, back, listen, autoRead = false, hideNav = false, subtitle, aside, children }: ScreenProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const speech = useSpeech();
  const parts = listen ?? [{ text: title }];

  const place = usePlace();
  useEffect(() => {
    heading.current?.focus();
  }, [title]);
  useEffect(() => {
    document.title = place ? `${title} · ${place} · Study Buddy` : `${title} · Study Buddy`;
  }, [title, place]);
  // «Μαθήματα» is where the student is while inside a course, a chapter or a section.
  const inCourses = /^\/(courses|chapters|sections)(\/|$)/.test(pathname);

  const autoKey = autoRead ? parts.map((p) => p.text).join("|") : "";
  useEffect(() => {
    if (autoKey && speech.enabled) speech.speak(parts);
    // Only when the content to read changes.
  }, [autoKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          {back ? (
            <button type="button" className="btn btn-quiet" onClick={() => (typeof back === "string" ? navigate(back) : back())}>
              <ArrowLeft aria-hidden="true" />
              <span>Πίσω</span>
            </button>
          ) : (
            <span className="topbar-spacer" />
          )}
          {speech.enabled && (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => (speech.speaking ? speech.stop() : speech.speak(parts))}
            >
              {speech.speaking ? <Square aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
              <span>{speech.speaking ? "Σταμάτα" : "Άκου"}</span>
            </button>
          )}
        </div>
      </header>
      <main id="main" className="main">
        {subtitle || aside ? (
          <div className="screen-head">
            <div className="screen-head-text">
              <h1 ref={heading} tabIndex={-1}>{title}</h1>
              {subtitle && <p className="step-count">{subtitle}</p>}
            </div>
            {aside}
          </div>
        ) : (
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
        )}
        {place && <p className="step-count place">Ενότητα {place}</p>}
        {children}
      </main>
      {!hideNav && <BottomNav inCourses={inCourses} />}
    </>
  );
}

const MENU: { to: string; word: string; icon: LucideIcon; end?: boolean }[] = [
  { to: "/", word: "Σήμερα", icon: Sun, end: true },
  { to: "/courses", word: "Μαθήματα", icon: BookOpen },
  { to: "/progress", word: "Πρόοδος", icon: ChartColumn },
  { to: "/settings", word: "Ρυθμίσεις", icon: SettingsIcon },
  // Help from a person: in the same place on every screen (WCAG 3.2.6).
  { to: "/help", word: "Μίλα με κάποιον", icon: MessageCircle },
];

/** Below this width (in letters of the menu itself) the words do not fit side by side:
 *  the menu becomes a list at the end of the page (ui-redesign 6.1). The same numbers as the
 *  container queries in styles.css. */
const BAR_MIN_EM = 20;
const FLOATING_MIN_EM = 40;

/** Mirrors the container query: when the menu is a list it stops being fixed, so the page needs to know. */
function useMenuAsList() {
  const nav = useRef<HTMLElement>(null);
  const [asList, setAsList] = useState(false);
  useEffect(() => {
    const el = nav.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const check = () => {
      const em = el.getBoundingClientRect().width / parseFloat(getComputedStyle(el).fontSize);
      setAsList(em <= (window.innerWidth >= 900 ? FLOATING_MIN_EM : BAR_MIN_EM));
    };
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("nav-as-list", asList);
    return () => document.documentElement.classList.remove("nav-as-list");
  }, [asList]);
  return { nav, asList };
}

function BottomNav({ inCourses }: { inCourses: boolean }) {
  const { nav, asList } = useMenuAsList();
  return (
    <nav ref={nav} className={`bottomnav ${asList ? "is-list" : ""}`} aria-label="Κύριο μενού">
      <ul className="bottomnav-list">
        {MENU.map(({ to, word, icon: Icon, end }) => {
          const inside = (
            <>
              <span className="nav-pill">
                <Icon aria-hidden="true" className="nav-icon" />
                <Check aria-hidden="true" className="nav-check" />
              </span>
              <span className={`nav-word ${word.includes(" ") ? "nav-word-two" : ""}`}>{word}</span>
            </>
          );
          return (
            <li key={to}>
              {to === "/courses"
                ? <Link to={to} aria-current={inCourses ? "page" : undefined}>{inside}</Link>
                : <NavLink to={to} end={end}>{inside}</NavLink>}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
