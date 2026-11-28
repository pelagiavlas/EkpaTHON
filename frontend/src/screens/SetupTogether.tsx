// Step 7: optional set-up together with a person the student trusts. Opened from the first-use
// tip, never forced: one question per screen, the student chooses, everything can change later.
// No diagnosis is asked: only what helps.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, Copy, UserRound } from "lucide-react";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { Notice } from "../components/common";
import { OptionGroup, onOff } from "../components/OptionGroup";
import { useSettings } from "../settings";
import { useSpeech } from "../speech";
import { NO_GREEK_VOICE, RateChoice } from "./Settings";
import type { Supporter } from "../types";

const STEPS = 4;
const SAMPLE = "Ρωτάμε λίγους ανθρώπους. Αυτοί λέγονται δείγμα.";
type Colours = "light" | "soft" | "dark" | "contrast";

export function SetupTogether() {
  const navigate = useNavigate();
  const { settings, update } = useSettings();
  const speech = useSpeech();
  const [step, setStep] = useState(0);

  const next = () => setStep(step + 1);
  const back = step === 0 ? "/courses" : () => setStep(step - 1);
  const finish = async () => {
    await update({ onboarded: true });
    navigate("/", { replace: true });
  };
  const count = step >= 1 && step <= STEPS && <p className="step-count">Ερώτηση {step} από {STEPS}</p>;
  const nextButton = (
    <div className="actions">
      <button type="button" className="btn btn-primary" onClick={next}>
        <ChevronRight aria-hidden="true" />
        Συνέχεια
      </button>
    </div>
  );

  if (step === 0) {
    return (
      <Screen title="Ρύθμιση μαζί με κάποιον" back={back} hideNav>
        <p className="lead">Μπορείς να ρυθμίσεις την εφαρμογή μαζί με έναν άνθρωπο που εμπιστεύεσαι.</p>
        <p>Είναι {STEPS} ερωτήσεις. Μπορείς να τις αλλάξεις όποτε θέλεις, στις Ρυθμίσεις.</p>
        <Notice icon={UserRound}>
          <p>
            <strong>Για τον άνθρωπο που βοηθά:</strong> αφήστε τον φοιτητή να διαλέξει. Δεν υπάρχουν σωστές απαντήσεις,
            και η εφαρμογή δεν ρωτά ποτέ για διάγνωση.
          </p>
        </Notice>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={next}>
            <Check aria-hidden="true" />
            Ξεκίνα
          </button>
        </div>
      </Screen>
    );
  }

  if (step === 1) {
    return (
      <Screen title="Ποιο μέγεθος γραμμάτων διαβάζεις πιο εύκολα;" back={back} hideNav>
        {count}
        <OptionGroup legend="Μέγεθος γραμμάτων" name="setup-font" value={settings.fontScale}
          onChange={(v) => update({ fontScale: v })}
          options={[
            { value: 1, label: "Κανονικά" },
            { value: 1.25, label: "Μεγάλα" },
            { value: 1.5, label: "Πολύ μεγάλα" },
            { value: 1.75, label: "Τεράστια" },
          ]} />
        <p className="preview">Δείγμα: {SAMPLE}</p>
        {nextButton}
      </Screen>
    );
  }

  if (step === 2) {
    const colours: Colours = settings.highContrast ? "contrast" : settings.colorTheme;
    return (
      <Screen title="Ποια χρώματα σε ξεκουράζουν;" back={back} hideNav>
        {count}
        <OptionGroup legend="Χρώματα" name="setup-colours" value={colours}
          onChange={(v) => update(v === "contrast" ? { highContrast: true } : { highContrast: false, colorTheme: v })}
          options={[
            { value: "light", label: "Φωτεινά: άσπρο φόντο, σκούρα γράμματα" },
            { value: "soft", label: "Απαλά: κρεμ φόντο, σκούρα γράμματα" },
            { value: "dark", label: "Σκούρα: σκούρο γκρι φόντο, ανοιχτά γράμματα" },
            { value: "contrast", label: "Έντονη αντίθεση: μαύρο φόντο, άσπρα και κίτρινα γράμματα" },
          ]} />
        <p className="preview">Δείγμα: {SAMPLE}</p>
        {nextButton}
      </Screen>
    );
  }

  if (step === 3) {
    return (
      <Screen title="Σε βοηθά να ακούς το κείμενο;" back={back} hideNav>
        {count}
        <OptionGroup legend="Κουμπί «Άκου» σε κάθε οθόνη" name="setup-read" value={settings.readAloud}
          onChange={(v) => update({ readAloud: v })} options={onOff} />
        {settings.readAloud && speech.hasGreek && (
          <>
            <RateChoice legend="Πόσο γρήγορα να μιλά;" />
            <OptionGroup legend="Να διαβάζει μόνο του κάθε νέα οθόνη;" name="setup-auto" value={settings.autoRead}
              onChange={(v) => update({ autoRead: v })} options={onOff} />
          </>
        )}
        {settings.readAloud && speech.supported && !speech.hasGreek && <Notice tone="calm"><p>{NO_GREEK_VOICE}</p></Notice>}
        {nextButton}
      </Screen>
    );
  }

  if (step === 4) {
    return <SupporterStep back={back} onNext={next} count={count} />;
  }

  return (
    <Screen title="Έτοιμο" back={back} hideNav>
      <p className="lead">Η εφαρμογή είναι ρυθμισμένη όπως τη θέλεις.</p>
      <p>Μπορείς να αλλάξεις ό,τι θέλεις, όποτε θέλεις, στις Ρυθμίσεις.</p>
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={finish}>
          <Check aria-hidden="true" />
          Πάμε
        </button>
      </div>
    </Screen>
  );
}

