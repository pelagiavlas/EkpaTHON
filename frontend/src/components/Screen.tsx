import { useEffect, useRef, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, BookOpen, ChartColumn, MessageCircle, Settings as SettingsIcon, Square, Sun, Volume2 } from "lucide-react";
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
  children: ReactNode;
}

export function Screen({ title, back, listen, autoRead = false, hideNav = false, children }: ScreenProps) {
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
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {place && <p className="step-count place">Ενότητα {place}</p>}
        {children}
        {/* Help from a person, last on every student screen, always the same words (WCAG 3.2.6). */}
        {!hideNav && pathname !== "/help" && (
          <p className="help-link">
            <Link className="text-link" to="/help">
              <MessageCircle aria-hidden="true" />
              Χρειάζομαι να μιλήσω με κάποιον
            </Link>
          </p>
        )}
      </main>
      {!hideNav && (
        <nav className="bottomnav" aria-label="Κύριο μενού">
          <NavLink to="/" end>
            <Sun aria-hidden="true" />
            <span>Σήμερα</span>
          </NavLink>
          <Link to="/courses" aria-current={inCourses ? "page" : undefined}>
            <BookOpen aria-hidden="true" />
            <span>Μαθήματα</span>
          </Link>
          <NavLink to="/progress">
            <ChartColumn aria-hidden="true" />
            <span>Πρόοδος</span>
          </NavLink>
          <NavLink to="/settings">
            <SettingsIcon aria-hidden="true" />
            <span>Ρυθμίσεις</span>
          </NavLink>
        </nav>
      )}
    </>
  );
}
