import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, CircleCheck, HandHelping, Info, Lightbulb, UserRound, Users, Volume2 } from "lucide-react";
import { api, errorText } from "../api";
import { blockSpeech, EasyBlocks } from "../components/Blocks";
import { Screen } from "../components/Screen";
import { Loading, Notice } from "../components/common";
import { useSpeech } from "../speech";
import type { Practice, StartState } from "../types";
import { useLoad } from "../useLoad";
import { TextSettingsFields } from "./Settings";

const TITLES: Record<number, string> = {
  1: "Πώς θέλεις να βλέπεις τα γράμματα",
  2: "Ένα δοκιμαστικό κείμενο",
  3: "Μια δοκιμαστική ερώτηση",
  4: "Θέλεις να βλέπει την πρόοδό σου;",
};

/** The start guide, written to the student, who goes through it with a person they chose.
 *  4 steps; it remembers the step, so it can be continued later from «Σήμερα» or Settings. */
export function StartGuideScreen() {
  const navigate = useNavigate();
  const { data: start, error } = useLoad<StartState>("/start");
  const [step, setStep] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const current = step ?? start?.step ?? 1;

  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [current]);

  const go = async (n: number, done = false) => {
    moved.current = true;
    setStep(n);
    await api.put<StartState>("/start/step", { step: n, done }).catch(() => undefined);
  };

  const finish = async (to: string) => {
    await api.put<StartState>("/start/step", { step: 4, done: true }).catch(() => undefined);
    navigate(to);
  };

  return (
    <Screen title="Ξεκινάμε μαζί" back="/" listen={[{ text: `Βήμα ${current} από 4. ${TITLES[current]}.` }]}>
      {error && <Notice tone="error" live>{error}</Notice>}
      {!start && !error && <Loading />}
      {start && (
        <>
          <p>Αυτός ο οδηγός είναι για σένα. Κάν' τον μαζί με τον άνθρωπο που σε βοηθά. Δεν υπάρχει βιασύνη.</p>
          <p className="step-count">Βήμα {current} από 4</p>
          <h2 ref={heading} tabIndex={-1}>{TITLES[current]}</h2>

          {current === 1 && (
            <>
              <p>Δοκίμασε και δες τι διαβάζεις πιο άνετα. Μπορείς να το αλλάξεις όποτε θέλεις, από τις Ρυθμίσεις.</p>
              <TextSettingsFields />
            </>
          )}
          {current === 2 && <PracticeText />}
          {current === 3 && <PracticeQuestion />}
          {current === 4 && (
            <>
              <p>Αν θέλεις, ο άνθρωπος που σε βοηθά μπορεί να βλέπει πώς πας. Δεν είναι υποχρεωτικό.</p>
              <ul className="plain-list">
                <li>Εσύ αποφασίζεις τι θα βλέπει.</li>
                <li>Δεν θα βλέπει ποτέ τις απαντήσεις σου.</li>
                <li>Μπορείς να σταματήσεις την πρόσβαση όποτε θέλεις, με ένα πάτημα.</li>
              </ul>
              <div className="actions">
                <button type="button" className="btn btn-primary" onClick={() => finish("/settings/supporter")}>
                  <UserRound aria-hidden="true" />
                  Ναι, θέλω να δώσω πρόσβαση
                </button>
                <button type="button" className="btn" onClick={() => finish("/")}>
                  <Check aria-hidden="true" />
                  Όχι, τελειώσαμε
                </button>
              </div>
            </>
          )}

          <div className="actions actions-row">
            {current > 1 && (
              <button type="button" className="btn" onClick={() => go(current - 1)}>
                <ChevronLeft aria-hidden="true" />
                Προηγούμενο βήμα
              </button>
            )}
            {current < 4 && (
              <button type="button" className="btn btn-primary" onClick={() => go(current + 1)}>
                <ChevronRight aria-hidden="true" />
                Επόμενο βήμα
              </button>
            )}
          </div>
        </>
      )}
    </Screen>
  );
}

function PracticeText() {
  const speech = useSpeech();
  const { data } = useLoad<Practice>("/practice");
  if (!data) return <Loading />;
  return (
    <>
      <p>Διάβασε αυτό το μικρό κείμενο. Έτσι θα δείχνει η ύλη σου. Οι δύσκολες λέξεις έχουν δίπλα τους μια εξήγηση, σε παρένθεση.</p>
      {speech.supported && <p>Θες να το ακούσεις; Υπάρχει το κουμπί «Άκου το κείμενο».</p>}
      <section className="panel" aria-labelledby="practice-title">
        <h3 id="practice-title">{data.title}</h3>
        <EasyBlocks blocks={data.blocks} glossary={data.glossary} idPrefix="pr" />
      </section>
      {speech.supported && (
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

function PracticeQuestion() {
  const { data } = useLoad<Practice>("/practice");
  const [tried, setTried] = useState<string[]>([]);
  const [hints, setHints] = useState(0);
  const [result, setResult] = useState<{ correct: boolean; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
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
      <h3 className="question-prompt">{q.prompt}</h3>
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
