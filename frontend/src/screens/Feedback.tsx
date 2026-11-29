// Mentor feedback: «Κάτι δεν μου φαίνεται σωστό», «Δεν ξέρω αυτή τη λέξη»,
// «Χρειάζομαι να μιλήσω με κάποιον». One action per screen, focus on the title (Screen),
// native radios for choices, Notice for errors, announce() for "sent".

import { useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { BookOpen, CircleCheck, ExternalLink, Flag, Mail, MessageCircle, Phone, Search, Send, UserRound } from "lucide-react";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { Loading, Notice } from "../components/common";
import { OptionGroup } from "../components/OptionGroup";
import type { HelpPeople, WordResult } from "../types";
import { useLoad } from "../useLoad";

type About = "easy" | "question" | "picture" | "other";

/** «Κάτι δεν μου φαίνεται σωστό»: the student says what looks wrong; a person checks it. */
export function ReportScreen() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const questionId = Number(search.get("question")) || null;
  const back = questionId ? `/sections/${id}/questions` : `/sections/${id}`;
  const [about, setAbout] = useState<About>(questionId ? "question" : "easy");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const options: { value: About; label: string }[] = [
    { value: "easy", label: "Το εύκολο κείμενο" },
    ...(questionId ? [{ value: "question" as About, label: "Η ερώτηση" }] : []),
    { value: "picture", label: "Μια εικόνα" },
    { value: "other", label: "Κάτι άλλο" },
  ];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ message: string }>(`/sections/${id}/reports`, {
        about, question_id: about === "question" ? questionId : null, text,
      });
      setError(null);
      setSent(r.message);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Screen title="Το στείλαμε" back={back}>
        <Notice tone="success" icon={CircleCheck} live><p>{sent}</p></Notice>
        <p>Μέχρι τότε, μπορείς να δεις την αρχική μορφή.</p>
        <div className="actions">
          <Link className="btn btn-primary" to={back}>
            <BookOpen aria-hidden="true" />
            {questionId ? "Πίσω στην ερώτηση" : "Πίσω στην ενότητα"}
          </Link>
        </div>
      </Screen>
    );
  }

  return (
    <Screen title="Κάτι δεν σου φαίνεται σωστό;" back={back}>
      <p>Πες μας τι. Θα το ελέγξει άνθρωπος. Δεν χρειάζεται να είσαι σίγουρος.</p>
      <form onSubmit={submit} noValidate>
        <OptionGroup legend="Τι δεν σου φαίνεται σωστό;" name="about" value={about} onChange={setAbout} options={options} />
        <div className="field">
          <label htmlFor="report-text">Θες να πεις κάτι παραπάνω; (δεν χρειάζεται)</label>
          <textarea id="report-text" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)}
            aria-invalid={!!error} aria-describedby={error ? "report-error" : undefined} />
        </div>
        {error && <div id="report-error"><Notice tone="error" live>{error}</Notice></div>}
        <div className="actions">
          <button type="submit" className="btn btn-primary" aria-disabled={busy}>
            <Send aria-hidden="true" />
            Στείλε
          </button>
        </div>
      </form>
    </Screen>
  );
}

/** «Δεν ξέρω αυτή τη λέξη»: an explanation right away if there is one, otherwise it is noted. */
export function WordScreen() {
  const { id } = useParams();
  const back = `/sections/${id}`;
  const words = useLoad<WordResult[]>(`/sections/${id}/unknown-words`);
  const [word, setWord] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WordResult | null>(null);
  const [asked, setAsked] = useState(0); // a new Notice each time, so the answer is announced again

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!word.trim()) {
      setError("Γράψε τη λέξη που δεν ξέρεις.");
      return;
    }
    try {
      setResult(await api.post<WordResult>(`/sections/${id}/unknown-words`, { word }));
      setAsked((n) => n + 1);
      setError(null);
      setWord("");
      words.reload();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <Screen title="Δεν ξέρεις μια λέξη;" back={back}>
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="word">Ποια λέξη δεν ξέρεις;</label>
          <input id="word" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" maxLength={60}
            aria-invalid={!!error} aria-describedby={error ? "word-error" : undefined} />
          {error && <p id="word-error" className="field-error" role="alert">{error}</p>}
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-primary">
            <Search aria-hidden="true" />
            Βρες την εξήγηση
          </button>
        </div>
      </form>

      {result && (
        <Notice key={asked} tone={result.gloss ? "success" : "info"} live>
          {result.gloss ? (
            <p><strong>{result.word}</strong>: {result.gloss}</p>
          ) : (
            <p>Δεν έχουμε ακόμα εξήγηση για τη λέξη «{result.word}». Τη σημειώσαμε. Θα την εξηγήσει άνθρωπος.</p>
          )}
        </Notice>
      )}

      {words.data && words.data.length > 0 && (
        <section aria-labelledby="my-words">
          <h2 id="my-words">Λέξεις που ρώτησες σε αυτή την ενότητα</h2>
          <dl className="my-words">
            {words.data.map((w) => (
              <div key={w.id}>
                <dt>{w.word}</dt>
                <dd>{w.gloss ?? "Περιμένει εξήγηση από άνθρωπο."}</dd>
              </div>
            ))}
          </dl>
          <p>
            <Link className="text-link" to="/words">Όλες οι λέξεις μου</Link>
          </p>
        </section>
      )}
    </Screen>
  );
}

