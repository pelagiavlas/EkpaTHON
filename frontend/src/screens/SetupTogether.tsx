// Step 7: optional set-up together with a person the student trusts. Opened from the end of the
// first-use questions, never forced: one thing per screen, the student chooses, everything can
// change later. A practice text and a practice question show how studying works; nothing about
// them is stored. No diagnosis is asked: only what helps.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, CircleCheck, Copy, HandHelping, Info, Lightbulb, UserRound, Users, Volume2 } from "lucide-react";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { MascotDisc } from "../components/Mascot";
import { blockSpeech, EasyBlocks } from "../components/Blocks";
import { Loading, Notice } from "../components/common";
import { OptionGroup, onOff } from "../components/OptionGroup";
import { useSettings } from "../settings";
import { useSpeech } from "../speech";
import { NO_GREEK_VOICE, RateChoice } from "./Settings";
import type { Practice, Supporter } from "../types";
import { useLoad } from "../useLoad";

const STEPS = 6;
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
  const count = step >= 1 && step <= STEPS && <p className="step-count">Βήμα {step} από {STEPS}</p>;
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
      <Screen title="Ρύθμιση μαζί με κάποιον" back={back} hideNav aside={<MascotDisc pose="wave" className="mascot-big" />}>
        <p className="lead">Μπορείς να ρυθμίσεις την εφαρμογή μαζί με έναν άνθρωπο που εμπιστεύεσαι.</p>
        <p>Είναι {STEPS} βήματα: γράμματα, χρώματα, φωνή, ένα δοκιμαστικό κείμενο, μια δοκιμαστική ερώτηση και ο άνθρωπος που σε βοηθά. Μπορείς να αλλάξεις τις επιλογές σου όποτε θέλεις, στις Ρυθμίσεις.</p>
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
    return (
      <Screen title="Ένα δοκιμαστικό κείμενο" back={back} hideNav>
        {count}
        <PracticeText />
        {nextButton}
      </Screen>
    );
  }

  if (step === 5) {
    return (
      <Screen title="Μια δοκιμαστική ερώτηση" back={back} hideNav>
        {count}
        <PracticeQuestion />
        {nextButton}
      </Screen>
    );
  }

  if (step === 6) {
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

function PracticeText() {
  const speech = useSpeech();
  const { data, error } = useLoad<Practice>("/practice");
  if (error) return <Notice tone="error" live>{error}</Notice>;
  if (!data) return <Loading />;
  return (
    <>
      <p>Διάβασε αυτό το μικρό κείμενο. Έτσι θα δείχνει η ύλη σου. Οι δύσκολες λέξεις έχουν δίπλα τους μια εξήγηση.</p>
      <section className="panel" aria-labelledby="practice-title">
        <h2 id="practice-title">{data.title}</h2>
        <EasyBlocks blocks={data.blocks} glossary={data.glossary} idPrefix="pr" />
      </section>
      {speech.enabled && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => speech.speak(blockSpeech(data.blocks, data.glossary, "pr"))}>
            <Volume2 aria-hidden="true" />
            Άκου το κείμενο
          </button>
        </div>
      )}
    </>
  );
}

/** Checked by the server, but nothing is stored: it never reaches the support level or progress. */
function PracticeQuestion() {
  const { data, error: loadError } = useLoad<Practice>("/practice");
  const [tried, setTried] = useState<string[]>([]);
  const [hints, setHints] = useState(0);
  const [result, setResult] = useState<{ correct: boolean; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
  if (loadError) return <Notice tone="error" live>{loadError}</Notice>;
  if (!data) return <Loading />;
  const q = data.question;
  const solved = !!result?.correct;

  const send = async (option: string) => {
    try {
      const r = await api.post<{ correct: boolean; message: string }>("/practice/answer", { option });
      setResult(r);
      setError(null);
      if (!r.correct) setTried((t) => [...t, option]);
      setTimeout(() => feedback.current?.focus(), 0);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      <Notice icon={Info}>
        <p>Αυτή η ερώτηση είναι μόνο για εξάσκηση. Δεν μετράει πουθενά και δεν αποθηκεύεται.</p>
      </Notice>
      <p>Είναι για το κείμενο του προηγούμενου βήματος. Αν κολλήσεις, υπάρχει η «Βοήθεια».</p>
      <h2 className="question-prompt">{q.prompt}</h2>
      <div className="answer-options" role="group" aria-label="Επιλογές απάντησης">
        {q.options.map((o) => {
          const wasTried = tried.includes(o);
          return (
            <button key={o} type="button" className={`btn btn-option ${wasTried ? "is-tried" : ""}`}
              aria-disabled={solved || wasTried} onClick={() => !solved && !wasTried && send(o)}>
              <span>{o}</span>
              {wasTried && <span className="tried-note">Το δοκίμασες</span>}
            </button>
          );
        })}
      </div>
      {error && <Notice tone="error" live>{error}</Notice>}
      {result && (
        <div ref={feedback} tabIndex={-1} className="feedback">
          <Notice tone={result.correct ? "success" : "calm"} icon={result.correct ? CircleCheck : Users}>
            <p className="feedback-message">{result.message}</p>
            {result.correct && <p>Έτσι δουλεύουν οι ερωτήσεις. Στην κανονική μελέτη, η βοήθεια λιγοστεύει όσο τα καταφέρνεις χωρίς αυτήν.</p>}
          </Notice>
        </div>
      )}
      <section aria-label="Υποδείξεις" aria-live="polite" className="hints">
        {q.hints.slice(0, hints).map((h, i) => (
          <div key={i} className="hint">
            <p className="hint-step"><Lightbulb aria-hidden="true" />Υπόδειξη {i + 1} από {q.hints.length}</p>
            <p>{h}</p>
          </div>
        ))}
      </section>
      {!solved && (
        <div className="actions">
          <button type="button" className="btn btn-help" aria-disabled={hints >= q.hints.length} aria-describedby="practice-help-note"
            onClick={() => setHints((n) => Math.min(n + 1, q.hints.length))}>
            <HandHelping aria-hidden="true" />
            Βοήθεια
          </button>
          <p id="practice-help-note" className="help-count">
            {hints < q.hints.length ? `Υπάρχουν ακόμα ${q.hints.length - hints} υποδείξεις.` : "Είδες όλες τις υποδείξεις."}
          </p>
        </div>
      )}
    </>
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
    <Screen title="Θες ένας άνθρωπος να βλέπει την πρόοδό σου;" back={back} hideNav>
      {count}
      <ul className="plain-list">
        <li>Θα βλέπει μόνο τον τρόπο μελέτης κάθε ενότητας και πόση βοήθεια χρειάστηκες.</li>
        <li>Θα βλέπει μόνο τις λέξεις που ζητάς και τις ερωτήσεις σου, για να μπορεί να τα ελέγξει και να σου απαντήσει.</li>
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
