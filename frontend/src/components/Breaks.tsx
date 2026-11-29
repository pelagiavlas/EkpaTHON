// «Χρειάζομαι διάλειμμα!» and «Σταματάω για σήμερα», on the study screens.
// Each opens a real modal <dialog>: focus stays inside, Escape closes it, and focus goes back
// to the button that opened it (WCAG 2.4.3).

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Coffee, Droplets, Moon, PartyPopper, Play, X } from "lucide-react";
import { api, errorText } from "../api";
import { announce } from "../announce";
import { MascotDisc, type Pose } from "./Mascot";

function Modal({ title, icon, mascot, onClose, children }: {
  title: string; icon: ReactNode; mascot?: Pose; onClose: () => void; children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const d = box.current;
    if (d && typeof d.showModal === "function" && !d.open) d.showModal();
    else d?.setAttribute("open", "");
    return () => opener?.focus();
  }, []);
  return (
    <dialog ref={box} className="modal" aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {mascot && <MascotDisc pose={mascot} className="modal-mascot" />}
      <h2 id={titleId} className="with-icon">{icon}{title}</h2>
      {children}
    </dialog>
  );
}

const BREAKS = [5, 10, 15];
const at = new Intl.DateTimeFormat("el-GR", { hour: "2-digit", minute: "2-digit" });

function BreakDialog({ onClose }: { onClose: () => void }) {
  const [until, setUntil] = useState<Date | null>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => {
      setOver(true);
      announce("Το διάλειμμα τελείωσε. Όποτε θέλεις, συνεχίζουμε.");
    }, until.getTime() - Date.now());
    return () => clearTimeout(timer);
  }, [until]);
  const start = (minutes: number) => {
    const end = new Date(Date.now() + minutes * 60_000);
    setUntil(end);
    setOver(false);
    announce(`Καλό διάλειμμα. Τελειώνει στις ${at.format(end)}.`);
  };
  return (
    <Modal title="Χρειάζομαι διάλειμμα!" icon={<Coffee aria-hidden="true" />} mascot="rest" onClose={onClose}>
      <p className="lead">Πάρε μια ανάσα! Σε περιμένω! Όλη η πρόοδός σου έχει αποθηκευτεί με ασφάλεια.</p>
      <div className="choices" role="group" aria-label="Πόσο θέλεις να κρατήσει;">
        {BREAKS.map((m) => (
          <button key={m} type="button" className="btn btn-choice" onClick={() => start(m)}>
            {m} λεπτά
          </button>
        ))}
      </div>
      {until && !over && <p className="notice notice-info">Το διάλειμμα τελειώνει στις {at.format(until)}.</p>}
      {over && <p className="notice notice-success">Το διάλειμμα τελείωσε. Όποτε θέλεις, συνεχίζουμε.</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          <Play aria-hidden="true" />
          Συνέχισε τη μελέτη
        </button>
      </div>
    </Modal>
  );
}

interface Day {
  minutes: number;
  questions: number;
  sections: number;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function StopDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [day, setDay] = useState<Day | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.get<Day>("/today/summary").then(setDay).catch((err) => setError(errorText(err)));
  }, []);
  return (
    <Modal title="Φοβερή δουλειά για σήμερα!" icon={<PartyPopper aria-hidden="true" />} mascot="cheer" onClose={onClose}>
      <p className="lead">Μπράβο σου! Ολοκλήρωσες τη σημερινή σου προσπάθεια, εσύ ορίζεις το πρόγραμμά σου!</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      {day && (
        <ul className="day-summary">
          <li><strong>Χρόνος μελέτης:</strong> {day.minutes < 1 ? "λιγότερο από 1 λεπτό" : `περίπου ${count(day.minutes, "λεπτό", "λεπτά")}`}</li>
          <li>
            <strong>Ολοκληρωμένες δραστηριότητες:</strong>{" "}
            {day.sections + day.questions === 0
              ? "καμία ακόμα, και αυτό είναι εντάξει"
              : [day.sections && count(day.sections, "ενότητα", "ενότητες"), day.questions && count(day.questions, "ερώτηση", "ερωτήσεις")]
                .filter(Boolean).join(" και ")}
          </li>
        </ul>
      )}
      <p className="notice notice-success with-icon tip">
        <Droplets aria-hidden="true" />
        <span><strong>Για την υπόλοιπη μέρα:</strong> Πιες νερό, πήγαινε μια όμορφη βόλτα και χαμογέλα!</span>
      </p>
      <div className="actions actions-row">
        <button type="button" className="btn btn-primary" onClick={() => navigate("/")}>
          <Moon aria-hidden="true" />
          Τα λέμε αύριο
        </button>
        <button type="button" className="btn" onClick={onClose}>
          <X aria-hidden="true" />
          Θέλω να συνεχίσω
        </button>
      </div>
    </Modal>
  );
}

/** The two buttons, at the end of a study screen. */
export function StudyBreaks() {
  const [open, setOpen] = useState<"break" | "stop" | null>(null);
  return (
    <div className="actions actions-row study-breaks">
      <button type="button" className="btn" onClick={() => setOpen("break")}>
        <Coffee aria-hidden="true" />
        Χρειάζομαι διάλειμμα!
      </button>
      <button type="button" className="btn" onClick={() => setOpen("stop")}>
        <Moon aria-hidden="true" />
        Σταματάω για σήμερα
      </button>
      {open === "break" && <BreakDialog onClose={() => setOpen(null)} />}
      {open === "stop" && <StopDialog onClose={() => setOpen(null)} />}
    </div>
  );
}
