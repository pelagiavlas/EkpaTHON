import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, Contrast, Footprints, Gauge, MoveVertical, Type, Volume2, type LucideIcon } from "lucide-react";
import { api } from "../api";
import { Screen } from "../components/Screen";
import { useSettings } from "../settings";
import { useSpeech } from "../speech";
import type { Settings } from "../types";
import { OptionGroup } from "./Settings";

// First use: only what helps to read and to listen. Nothing else is asked, and only the chosen
// settings are kept. Everything can be changed later in Settings.

const SAMPLE = "Ρωτάς λίγους ανθρώπους. Αυτοί λέγονται δείγμα. Από αυτούς βγαίνουν συμπεράσματα για όλους.";

interface Step<T extends string | number | boolean = string | number | boolean> {
  key: keyof Settings;
  question: string;
  explain: string;
  icon: LucideIcon;
  options: { value: T; label: string }[];
  preview?: ReactNode;
  when?: (s: Settings) => boolean;
}

const yesNo = [
  { value: true, label: "Ναι" },
  { value: false, label: "Όχι" },
];

const STEPS: Step[] = [
  {
    key: "readAloud",
    question: "Σε βοηθά να ακούς το κείμενο;",
    explain: "Αν ναι, σε κάθε οθόνη υπάρχει το κουμπί «Άκου». Η εφαρμογή διαβάζει φωναχτά το κείμενο και τις ερωτήσεις.",
    icon: Volume2,
    options: yesNo,
  },
  {
    key: "autoRead",
    question: "Να διαβάζει μόνο του κάθε νέα οθόνη;",
    explain: "Αν όχι, διαβάζει μόνο όταν πατάς «Άκου».",
    icon: Volume2,
    options: yesNo,
    when: (s) => s.readAloud,
  },
  {
    key: "voiceRate",
    question: "Πόσο γρήγορα να μιλάει η φωνή;",
    explain: "Με το κουμπί «Δοκίμασε τη φωνή» ακούς πώς είναι.",
    icon: Gauge,
    options: [
      { value: 0.7, label: "Αργά" },
      { value: 0.9, label: "Κανονικά" },
      { value: 1.1, label: "Γρήγορα" },
    ],
    when: (s) => s.readAloud,
  },
  {
    key: "fontScale",
    question: "Τι μέγεθος γράμματα διαβάζεις πιο εύκολα;",
    explain: "Το δείγμα από κάτω αλλάζει μόλις διαλέξεις.",
    icon: Type,
    options: [
      { value: 1, label: "Κανονικά" },
      { value: 1.25, label: "Μεγάλα" },
      { value: 1.5, label: "Πολύ μεγάλα" },
      { value: 1.75, label: "Τεράστια" },
    ],
    preview: <p className="preview">{SAMPLE}</p>,
  },
  {
    key: "lineSpacing",
    question: "Πόσο χώρο θέλεις ανάμεσα στις γραμμές;",
    explain: "Με περισσότερο χώρο, οι γραμμές δεν μπερδεύονται.",
    icon: MoveVertical,
    options: [
      { value: 1.6, label: "Κανονικό" },
      { value: 2, label: "Περισσότερο" },
      { value: 2.4, label: "Πολύ" },
    ],
    preview: <p className="preview">{SAMPLE}</p>,
  },
  {
    key: "highContrast",
    question: "Θέλεις πιο έντονα χρώματα;",
    explain: "Μαύρο φόντο με άσπρα και κίτρινα γράμματα. Κάποιοι διαβάζουν έτσι πιο εύκολα.",
    icon: Contrast,
    options: yesNo,
  },
  {
    key: "reducedMotion",
    question: "Σε ενοχλεί όταν κάτι κινείται στην οθόνη;",
    explain: "Αν ναι, σταματούν και οι μικρές μεταβάσεις.",
    icon: Footprints,
    options: yesNo,
  },
];

/** Questions about reading and listening, before anything else. Never about level, knowledge or diagnosis. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const { settings, update } = useSettings();
  const speech = useSpeech();
  const navigate = useNavigate();
  const [index, setIndex] = useState(-1);
  const steps = STEPS.filter((s) => !s.when || s.when(settings));

  const finish = async () => {
    await api.put("/start/needs", {}).catch(() => undefined);
    onDone();
    navigate("/", { replace: true });
  };

  if (index === -1) {
    const intro = "Λίγες ερωτήσεις για το τι σε βοηθά να διαβάζεις και να ακούς. Μπορείς να τα αλλάξεις όποτε θέλεις, στις Ρυθμίσεις.";
    return (
      <Screen title="Καλώς ήρθες" hideNav listen={[{ text: `Καλώς ήρθες. ${intro}` }]}>
        <p className="lead">Λίγες ερωτήσεις για το τι σε βοηθά να διαβάζεις και να ακούς.</p>
        <p>Μπορείς να τα αλλάξεις όποτε θέλεις, στις Ρυθμίσεις.</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => setIndex(0)}>
            <ChevronRight aria-hidden="true" />
            Ξεκίνα
          </button>
          <button type="button" className="btn" onClick={finish}>
            Συνέχεια χωρίς αλλαγές
          </button>
        </div>
      </Screen>
    );
  }

  if (index >= steps.length) {
    return (
      <Screen title="Έτοιμο" hideNav back={() => setIndex(steps.length - 1)} listen={[{ text: "Έτοιμο. Οι ρυθμίσεις σου αποθηκεύτηκαν." }]}>
        <p className="lead">Οι ρυθμίσεις σου αποθηκεύτηκαν.</p>
        <p>Μπορείς να τις αλλάξεις όποτε θέλεις, στις Ρυθμίσεις.</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={finish}>
            <Check aria-hidden="true" />
            Συνέχεια
          </button>
        </div>
      </Screen>
    );
  }

  const step = steps[index];
  const Icon = step.icon;
  const value = settings[step.key] as string | number | boolean;
  return (
    <Screen
      title={step.question}
      hideNav
      back={() => setIndex(index - 1)}
      autoRead={settings.readAloud && settings.autoRead}
      listen={[{ text: `${step.question} ${step.explain} Οι επιλογές είναι: ${step.options.map((o) => o.label).join(", ")}.` }]}
    >
      <p className="step-count">Ερώτηση {index + 1} από {steps.length}</p>
      <Icon aria-hidden="true" className="hero-icon" />
      <p>{step.explain}</p>
      <OptionGroup legend={step.question} name={step.key} value={value} options={step.options}
        onChange={(v) => update({ [step.key]: v } as Partial<Settings>)} />
      {step.preview}
      {step.key === "voiceRate" && speech.supported && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => speech.speak(`Έτσι ακούγεται η φωνή. ${SAMPLE}`)}>
            <Volume2 aria-hidden="true" />
            Δοκίμασε τη φωνή
          </button>
        </div>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => setIndex(index + 1)}>
          <ChevronRight aria-hidden="true" />
          Συνέχεια
        </button>
      </div>
    </Screen>
  );
}
