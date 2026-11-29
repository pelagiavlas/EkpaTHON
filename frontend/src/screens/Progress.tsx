import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BookA, ChevronRight, CircleCheck, Info, TrendingDown } from "lucide-react";
import { Screen } from "../components/Screen";
import { fullDate, onDate } from "../dates";
import { ConceptList, CourseIcon, Loading, Notice } from "../components/common";
import { useSettings } from "../settings";
import type { CourseProgress, CourseSummary, Progress } from "../types";
import { useLoad } from "../useLoad";

// Every date: day, date, month, year (WCAG 3.1.4), from dates.ts.
const num = (x: number) => x.toLocaleString("el-GR", { maximumFractionDigits: 1 });

/** Plain words instead of decimals (WCAG 3.1.5): "περίπου 1 υπόδειξη σε κάθε ερώτηση".
 *  The exact numbers stay in the table under the chart. */
export function aboutHints(x: number): string {
  const n = Math.round(x);
  const about = Number.isInteger(x) ? "" : "περίπου ";
  if (n === 0) return x === 0 ? "καμία υπόδειξη" : "σχεδόν καμία υπόδειξη";
  return `${about}${n} ${n === 1 ? "υπόδειξη" : "υποδείξεις"} σε κάθε ερώτηση`;
}
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const AboutHints = (x: number) => cap(aboutHints(x));

/** Daily bars: hints per question. One series, so no legend. Every word is HTML, so it grows with the
 *  letter-size setting (WCAG 1.4.4); the SVG has only lines and bars. Hovering shows a day; the table
 *  under it is the way for the keyboard and screen readers. */