function SupporterStep({ back, onNext, count }: { back: string | (() => void); onNext: () => void; count: ReactNode }) {
  const [want, setWant] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Supporter | null>(null);
  const [copied, setCopied] = useState(0);
  // The form disappears once access is given: focus moves to the next thing to do (WCAG 2.4.3).
  const copyButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (made) copyButton.current?.focus();
  }, [made]);
  const link = made ? `${window.location.origin}/shared/${made.token}` : "";

  const give = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Γράψε το όνομα του ανθρώπου.");
      return;
    }
    try {
      setMade(await api.post<Supporter>("/supporters", { name: name.trim() }));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      /* the link is on the screen to copy by hand */
    }
    setCopied((n) => n + 1);
  };

  return (
    <Screen title="Θες αυτός ο άνθρωπος να βλέπει την πρόοδό σου;" back={back} hideNav>
      {count}
      <ul className="plain-list">
        <li>Θα βλέπει μόνο τον τρόπο μελέτης κάθε ενότητας και πόση βοήθεια χρειάστηκες.</li>
        <li>Θα βλέπει ό,τι στέλνεις με το «Κάτι δεν μου φαίνεται σωστό», τις λέξεις που ρωτάς και τις ερωτήσεις που του γράφεις, για να τα ελέγξει και να απαντήσει.</li>
        <li>Δεν θα βλέπει τις απαντήσεις σου. Μπορείς να σταματήσεις την πρόσβαση όποτε θέλεις.</li>
      </ul>
      {!made && (
        <OptionGroup legend="Να του δώσεις πρόσβαση;" name="setup-supporter" value={want} onChange={setWant}
          options={[{ value: true, label: "Ναι" }, { value: false, label: "Όχι τώρα" }]} />
      )}
      {want && !made && (
        <form onSubmit={give} noValidate>
          <div className="field">
            <label htmlFor="setup-name">Πώς τον λένε ή πώς τη λένε;</label>
            <input id="setup-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off"
              aria-invalid={!!error} aria-describedby={error ? "setup-name-error" : undefined} />
            {error && <p id="setup-name-error" className="field-error" role="alert">{error}</p>}
          </div>
          <div className="actions">
            <button type="submit" className="btn btn-primary">
              <UserRound aria-hidden="true" />
              Δώσε πρόσβαση
            </button>
          </div>
        </form>
      )}
      {made && (
        <>
          <Notice tone="success" icon={Check} live>
            <p>Έτοιμο. Ο σύνδεσμος για «{made.name}» είναι από κάτω. Στείλε τον μόνο σε αυτόν τον άνθρωπο.</p>
          </Notice>
          <p className="link-text">{link}</p>
          <div className="actions">
            <button type="button" className="btn" onClick={copy} ref={copyButton}>
              <Copy aria-hidden="true" />
              Αντίγραψε τον σύνδεσμο
            </button>
          </div>
          {copied > 0 && <Notice key={copied} tone="success" icon={Check} live><p>Ο σύνδεσμος αντιγράφηκε.</p></Notice>}
        </>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={onNext}>
          <ChevronRight aria-hidden="true" />
          Συνέχεια
        </button>
      </div>
    </Screen>
  );
}
