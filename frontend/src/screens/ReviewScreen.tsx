import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, ClipboardCheck, Flag, Undo2, X } from "lucide-react";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { EasyBlocks } from "../components/Blocks";
import { Loading, Notice } from "../components/common";
import { OriginalText } from "../components/Support";
import { useDemoMode } from "../demo";
import { demoQuery, useFeatures } from "../features";
import type { Block, ForumReviewPost, GlossaryEntry } from "../types";
import { useLoad } from "../useLoad";

interface Item {
  section_id: number;
  label: string;
  course: string;
  document: string;
  status: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  original: string[];
  blocks: Block[];
  glossary: GlossaryEntry[];
  reports: number;
}

interface Report {
  id: number;
  section: string;
  kind_label: string;
  block_index: number | null;
  word: string | null;
  comment: string | null;
  created_at: string;
}

const dayFmt = new Intl.DateTimeFormat("el-GR", { day: "numeric", month: "short" });

/** For the reviewer (REVIEW_MODE=true or demo): AI drafts next to the original, approve or undo,
 *  anonymous reports, and an anonymous summary for the teacher. No student names anywhere. */
export function ReviewScreen() {
  const demo = useDemoMode();
  const features = useFeatures();
  const q = demoQuery(demo);
  const [params, setParams] = useSearchParams();
  const tab = features.community && params.get("tab") === "community" ? "community" : "content";
  const content = features.review && tab === "content";
  const drafts = useLoad<Item[]>(content ? `/review/sections${q ? `${q}&` : "?"}status=ai_draft` : null);
  const approved = useLoad<Item[]>(content ? `/review/sections${q ? `${q}&` : "?"}status=reviewed` : null);
  const reports = useLoad<Report[]>(content ? `/review/reports${q}` : null);
  const summary = useLoad<{ min_count: number; demo_threshold: boolean; rows: { section: string; unclear: number }[] }>(
    content ? `/review/summary${q}` : null,
  );
  const reloadAll = () => { drafts.reload(); approved.reload(); };

  return (
    <Screen title="Έλεγχος περιεχομένου" back="/settings">
      {!features.review ? (
        <Notice><p>Ο έλεγχος περιεχομένου δεν είναι ενεργός. Ενεργοποιείται με REVIEW_MODE=true στον server.</p></Notice>
      ) : (
        <>
          {features.community && (
            <div className="toggle" role="group" aria-label="Τι ελέγχεις">
              <button type="button" className="btn btn-toggle" aria-pressed={tab === "content"} onClick={() => setParams({})}>
                Περιεχόμενο
              </button>
              <button type="button" className="btn btn-toggle" aria-pressed={tab === "community"} onClick={() => setParams({ tab: "community" })}>
                Κοινότητα
              </button>
            </div>
          )}
          {tab === "community" ? <CommunityReview q={q} /> : (
        <>
          <p>Εδώ ένας άνθρωπος ελέγχει την απλοποίηση που έφτιαξε υπολογιστής, πριν τη δουν οι φοιτητές ως «ελεγμένη».</p>

          <h2>Προς έλεγχο</h2>
          {!drafts.data && <Loading />}
          {drafts.data?.length === 0 && <p>Δεν υπάρχει κάτι προς έλεγχο.</p>}
          {drafts.data?.map((item) => <ReviewCard key={item.section_id} item={item} q={q} onChange={reloadAll} />)}

          {approved.data && approved.data.length > 0 && (
            <>
              <h2>Ελεγμένες ενότητες</h2>
              <ul className="cards">
                {approved.data.map((item) => <ApprovedRow key={item.section_id} item={item} q={q} onChange={reloadAll} />)}
              </ul>
            </>
          )}

          <h2>Αναφορές φοιτητών (ανώνυμες)</h2>
          {reports.data?.length === 0 && <p>Δεν υπάρχουν αναφορές.</p>}
          {reports.data && reports.data.length > 0 && (
            <table className="simple-table">
              <caption className="sr-only">Αναφορές φοιτητών</caption>
              <thead>
                <tr><th scope="col">Ενότητα</th><th scope="col">Τι αναφέρθηκε</th><th scope="col">Σχόλιο ή λέξη</th><th scope="col">Ημερομηνία</th></tr>
              </thead>
              <tbody>
                {reports.data.map((r) => (
                  <tr key={r.id}>
                    <td>{r.section}{r.block_index !== null ? `, παράγραφος ${r.block_index + 1}` : ""}</td>
                    <td>{r.kind_label}</td>
                    <td>{r.word ? `«${r.word}»` : r.comment ?? "–"}</td>
                    <td>{dayFmt.format(new Date(r.created_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h2>Για τον διδάσκοντα: πού δυσκολεύονται</h2>
          <p>Μόνο μετρήσεις, χωρίς ονόματα. Μια ενότητα εμφανίζεται μόνο από {summary.data?.min_count ?? 5} αναφορές «Δεν το καταλαβαίνω» και πάνω.</p>
          {summary.data?.demo_threshold && (
            <Notice><p>Στην παρουσίαση το όριο είναι χαμηλό, για να φαίνεται κάτι. Σε πραγματική χρήση είναι 5, ώστε να μην αναγνωρίζεται κανείς.</p></Notice>
          )}
          {summary.data?.rows.length === 0 && <p>Δεν υπάρχει ακόμα αρκετός αριθμός αναφορών.</p>}
          <ul className="plain-list">
            {summary.data?.rows.map((r) => <li key={r.section}>{r.section}: {r.unclear} αναφορές «Δεν το καταλαβαίνω»</li>)}
          </ul>
        </>
          )}
        </>
      )}
    </Screen>
  );
}

function ReviewCard({ item, q, onChange }: { item: Item; q: string; onChange: () => void }) {
  const [by, setBy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = `rev-${item.section_id}`;
  const approve = async () => {
    if (!by.trim()) {
      setError("Γράψε ποιος έκανε τον έλεγχο.");
      return;
    }
    try {
      await api.post(`/review/sections/${item.section_id}/approve${q}`, { reviewed_by: by.trim() });
      onChange();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <article className="panel" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{item.label}</h3>
      <p className="step-count">{item.course} · {item.document}{item.reports ? ` · ${item.reports} αναφορές` : ""}</p>
      <div className="side-by-side">
        <div>
          <h4>Πρωτότυπο</h4>
          <OriginalText paragraphs={item.original} idPrefix={`${id}-o`} />
        </div>
        <div>
          <h4>Απλοποίηση (πρόχειρη)</h4>
          <EasyBlocks blocks={item.blocks} glossary={item.glossary} idPrefix={`${id}-e`} />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-by`}>Ποιος έκανε τον έλεγχο;</label>
        <input id={`${id}-by`} value={by} onChange={(e) => setBy(e.target.value)} placeholder="π.χ. Μονάδα Προσβασιμότητας"
          aria-describedby={error ? `${id}-err` : undefined} />
        {error && <p id={`${id}-err`} className="field-error" role="alert">{error}</p>}
      </div>
      <button type="button" className="btn btn-primary" onClick={approve}>
        <ClipboardCheck aria-hidden="true" />
        Εγκρίνω
      </button>
    </article>
  );
}

function ApprovedRow({ item, q, onChange }: { item: Item; q: string; onChange: () => void }) {
  return (
    <li className="card">
      <Check aria-hidden="true" className="course-icon" />
      <span className="card-body">
        <span className="card-title">{item.label}</span>
        <span>Ελέγχθηκε από: {item.reviewed_by}</span>
      </span>
      <button type="button" className="btn" onClick={async () => { await api.post(`/review/sections/${item.section_id}/reopen${q}`); onChange(); }}>
        <Undo2 aria-hidden="true" />
        Αναίρεση
      </button>
    </li>
  );
}

const KIND: Record<ForumReviewPost["kind"], string> = { post: "Ανάρτηση", reply: "Απάντηση", milestone: "Ορόσημο" };

/** «Κοινότητα» (demo only): nothing appears to others before a moderator approves it,
 *  and a reported post comes back here. */
function CommunityReview({ q }: { q: string }) {
  const queue = useLoad<{ pending: ForumReviewPost[]; reported: ForumReviewPost[] }>(`/review/forum${q}`);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const decide = async (p: ForumReviewPost, action: "approve" | "reject", message: string) => {
    try {
      await api.post(`/review/forum/${p.id}/${action}${q}`);
      setStatus(message);
      setError(null);
      queue.reload();
      heading.current?.focus();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const item = (p: ForumReviewPost, actions: { action: "approve" | "reject"; label: string; message: string }[]) => (
    <li key={p.id} className="card">
      <div className="card-body">
        <span className="card-title">{KIND[p.kind]} από «{p.pseudonym}»</span>
        <span className="step-count">{dayFmt.format(new Date(p.created_at))}{p.reports ? ` · ${p.reports} αναφορές` : ""}</span>
        {p.parent_text && <span>Απάντηση στο: «{p.parent_text}»</span>}
        <p className="forum-text">{p.text}</p>
        <div className="actions actions-row">
          {actions.map((a) => (
            <button key={a.action} type="button" className={`btn ${a.action === "approve" ? "btn-primary" : ""}`}
              onClick={() => decide(p, a.action, a.message)} aria-label={`${a.label}: ${KIND[p.kind].toLowerCase()} από «${p.pseudonym}»`}>
              {a.action === "approve" ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </li>
  );

  return (
    <>
      <Notice><p>Δοκιμαστική λειτουργία με προσομοιωμένα δεδομένα. Δεν είναι ενεργή στην πραγματική εφαρμογή.</p></Notice>
      <p>Κάθε νέα ανάρτηση φαίνεται στους άλλους μόνο αφού την εγκρίνει ένας επόπτης.</p>
      <p className="saved" role="status">{status}</p>
      {error && <Notice tone="error" live>{error}</Notice>}
      <h2 ref={heading} tabIndex={-1}>Σε αναμονή έγκρισης</h2>
      {!queue.data && <Loading />}
      {queue.data?.pending.length === 0 && <p>Δεν υπάρχει κάτι σε αναμονή.</p>}
      <ul className="cards">
        {queue.data?.pending.map((p) => item(p, [
          { action: "approve", label: "Εγκρίνω", message: "Εγκρίθηκε. Τώρα τη βλέπουν όλοι." },
          { action: "reject", label: "Απορρίπτω", message: "Απορρίφθηκε. Δεν τη βλέπει κανείς άλλος." },
        ]))}
      </ul>
      <h2 className="with-icon"><Flag aria-hidden="true" />Αναρτήσεις που αναφέρθηκαν</h2>
      {queue.data?.reported.length === 0 && <p>Δεν υπάρχουν αναφορές.</p>}
      <ul className="cards">
        {queue.data?.reported.map((p) => item(p, [
          { action: "approve", label: "Μένει", message: "Η ανάρτηση μένει στην κοινότητα." },
          { action: "reject", label: "Αφαιρείται", message: "Η ανάρτηση αφαιρέθηκε." },
        ]))}
      </ul>
    </>
  );
}