function DailyChart({ course }: { course: CourseProgress }) {
  const [active, setActive] = useState<number | null>(null);
  const days = course.days;
  const W = 640, H = 200, left = 4, bottom = 4, top = 8;
  const plotW = W - left - 8, plotH = H - top - bottom;
  const max = 4;
  const slot = plotW / Math.max(days.length, 1);

  // The pop-up closes with Escape and stays inside the chart at any letter size (WCAG 1.4.13, 1.4.10).
  const box = useRef<HTMLDivElement>(null);
  const tipBox = useRef<HTMLDivElement>(null);
  const [tipLeft, setTipLeft] = useState(0);
  useEffect(() => {
    if (active === null) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setActive(null);
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [active]);
  useLayoutEffect(() => {
    if (active === null || !box.current || !tipBox.current) return;
    const width = box.current.clientWidth;
    const tip = tipBox.current.offsetWidth;
    const centre = ((left + (active + 0.5) * slot) / W) * width;
    setTipLeft(Math.max(0, Math.min(width - tip, centre - tip / 2)));
  }, [active, slot]);

  if (days.length < 2) return null;
  const barW = Math.min(28, slot - 2);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const titleId = `chart-title-${course.id}`;
  const tip = active !== null ? days[active] : null;

  return (
    <figure className="chart">
      <figcaption id={titleId} className="chart-title">
        Υποδείξεις ανά ερώτηση, κάθε μέρα
      </figcaption>
      <div className="chart-box" ref={box} onMouseLeave={() => setActive(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId}
          aria-describedby={`chart-summary-${course.id}`}>
          {[0, 1, 2, 3, 4].map((v) => (
            <line key={v} x1={left} x2={W - 4} y1={y(v)} y2={y(v)} className="grid" />
          ))}
          {days.map((d, i) => {
            const x = left + i * slot + (slot - barW) / 2;
            const h = Math.max(2, (d.hints_per_question / max) * plotH);
            const r = Math.min(4, barW / 2, h);
            const yTop = top + plotH - h;
            const path = `M${x},${top + plotH} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${top + plotH} Z`;
            return (
              <g key={d.day} className="day" onMouseEnter={() => setActive(i)}>
                <rect x={left + i * slot} y={top} width={slot} height={plotH} fill="transparent" />
                <path d={path} className={`bar ${active === i ? "bar-active" : ""}`} />
              </g>
            );
          })}
        </svg>
        {tip && (
          <div className="tooltip" ref={tipBox} style={{ left: tipLeft }}>
            <strong>{fullDate(tip.day)}</strong>
            <span>{AboutHints(tip.hints_per_question)}</span>
            <span>{tip.questions} ερωτήσεις</span>
          </div>
        )}
      </div>
      <p className="chart-axis" aria-hidden="true">
        <span>{fullDate(days[0].day)}</span>
        <span>{fullDate(days[days.length - 1].day)}</span>
      </p>
      <p id={`chart-summary-${course.id}`} className="chart-summary">
        {cap(onDate(days[0].day))}: {aboutHints(days[0].hints_per_question)},
        {" "}ενώ {onDate(days[days.length - 1].day)}: {aboutHints(days[days.length - 1].hints_per_question)}.
      </p>
      <details className="table-view">
        <summary className="btn">Δες τα νούμερα σε πίνακα</summary>
        <table>
          <caption className="sr-only">Υποδείξεις ανά ερώτηση, κάθε μέρα</caption>
          <thead>
            <tr><th scope="col">Μέρα</th><th scope="col">Ερωτήσεις</th><th scope="col">Υποδείξεις ανά ερώτηση</th></tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <th scope="row">{fullDate(d.day)}</th>
                <td>{d.questions}</td>
                <td>{num(d.hints_per_question)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function SimulatedBanner() {
  return (
    <Notice tone="info" icon={Info}>
      <p>
        <strong>Προσομοιωμένα δεδομένα.</strong> Αυτά τα νούμερα φτιάχτηκαν για την παρουσίαση. Δεν είναι πραγματική χρήση.
      </p>
    </Notice>
  );
}

// --- /progress: one sentence for all courses, the latest milestone, one card per course ------

function CourseCard({ course, to }: { course: CourseSummary; to: string }) {
  return (
    <section className="panel course-progress" aria-labelledby={`course-${course.id}`}>
      <h2 id={`course-${course.id}`} className="with-icon">
        <CourseIcon name={course.icon} />
        {course.name}
      </h2>
      <Link className="btn" to={to}>
        Δες λεπτομέρειες για το μάθημα {course.name}
        <ChevronRight aria-hidden="true" />
      </Link>
    </section>
  );
}

function ProgressBody({ data, detailsPath }: { data: Progress; detailsPath: (id: number) => string }) {
  return (
    <>
      {data.simulated && <SimulatedBanner />}
      <p className="bubble lead">{data.message}</p>
      {data.courses.map((c) => (
        <CourseCard key={c.id} course={c} to={detailsPath(c.id)} />
      ))}
    </>
  );
}

export function ProgressScreen() {
  const { data, error } = useLoad<Progress>("/progress");
  const { settings } = useSettings();
  return (
    <Screen
      title="Η πρόοδός μου"
      back="/"
      autoRead={settings.autoRead && !!data}
      listen={data ? [{ text: data.message }, ...data.courses.map((c) => ({ text: `${c.name}. ${c.message}` }))] : undefined}
    >
      {error && <Notice tone="error" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && <ProgressBody data={data} detailsPath={(id) => `/progress/${id}`} />}
      {data && (
        <p>
          <Link className="text-link" to="/words"><BookA aria-hidden="true" />Οι λέξεις μου</Link>
        </p>
      )}
    </Screen>
  );
}

// --- /progress/{course}: the details of one course ---------------------------------------------

function CourseDetails({ course, impersonal = false }: { course: CourseProgress; impersonal?: boolean }) {
  const less = course.message.includes("λιγότερη");
  return (
    <>
      {course.simulated && <SimulatedBanner />}
      <Notice tone={less ? "success" : "info"} icon={less ? TrendingDown : Info}>
        <p>{course.message}</p>
      </Notice>

      <h2>Βοήθεια κάθε μέρα</h2>
      {course.enough_days ? (
        <DailyChart course={course} />
      ) : (
        <p>{impersonal ? "Χρειάζονται λίγες ακόμα μέρες για να φανεί γράφημα." : "Μάζεψε λίγες ακόμα μέρες για να δεις γράφημα."}</p>
      )}

      {course.concepts.length > 0 && (
        <>
          <h2>Έννοιες</h2>
          <ConceptList concepts={course.concepts} learned={impersonal ? "Το έμαθε" : "Το έμαθες"} />
        </>
      )}

      {course.level_history.length > 0 && (
        <details className="level-changes">
          <summary className="btn">Πορεία μελέτης</summary>
          <ul className="history">
            {course.level_history.map((h) => (
              <li key={`${h.at}-${h.section}`}>
                <CircleCheck aria-hidden="true" />
                {fullDate(h.at)}, {h.section}: {h.to_level > h.from_level
                  ? (impersonal ? "προχώρησε ένα βήμα" : "προχώρησες ένα βήμα")
                  : (impersonal ? "το πήρε πιο σιγά, για να το δει πιο προσεκτικά" : "το πήρες πιο σιγά, για να το δεις πιο προσεκτικά")}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function CourseProgressScreen() {
  const { id } = useParams();
  const { data, error } = useLoad<CourseProgress>(`/progress/${id}`);
  const { settings } = useSettings();
  return (
    <Screen
      title={data?.name ?? "Πρόοδος μαθήματος"}
      back="/progress"
      autoRead={settings.autoRead && !!data}
      listen={data ? [{ text: data.message }] : undefined}
    >
      {error && <Notice tone="error" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && <CourseDetails course={data} />}
    </Screen>
  );
}

// --- what a supporter sees, only with the student's consent ------------------------------------

/** Levels and help per course; never single answers. */
export function SharedProgress() {
  const { token } = useParams();
  const { data, error } = useLoad<Progress>(`/shared/${token}`);
  return (
    <Screen title="Κοινή πρόοδος" hideNav>
      <p>Αυτή η σελίδα δείχνει μόνο την πρόοδο ανά μάθημα. Δεν δείχνει απαντήσεις.</p>
      <p>Το άτομο που σας έδωσε τον σύνδεσμο μπορεί να σταματήσει την πρόσβαση όποτε θέλει.</p>
      <p>
        <Link className="text-link" to={`/shared/${token}/review`}>
          Έλεγχος περιεχομένου: ό,τι δεν του φάνηκε σωστό και οι λέξεις που δεν ήξερε
        </Link>
      </p>
      <p>
        <Link className="text-link" to={`/shared/${token}/forum`}>Ερωτήσεις του φοιτητή προς εσάς</Link>
      </p>
      {error && <Notice tone="calm" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && <ProgressBody data={data} detailsPath={(id) => `/shared/${token}/progress/${id}`} />}
    </Screen>
  );
}

export function SharedCourseProgress() {
  const { token, id } = useParams();
  const { data, error } = useLoad<CourseProgress>(`/shared/${token}/progress/${id}`);
  return (
    <Screen title={data?.name ?? "Πρόοδος μαθήματος"} hideNav back={`/shared/${token}`}>
      {error && <Notice tone="calm" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && <CourseDetails course={data} impersonal />}
    </Screen>
  );
}
