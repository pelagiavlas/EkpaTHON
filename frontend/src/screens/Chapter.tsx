import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, errorText } from "../api";
import { BookOpen, ChevronRight, CircleCheck } from "lucide-react";
import { Screen } from "../components/Screen";
import { LevelSteps, Loading, Notice } from "../components/common";
import type { Chapter } from "../types";
import { useLoad } from "../useLoad";
import { announce } from "../announce";

export function sectionLabel(s: { number: string | null; title: string }) {
  return s.number ? `${s.number} ${s.title}` : s.title;
}

/** A new chapter whose concepts the student already knows: one question for the chapter.
 *  Nothing changes until the student answers. */
function KnownStart({ chapter, answered }: { chapter: Chapter; answered: (c: Chapter, said: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  if (!chapter.known_start) return null;
  const answer = async (accept: boolean) => {
    try {
      const updated = await api.post<Chapter>(`/documents/${chapter.id}/known-start`, { accept });
      answered(updated, accept
        ? "Εντάξει. Αυτές οι ενότητες ξεκινούν με μειωμένη εξωτερική καθοδήγηση. Μπορείς να το αλλάξεις όποτε θέλεις."
        : "Εντάξει. Ο τρόπος μελέτης μένει όπως είναι.");
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <Notice tone="success" icon={CircleCheck}>
      <p>{chapter.known_start.message}</p>
      <p>Εσύ αποφασίζεις. Μπορείς να το αλλάξεις και αργότερα σε κάθε ενότητα.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => answer(true)}>Ναι, με μειωμένη εξωτερική καθοδήγηση</button>
        <button type="button" className="btn" onClick={() => answer(false)}>Όχι, κράτα το όπως είναι</button>
      </div>
    </Notice>
  );
}

export function ChapterScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: chapter, error, setData } = useLoad<Chapter>(`/documents/${id}`);
  const [said, setSaid] = useState<string | null>(null);
  const saidRef = useRef<HTMLParagraphElement>(null);
  // The buttons are gone after the answer: focus goes to what was decided (WCAG 2.4.3), which is also announced.
  useEffect(() => {
    if (said) {
      saidRef.current?.focus();
      announce(said);
    }
  }, [said]);

  // Opened: no longer "Νέο υλικό".
  useEffect(() => {
    api.post(`/documents/${id}/seen`).catch(() => undefined);
  }, [id]);

  return (
    <Screen
      title={chapter?.title ?? "Κεφάλαιο"}
      back={chapter ? `/courses/${chapter.course_id}` : "/"}
      listen={chapter ? [{ text: `${chapter.title}. Έχει ${chapter.sections.length} ενότητες.${chapter.concepts_known ? ` Ξέρεις ήδη ${chapter.concepts_known} από τις ${chapter.concepts_total} έννοιες αυτού του κεφαλαίου.` : ""}` }] : undefined}
    >
      {error && <Notice tone="error" live>{error}</Notice>}
      {!chapter && !error && <Loading />}
      {chapter && (
        <>
          <p>Το κεφάλαιο έχει {chapter.sections.length} μικρές ενότητες. Κάθε ενότητα έχει τον δικό της τρόπο μελέτης.</p>
          {said && <p ref={saidRef} tabIndex={-1} className="notice notice-success said">{said}</p>}
          <KnownStart chapter={chapter} answered={(c, text) => { setData(c); setSaid(text); }} />
          {chapter.concepts_known > 0 && !chapter.known_start && !said && (
            <Notice tone="success" icon={CircleCheck}>
              <p>Ξέρεις ήδη {chapter.concepts_known} από τις {chapter.concepts_total} έννοιες αυτού του κεφαλαίου.</p>
            </Notice>
          )}
          <ol className="cards">
            {chapter.sections.map((s, i) => (
              <li key={s.id}>
                <Link className="card card-link" to={`/sections/${s.id}`}>
                  <span className="card-number" aria-hidden="true">{i + 1}</span>
                  <span className="card-body">
                    <span className="card-title">{sectionLabel(s)}</span>
                    <LevelSteps level={s.level} compact />
                    {s.has_proposal && <span className="badge">Έχεις πρόταση</span>}
                  </span>
                  <ChevronRight aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
          <div className="actions">
            <button type="button" className="btn btn-primary" onClick={() => navigate(`/sections/${chapter.sections[0].id}`)}>
              <BookOpen aria-hidden="true" />
              Ξεκίνα από την αρχή
            </button>
          </div>
        </>
      )}
    </Screen>
  );
}
