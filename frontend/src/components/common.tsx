import { useEffect, useRef, type ReactNode } from "react";
import {
  Book, Brain, Calculator, ChartColumn, CircleCheck, CircleDashed, CircleDot, Code, FlaskConical, Globe, Info, Scale,
  type LucideIcon,
} from "lucide-react";
import type { Concept } from "../types";
import { announce, useAnnounce } from "../announce";

export const COURSE_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  chart: { icon: ChartColumn, label: "Γράφημα" },
  book: { icon: Book, label: "Βιβλίο" },
  flask: { icon: FlaskConical, label: "Επιστήμη" },
  calculator: { icon: Calculator, label: "Αριθμοί" },
  brain: { icon: Brain, label: "Ψυχολογία" },
  globe: { icon: Globe, label: "Κόσμος" },
  scale: { icon: Scale, label: "Δίκαιο" },
  code: { icon: Code, label: "Υπολογιστές" },
};

export function CourseIcon({ name }: { name: string }) {
  const Icon = (COURSE_ICONS[name] ?? COURSE_ICONS.book).icon;
  return <Icon aria-hidden="true" className="course-icon" />;
}

// What each level changes. Only learning support: never letters, spacing, colours, voice or motion.
export const LEVELS: Record<number, { name: string; description: string }> = {
  1: {
    name: "Βήμα - Βήμα καθοδήγηση",
    description: "Έξυπνο κείμενο σε μικρά κομμάτια, με εικόνα και παράδειγμα. Οι δύσκολες λέξεις εξηγούνται μέσα στο κείμενο. Ερωτήσεις με 2 επιλογές.",
  },
  2: {
    name: "Με μειωμένη εξωτερική καθοδήγηση",
    description: "Έξυπνο κείμενο σε μεγαλύτερα κομμάτια. Εικόνες μόνο στα δύσκολα. Πατάς μια λέξη για να δεις τι σημαίνει. Ερωτήσεις με 3 επιλογές.",
  },
  // 3 («Από το πρωτότυπο») was removed: the levels are 1, 2 and 4.
  4: {
    name: "Αυτοκατευθυνόμενη μάθηση",
    description: "Η αρχική μορφή, χωρίς προσθήκες. Γράφεις τα βασικά σημεία ή μια δική σου ερώτηση. Βοήθεια μόνο όταν τη ζητήσεις.",
  },
};

/** The levels in order, for lists and the staircase picture. */
export const LEVEL_ORDER = [1, 2, 4];

/** Support level shown with text AND a staircase picture (never colour alone). */
export function LevelSteps({ level, compact = false }: { level: number; compact?: boolean }) {
  return (
    <div className="level">
      <svg className="level-steps" viewBox="0 0 64 40" aria-hidden="true">
        {LEVEL_ORDER.map((n, i) => (
          <rect
            key={n}
            x={i * 21 + 1}
            y={40 - (i + 1) * 13}
            width={19}
            height={(i + 1) * 13}
            rx={2}
            className={n <= level ? "step-on" : "step-off"}
          />
        ))}
      </svg>
      <span>
        <strong>Τρόπος μελέτης:</strong> {LEVELS[level]?.name}
        {!compact && <span className="level-desc">{LEVELS[level]?.description}</span>}
      </span>
    </div>
  );
}

export function Pictogram({ name, alt, className }: { name: string; alt: string; className?: string }) {
  return <img className={`picto ${className ?? ""}`} src={`/pictos/${name}.svg`} alt={alt} width={400} height={240} />;
}

type Tone = "info" | "success" | "calm" | "error";

export function Notice({ tone = "info", icon: Icon = Info, children, live = false }: {
  tone?: Tone;
  icon?: LucideIcon;
  children: ReactNode;
  live?: boolean;
}) {
  // Errors are alerts. Other live notices speak through the app's one live region (announce.tsx),
  // because a role="status" that appears together with its text is often not read.
  const box = useRef<HTMLDivElement>(null);
  const said = useRef<string | null>(null);
  useEffect(() => {
    if (!live || tone === "error") return;
    const text = box.current?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (text && text !== said.current) {
      said.current = text;
      announce(text);
    }
  });
  return (
    <div ref={box} className={`notice notice-${tone}`} role={live && tone === "error" ? "alert" : undefined}>
      <Icon aria-hidden="true" className="notice-icon" />
      <div>{children}</div>
    </div>
  );
}

export function Loading({ text = "Φορτώνει..." }: { text?: string }) {
  useAnnounce(text);
  return (
    <p className="loading">
      {text}
    </p>
  );
}

const CONCEPT_ICONS = { learning: CircleDashed, almost: CircleDot, known: CircleCheck };

/** Each concept with words and an icon: "Το μαθαίνεις", "Σχεδόν το ξέρεις", "Το ξέρεις". Never a percentage. */
/** `learned` ("Το έμαθες") is put before each known concept's `learned_in` ("στην ενότητα 2.2"). */
export function ConceptList({ concepts, learned }: { concepts: Concept[]; learned?: string }) {
  if (!concepts.length) return null;
  return (
    <ul className="concepts">
      {concepts.map((c) => {
        const Icon = CONCEPT_ICONS[c.label_key];
        return (
          <li key={c.concept} className={`concept concept-${c.label_key}`}>
            <Icon aria-hidden="true" />
            <span className="concept-name">{c.concept}</span>
            <span className="concept-label">{c.label}</span>
            {learned && c.learned_in && <span className="concept-where">{learned} {c.learned_in}</span>}
          </li>
        );
      })}
    </ul>
  );
}
