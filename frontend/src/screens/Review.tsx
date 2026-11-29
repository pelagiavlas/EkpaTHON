// Step 7: the review queue. A supporter opens it from their own link and checks what the
// student reported or did not understand. Written for the supporter ("σας"), not the student.

import { useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { CircleCheck, FileText, Flag, Save } from "lucide-react";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { Loading, Notice } from "../components/common";
import type { QueueReport, QueueText, QueueWord, ReviewQueue } from "../types";
import { useLoad } from "../useLoad";

export function ReviewQueueScreen() {
  const { token } = useParams();
  const queue = useLoad<ReviewQueue>(`/shared/${token}/review`);
  const [message, setMessage] = useState<string | null>(null);
  const [said, setSaid] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const reportsTitle = useRef<HTMLHeadingElement>(null);
  const wordsTitle = useRef<HTMLHeadingElement>(null);
  const textsTitle = useRef<HTMLHeadingElement>(null);

  // The card that was answered disappears, so focus goes to its list's heading (WCAG 2.4.3).
  const done = (text: string, heading: HTMLHeadingElement | null) => {
    setError(null);
    setMessage(text);
    setSaid((n) => n + 1);
    queue.reload();
    heading?.focus();
  };

  const resolve = async (r: QueueReport) => {
    try {
      await api.post(`/shared/${token}/reports/${r.id}/resolve`);
      done(`Η αναφορά για «${r.section_label}» σημειώθηκε ως ελεγμένη.`, reportsTitle.current);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const approve = async (t: QueueText) => {
    try {
      await api.post(`/shared/${token}/texts/${t.section_id}/approve`);
      done(`Το κείμενο της ενότητας «${t.section_label}» σημειώθηκε ως ελεγμένο.`, textsTitle.current);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const explained = (w: QueueWord) =>
    done(`Η εξήγηση για «${w.word}» αποθηκεύτηκε. Ο φοιτητής θα τη δει στο «Σήμερα».`, wordsTitle.current);

  const data = queue.data;
  return (
    <Screen title="Έλεγχος περιεχομένου" hideNav back={`/shared/${token}`}>
      <p>
        Εδώ βλέπετε ό,τι ο φοιτητής είπε ότι δεν του φαίνεται σωστό, τις λέξεις που δεν ήξερε, και τα κείμενα
        που έφτιαξε η εφαρμογή αυτόματα και δεν τα έχει διαβάσει ακόμα άνθρωπος.
      </p>
      {message && <Notice key={said} tone="success" icon={CircleCheck} live><p>{message}</p></Notice>}
      {error && <Notice tone="error" live>{error}</Notice>}
      {queue.error && <Notice tone="calm" live>{queue.error}</Notice>}
      {!data && !queue.error && <Loading />}
      {data && (
        <>
          <section aria-labelledby="queue-reports">
            <h2 id="queue-reports" ref={reportsTitle} tabIndex={-1}>Αναφορές ({data.reports.length})</h2>
            {data.reports.length === 0 && <p>Δεν περιμένει καμία αναφορά.</p>}
            <ul className="cards">
              {data.reports.map((r) => (
                <li key={r.id} className="card">
                  <Flag aria-hidden="true" className="course-icon" />
                  <div className="card-body">
                    <span className="card-title">{r.section_label}</span>
                    <span>Τι δεν φαίνεται σωστό: {r.about_label}</span>
                    {r.question_prompt && <span>Ερώτηση: «{r.question_prompt}»</span>}
                    {r.text && <span>Σχόλιο: «{r.text}»</span>}
                    <div className="actions actions-row">
                      <button type="button" className="btn btn-primary" onClick={() => resolve(r)}>
                        <CircleCheck aria-hidden="true" />
                        Το έλεγξα<span className="sr-only">: {r.about_label}, {r.section_label}</span>
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="queue-words">
            <h2 id="queue-words" ref={wordsTitle} tabIndex={-1}>Λέξεις χωρίς εξήγηση ({data.words.length})</h2>
            {data.words.length === 0 && <p>Δεν περιμένει καμία λέξη.</p>}
            <ul className="cards">
              {data.words.map((w) => (
                <li key={w.id} className="card">
                  <ExplainWord token={token!} word={w} onDone={() => explained(w)} />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="queue-texts">
            <h2 id="queue-texts" ref={textsTitle} tabIndex={-1}>Αυτόματα κείμενα για έλεγχο ({data.texts.length})</h2>
            {data.texts.length === 0 && <p>Δεν περιμένει κανένα κείμενο.</p>}
            {data.texts.length > 0 && (
              <p>Διαβάστε το εύκολο κείμενο δίπλα στην αρχική μορφή. Αν λέει το ίδιο σωστά, πατήστε «Το διάβασα, είναι σωστό».
                Αν κάτι είναι λάθος, μην το πατήσετε: ο φοιτητής βλέπει ότι το κείμενο δεν το έχει ελέγξει ακόμα άνθρωπος.</p>
            )}
            <ul className="cards">
              {data.texts.map((t) => (
                <li key={t.section_id} className="card">
                  <FileText aria-hidden="true" className="course-icon" />
                  <div className="card-body">
                    <span className="card-title">{t.section_label}</span>
                    <details>
                      <summary>Η αρχική μορφή</summary>
                      {t.original.map((p, i) => <p key={i}>{p}</p>)}
                    </details>
                    <details open>
                      <summary>Το εύκολο κείμενο</summary>
                      {t.easy.map((p, i) => <p key={i}>{p.replace(/\[\[([^|\]]+)(?:\|[^\]]+)?\]\]/g, "$1")}</p>)}
                    </details>
                    <div className="actions actions-row">
                      <button type="button" className="btn btn-primary" onClick={() => approve(t)}>
                        <CircleCheck aria-hidden="true" />
                        Το διάβασα, είναι σωστό<span className="sr-only">: {t.section_label}</span>
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="queue-summary">
            <h2 id="queue-summary">Ανώνυμη σύνοψη για τον διδάσκοντα</h2>
            <p>
              Ποιες ενότητες έχουν πολλές αναφορές «Κάτι δεν μου φαίνεται σωστό». Μόνο αριθμοί, χωρίς ονόματα.
              Μια ενότητα εμφανίζεται μόνο από {data.summary_min} αναφορές και πάνω, ώστε να μην αναγνωρίζεται κανείς.
            </p>
            {data.summary.length === 0 ? (
              <p>Καμία ενότητα δεν έχει ακόμα {data.summary_min} αναφορές.</p>
            ) : (
              <table>
                <caption className="sr-only">Αναφορές ανά ενότητα</caption>
                <thead>
                  <tr><th scope="col">Ενότητα</th><th scope="col">Αναφορές</th></tr>
                </thead>
                <tbody>
                  {data.summary.map((r) => (
                    <tr key={r.section_label}><th scope="row">{r.section_label}</th><td>{r.reports}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
      <p><Link className="text-link" to={`/shared/${token}`}>Πίσω στην πρόοδο</Link></p>
    </Screen>
  );
}

function ExplainWord({ token, word, onDone }: { token: string; word: QueueWord; onDone: () => void }) {
  const [gloss, setGloss] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = `gloss-${word.id}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!gloss.trim()) {
      setError("Γράψτε μια απλή εξήγηση.");
      return;
    }
    try {
      await api.post(`/shared/${token}/words/${word.id}/explain`, { gloss });
      onDone();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <form className="card-body" onSubmit={submit} noValidate>
      <span className="card-title">«{word.word}»</span>
      <span>Ενότητα: {word.section_label}</span>
      <div className="field">
        <label htmlFor={id}>Απλή εξήγηση για τη λέξη «{word.word}»</label>
        <textarea id={id} rows={2} maxLength={300} value={gloss} onChange={(e) => setGloss(e.target.value)}
          aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} />
        {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
      </div>
      <div className="actions actions-row">
        <button type="submit" className="btn btn-primary">
          <Save aria-hidden="true" />
          Αποθήκευση εξήγησης<span className="sr-only"> για «{word.word}»</span>
        </button>
      </div>
    </form>
  );
}