/** «Χρειάζομαι να μιλήσω με κάποιον»: people, not more hints. Reached from every screen. */
export function HelpScreen() {
  const { data, error } = useLoad<HelpPeople>("/help");
  return (
    <Screen title="Μίλα με κάποιον" back="/">
      <p className="lead">Αν κάτι σε δυσκολεύει, μπορείς να μιλήσεις με έναν άνθρωπο.</p>
      {error && <Notice tone="error" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && (
        <>
          {data.contacts.length > 0 && (
            <ul className="cards">
              {data.contacts.map((c) => (
                <li key={c.name} className="card">
                  <UserRound aria-hidden="true" className="course-icon" />
                  <div className="card-body">
                    <span className="card-title">{c.name}</span>
                    {c.about && <span>{c.about}</span>}
                    {c.phone && !c.about?.includes(c.phone) && <span>Τηλέφωνο: {c.phone}</span>}
                    <div className="actions actions-row">
                      {c.phone && (
                        <a className="btn btn-primary" href={`tel:${c.phone.replace(/\s+/g, "")}`}>
                          <Phone aria-hidden="true" />
                          Κάλεσε<span className="sr-only"> το {c.phone}</span>
                        </a>
                      )}
                      {c.email && (
                        <a className="btn" href={`mailto:${c.email}`}>
                          <Mail aria-hidden="true" />
                          Email: {c.email}
                        </a>
                      )}
                      {c.url && (
                        <a className="btn" href={c.url} target="_blank" rel="noreferrer">
                          <ExternalLink aria-hidden="true" />
                          Ιστοσελίδα<span className="sr-only"> της {c.name} (ανοίγει σε νέα καρτέλα)</span>
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="actions">
            <Link className="btn btn-primary" to="/forum">
              <MessageCircle aria-hidden="true" />
              Γράψε μια ερώτηση σε αυτούς που εμπιστεύεσαι
            </Link>
          </div>
          {data.supporters.length > 0 ? (
            <section aria-labelledby="my-people">
              <h2 id="my-people">Οι άνθρωποι που εμπιστεύεσαι</h2>
              <p>Βλέπουν την πρόοδό σου. Μπορείς να τους μιλήσεις: {data.supporters.join(", ")}.</p>
            </section>
          ) : (
            <p>
              Μπορείς να προσθέσεις έναν άνθρωπο που εμπιστεύεσαι, στις{" "}
              <Link to="/settings/supporter">Ρυθμίσεις → Υποστηρικτής</Link>.
            </p>
          )}
          <p>Η εφαρμογή δεν ειδοποιεί κανέναν. Εσύ αποφασίζεις αν και σε ποιον θα μιλήσεις.</p>
          <p className="help-emergency">
            Αν κινδυνεύεις άμεσα: <a href="tel:112">κάλεσε το 112</a>.
          </p>
        </>
      )}
    </Screen>
  );
}

/** Who checked this content, with an icon and words (never colour alone). */
export function ReviewLabel({ review }: { review: { status: string; label: string } }) {
  const Icon = review.status === "reported" ? Flag : review.status === "reviewed" ? CircleCheck : Search;
  return (
    <p className={`review-label review-${review.status}`}>
      <Icon aria-hidden="true" />
      {review.label}
    </p>
  );
}
