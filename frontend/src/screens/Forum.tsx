// Step 8: questions from the student to the people they trust. No accounts, no other students:
// only people with an active supporter link can read and answer. Student screens say "εσύ";
// supporter screens (under /shared/<token>) say "εσείς".

import { useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { CircleCheck, MessageCircle, Plus, Send, UserRound, UsersRound } from "lucide-react";
import { useFeatures } from "../features";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { fullDateTime } from "../dates";
import { Loading, Notice } from "../components/common";
import { OptionGroup } from "../components/OptionGroup";
import type { ForumThread, ThreadSummary } from "../types";
import { useLoad } from "../useLoad";


function ThreadList({ threads, to, waiting }: { threads: ThreadSummary[]; to: (id: number) => string; waiting: string }) {
  return (
    <ul className="cards">
      {threads.map((t) => (
        <li key={t.id}>
          <Link className="card card-link" to={to(t.id)}>
            <MessageCircle aria-hidden="true" className="course-icon" />
            <span className="card-body">
              <span className="card-title">{t.title}</span>
              {t.section_label && <span>Ενότητα: {t.section_label}</span>}
              <span>{t.last_from === "supporter" ? "Υπάρχει απάντηση" : waiting} · {t.posts} {t.posts === 1 ? "μήνυμα" : "μηνύματα"}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The conversation and a reply box. `you` names the reader's own messages. */
function Conversation({ thread, you, replyLabel, send }: {
  thread: ForumThread;
  you: "student" | "supporter";
  replyLabel: string;
  send: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setError("Γράψε το μήνυμα πριν το στείλεις.");
      return;
    }
    try {
      await send(text);
      setText("");
      setError(null);
      setSent((n) => n + 1);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      {thread.section_label && <p className="step-count">Ενότητα: {thread.section_label}</p>}
      <ol className="posts">
        {thread.posts.map((p) => (
          <li key={p.id} className={`post post-${p.author}`}>
            <p className="post-author">
              {p.author === "student" ? <MessageCircle aria-hidden="true" /> : <UserRound aria-hidden="true" />}
              {p.author === you ? (you === "student" ? "Εσύ" : "Εσείς") : p.author === "student" ? "Ο φοιτητής" : p.author_name}
              <span className="post-when"> · {fullDateTime(p.created_at)}</span>
            </p>
            <p className="post-text">{p.text}</p>
          </li>
        ))}
      </ol>
      {sent > 0 && <Notice key={sent} tone="success" icon={CircleCheck} live><p>Το μήνυμα στάλθηκε.</p></Notice>}
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="reply">{replyLabel}</label>
          <textarea id="reply" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
            aria-invalid={!!error} aria-describedby={error ? "reply-error" : undefined} />
          {error && <p id="reply-error" className="field-error" role="alert">{error}</p>}
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-primary">
            <Send aria-hidden="true" />
            Στείλε
          </button>
        </div>
      </form>
    </>
  );
}

// --- the student ---------------------------------------------------------------------------

export function ForumScreen() {
  const { data, error } = useLoad<ThreadSummary[]>("/forum/threads");
  const features = useFeatures();
  return (
    <Screen title="Ρώτα κάποιον" back="/help">
      <h2>Οι άνθρωποί μου</h2>
      <p>Ρώτα τους ανθρώπους που εμπιστεύεσαι. Βλέπουν τις ερωτήσεις μόνο όσοι έχουν πρόσβαση στην πρόοδό σου.</p>
      <div className="actions">
        <Link className="btn btn-primary" to="/forum/new">
          <Plus aria-hidden="true" />
          Νέα ερώτηση
        </Link>
      </div>
      {error && <Notice tone="error" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data?.length === 0 && <p>Δεν έχεις κάνει ακόμα ερώτηση.</p>}
      {data && data.length > 0 && <ThreadList threads={data} to={(id) => `/forum/${id}`} waiting="Περιμένει απάντηση" />}
      {features.community && (
        <section aria-labelledby="community-title">
          <h2 id="community-title">Κοινότητα φοιτητών (δοκιμαστική)</h2>
          <p>Άλλοι φοιτητές, με ψευδώνυμο. Ό,τι γράφεις το βλέπουν οι άλλοι μόνο αφού το ελέγξει ένας επόπτης.</p>
          <div className="actions">
            <Link className="btn" to="/community">
              <UsersRound aria-hidden="true" />
              Πήγαινε στην Κοινότητα
            </Link>
          </div>
        </section>
      )}
    </Screen>
  );
}

// Common questions about a section: one tap fills in the question, which can still be changed.
// «Δεν ξέρω αυτή τη λέξη» and «Κάτι δεν μου φαίνεται σωστό» live here now.
const COMMON = [
  "Δεν καταλαβαίνω μια λέξη",
  "Δεν καταλαβαίνω το παράδειγμα",
  "Δεν καταλαβαίνω τον τύπο",
  "Μπορείς να μου το εξηγήσεις αλλιώς;",
  "Κάτι δεν μου φαίνεται σωστό",
];

export function NewThreadScreen() {
  const [search] = useSearchParams();
  const sectionId = Number(search.get("section")) || null;
  const section = useLoad<{ number: string | null; title: string }>(sectionId ? `/sections/${sectionId}/study` : null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ id: number; seen_by: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!title.trim() || !text.trim()) {
      setError("Γράψε την ερώτηση και λίγα λόγια για αυτήν.");
      return;
    }
    setBusy(true);
    try {
      setMade(await api.post<{ id: number; seen_by: string[] }>("/forum/threads", { title, text, section_id: sectionId }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (made) {
    return (
      <Screen title="Η ερώτησή σου στάλθηκε" back="/forum">
        {made.seen_by.length > 0 ? (
          <Notice tone="success" icon={CircleCheck} live><p>Θα τη δει: {made.seen_by.join(", ")}. Όταν απαντήσει, θα το δεις στο «Σήμερα».</p></Notice>
        ) : (
          <Notice tone="calm" live>
            <p>
              Δεν έχεις δώσει ακόμα πρόσβαση σε κάποιον, οπότε δεν θα τη δει κανείς. Μπορείς να δώσεις πρόσβαση στις{" "}
              <Link to="/settings/supporter">Ρυθμίσεις → Υποστηρικτής</Link>.
            </p>
          </Notice>
        )}
        <div className="actions">
          <Link className="btn btn-primary" to={`/forum/${made.id}`}>
            <MessageCircle aria-hidden="true" />
            Δες την ερώτηση
          </Link>
        </div>
      </Screen>
    );
  }

  const where = section.data ? (section.data.number ? `${section.data.number} ${section.data.title}` : section.data.title) : null;
  return (
    <Screen title="Νέα ερώτηση" back={sectionId ? `/sections/${sectionId}` : "/forum"}>
      {where && <p className="step-count">Για την ενότητα {where}</p>}
      <form onSubmit={submit} noValidate>
        <OptionGroup legend="Συχνές ερωτήσεις" name="common" value={COMMON.includes(title) ? title : ""}
          options={COMMON.map((q) => ({ value: q, label: q }))} onChange={(q) => setTitle(q)} />
        <div className="field">
          <label htmlFor="thread-title">Τι θέλεις να ρωτήσεις; (σύντομα)</label>
          <input id="thread-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} autoComplete="off"
            aria-invalid={!!error && !title.trim()} aria-describedby={error ? "thread-error" : undefined} />
        </div>
        <div className="field">
          <label htmlFor="thread-text">Γράψε περισσότερα</label>
          <textarea id="thread-text" rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
            aria-invalid={!!error && !text.trim()} aria-describedby={error ? "thread-error" : undefined} />
        </div>
        {error && <div id="thread-error"><Notice tone="error" live>{error}</Notice></div>}
        <div className="actions">
          <button type="submit" className="btn btn-primary" aria-disabled={busy}>
            <Send aria-hidden="true" />
            Στείλε την ερώτηση
          </button>
        </div>
      </form>
    </Screen>
  );
}

export function ThreadScreen() {
  const { id } = useParams();
  const thread = useLoad<ForumThread>(`/forum/threads/${id}`);
  return (
    <Screen title={thread.data?.title ?? "Ερώτηση"} back="/forum">
      {thread.error && <Notice tone="error" live>{thread.error}</Notice>}
      {!thread.data && !thread.error && <Loading />}
      {thread.data && (
        <Conversation thread={thread.data} you="student" replyLabel="Γράψε κάτι ακόμα"
          send={async (text) => {
            await api.post(`/forum/threads/${id}/posts`, { text });
            thread.reload();
          }} />
      )}
    </Screen>
  );
}

// --- a supporter (from their link) -------------------------------------------------------

export function SupporterForumScreen() {
  const { token } = useParams();
  const { data, error } = useLoad<ThreadSummary[]>(`/shared/${token}/forum`);
  return (
    <Screen title="Ερωτήσεις του φοιτητή" hideNav back={`/shared/${token}`}>
      <p>Ο φοιτητής σάς στέλνει ερωτήσεις εδώ. Όταν απαντάτε, το βλέπει στο «Σήμερα».</p>
      {error && <Notice tone="calm" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data?.length === 0 && <p>Δεν υπάρχουν ερωτήσεις.</p>}
      {data && data.length > 0 && (
        <ThreadList threads={data} to={(id) => `/shared/${token}/forum/${id}`} waiting="Περιμένει την απάντησή σας" />
      )}
    </Screen>
  );
}

export function SupporterThreadScreen() {
  const { token, id } = useParams();
  const thread = useLoad<ForumThread>(`/shared/${token}/forum/${id}`);
  return (
    <Screen title={thread.data?.title ?? "Ερώτηση"} hideNav back={`/shared/${token}/forum`}>
      {thread.error && <Notice tone="calm" live>{thread.error}</Notice>}
      {!thread.data && !thread.error && <Loading />}
      {thread.data && (
        <Conversation thread={thread.data} you="supporter" replyLabel="Η απάντησή σας (απλές λέξεις, μικρές προτάσεις)"
          send={async (text) => {
            await api.post(`/shared/${token}/forum/${id}/posts`, { text });
            thread.reload();
          }} />
      )}
    </Screen>
  );
}
