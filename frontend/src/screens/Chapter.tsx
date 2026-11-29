import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { BookOpen, ChevronRight, CircleCheck } from "lucide-react";
import { Screen } from "../components/Screen";
import { LevelSteps, Loading, Notice } from "../components/common";
import type { Chapter } from "../types";
import { useLoad } from "../useLoad";

export function sectionLabel(s: { number: string | null; title: string }) {
  return s.number ? `${s.number} ${s.title}` : s.title;
}

/** A new chapter whose concepts the student already knows: information, not a question.
 *  Those sections start one step lighter by themselves; if it gets hard, help comes back by itself. */
function KnownStart({ chapter }: { chapter: Chapter }) {
  if (!chapter.known_start) return null;
  return (
    <Notice tone="success" icon={CircleCheck}>
      <p>{chapter.known_start.message}</p>
      <p>Τα γράμματα, τα χρώματα και ο ήχος μένουν όπως τα έχεις.</p>
    </Notice>
  );
}

export function ChapterScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: chapter, error } = useLoad<Chapter>(`/documents/${id}`);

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
          <KnownStart chapter={chapter} />
          {chapter.concepts_known > 0 && !chapter.known_start && (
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
