import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, ChevronRight, Contrast, Footprints, MoveVertical, Type, UserRound, Volume2, type LucideIcon } from "lucide-react";
import { Screen } from "../components/Screen";
import { LogoCard } from "../components/Logo";
import { MascotDisc } from "../components/Mascot";
import { Notice } from "../components/common";
import { OptionGroup, onOff } from "../components/OptionGroup";
import { useSettings } from "../settings";
import { useSpeech } from "../speech";
import type { Settings } from "../types";
import { NO_GREEK_VOICE, RateChoice } from "./Settings";

// First use: only what helps to read and to listen. Never about level, knowledge or diagnosis.
// The student can answer alone, or skip; everything can be changed later in Settings.
// Done means settings.onboarded, so the one-time tip in «Μαθήματα» is not shown again.

type Colours = "light" | "soft" | "dark" | "contrast";

interface Step {
  key: string;
  question: string;
  explain: string;
  icon: LucideIcon;
  when?: (s: Settings, hasGreek: boolean) => boolean;
}

const STEPS: Step[] = [
  { key: "readAloud", question: "Σε βοηθά να ακούς το κείμενο;", icon: Volume2,
    explain: "Αν ναι, σε κάθε οθόνη υπάρχει το κουμπί «Άκου». Η εφαρμογή διαβάζει φωναχτά το κείμενο και τις ερωτήσεις." },
  { key: "autoRead", question: "Να διαβάζει μόνο του κάθε νέα οθόνη;", icon: Volume2,
    explain: "Αν όχι, διαβάζει μόνο όταν πατάς «Άκου».", when: (s, greek) => s.readAloud && greek },
  { key: "rate", question: "Πόσο γρήγορα να μιλάει η φωνή;", icon: Volume2,
    explain: "Με το κουμπί «Δοκίμασε την ταχύτητα» ακούς πώς είναι.", when: (s, greek) => s.readAloud && greek },
  { key: "fontScale", question: "Τι μέγεθος γράμματα διαβάζεις πιο εύκολα;", icon: Type,
    explain: "Τα γράμματα της οθόνης αλλάζουν μόλις διαλέξεις." },
  { key: "lineSpacing", question: "Πόσο χώρο θέλεις ανάμεσα στις γραμμές;", icon: MoveVertical,
    explain: "Με περισσότερο χώρο, οι γραμμές δεν μπερδεύονται." },
  { key: "colours", question: "Ποια χρώματα σε ξεκουράζουν;", icon: Contrast,
    explain: "Κάποιοι διαβάζουν πιο εύκολα με κρεμ ή σκούρο φόντο." },
  { key: "reducedMotion", question: "Σε ενοχλεί όταν κάτι κινείται στην οθόνη;", icon: Footprints,
    explain: "Αν ναι, σταματούν και οι μικρές μεταβάσεις." },
];

/** Questions about reading and listening, before anything else (the first screen of the app). */
export function Welcome() {
  const { settings, update } = useSettings();
  const speech = useSpeech();
  const navigate = useNavigate();
  const [index, setIndex] = useState(-1);
  const steps = STEPS.filter((s) => !s.when || s.when(settings, speech.hasGreek));

  const finish = async () => {
    await update({ onboarded: true });
    navigate("/", { replace: true });
  };

  if (index === -1) {
    const intro = "Λίγες ερωτήσεις για το τι σε βοηθά να διαβάζεις και να ακούς. Μπορείς να τα αλλάξεις όποτε θέλεις, στις Ρυθμίσεις.";
    return (
      <Screen title="Καλώς ήρθες" hideNav listen={[{ text: `Καλώς ήρθες. ${intro}` }]} aside={<MascotDisc pose="wave" className="mascot-big" />}>
        <p className="brand"><LogoCard /><span className="brand-name">Study Buddy</span></p>
        <p className="lead">Λίγες ερωτήσεις για το τι σε βοηθά να διαβάζεις και να ακούς.</p>
        <p>Δεν υπάρχουν σωστές απαντήσεις. Μπορείς να τα αλλάξεις όποτε θέλεις, στις Ρυθμίσεις.</p>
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
        <Notice icon={UserRound}>
          <p>Αν θέλεις, μπορείς να δοκιμάσεις την εφαρμογή μαζί με έναν άνθρωπο που εμπιστεύεσαι.</p>
          <p>
            <Link className="text-link" to="/setup-together" onClick={() => update({ onboarded: true })}>
              Θέλω να τη δοκιμάσω μαζί με κάποιον
            </Link>
          </p>
        </Notice>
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
  const colours: Colours = settings.highContrast ? "contrast" : settings.colorTheme;
  return (
    <Screen
      title={step.question}
      hideNav
      back={() => setIndex(index - 1)}
      autoRead={settings.readAloud && settings.autoRead}
      listen={[{ text: `${step.question} ${step.explain}` }]}
    >
      <p className="step-count">Ερώτηση {index + 1} από {steps.length}</p>
      <Icon aria-hidden="true" className="hero-icon" />
      <p>{step.explain}</p>
      {step.key === "readAloud" && (
        <>
          <OptionGroup legend={step.question} name="welcome-read" value={settings.readAloud}
            onChange={(v) => update({ readAloud: v })} options={onOff} />
          {settings.readAloud && speech.supported && !speech.hasGreek && <Notice tone="calm"><p>{NO_GREEK_VOICE}</p></Notice>}
        </>
      )}
      {step.key === "autoRead" && (
        <OptionGroup legend={step.question} name="welcome-auto" value={settings.autoRead}
          onChange={(v) => update({ autoRead: v })} options={onOff} />
      )}
      {step.key === "rate" && <RateChoice legend={step.question} />}
      {step.key === "fontScale" && (
        <OptionGroup legend={step.question} name="welcome-font" value={settings.fontScale}
          onChange={(v) => update({ fontScale: v })}
          options={[
            { value: 1, label: "Κανονικά" },
            { value: 1.25, label: "Μεγάλα" },
            { value: 1.5, label: "Πολύ μεγάλα" },
            { value: 1.75, label: "Τεράστια" },
          ]} />
      )}
      {step.key === "lineSpacing" && (
        <OptionGroup legend={step.question} name="welcome-spacing" value={settings.lineSpacing}
          onChange={(v) => update({ lineSpacing: v })}
          options={[
            { value: 1.6, label: "Κανονικό" },
            { value: 2, label: "Περισσότερο" },
            { value: 2.4, label: "Πολύ" },
          ]} />
      )}
      {step.key === "colours" && (
        <OptionGroup legend={step.question} name="welcome-colours" value={colours}
          onChange={(v) => update(v === "contrast" ? { highContrast: true } : { highContrast: false, colorTheme: v })}
          options={[
            { value: "light", label: "Φωτεινά: άσπρο φόντο, σκούρα γράμματα" },
            { value: "soft", label: "Απαλά: κρεμ φόντο, σκούρα γράμματα" },
            { value: "dark", label: "Σκούρα: σκούρο γκρι φόντο, ανοιχτά γράμματα" },
            { value: "contrast", label: "Έντονη αντίθεση: μαύρο φόντο, άσπρα και κίτρινα γράμματα" },
          ]} />
      )}
      {step.key === "reducedMotion" && (
        <OptionGroup legend={step.question} name="welcome-motion" value={settings.reducedMotion}
          onChange={(v) => update({ reducedMotion: v })} options={onOff} />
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
