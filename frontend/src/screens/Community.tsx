import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Check, CircleCheck, Clock, Flag, FlaskConical, LifeBuoy, MessageSquareReply, PenLine, Send, ShieldAlert, UserRound, X,
} from "lucide-react";
import { ApiError, api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { Loading, Notice } from "../components/common";
import { demoQuery, useFeatures } from "../features";
import type { CommunityMilestone, CommunityPost } from "../types";
import { useLoad } from "../useLoad";

const MAX = 500;
const KEY = "studybuddy-community";
const SENT = "Στάλθηκε για έγκριση. Θα εμφανιστεί όταν την δει ένας επόπτης.";
const IDEAS = ["Ανεμώνη", "Πεύκο", "Κουκουβάγια", "Θαλασσινή", "Νυχτοπούλι", "Βελανιδιά"];
const dayFmt = new Intl.DateTimeFormat("el-GR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

// The pseudonym stays in this browser only: the server never links it to the profile.
function readPseudonym(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function usePseudonym() {
  const [pseudonym, setPseudonym] = useState(readPseudonym);
  const save = (name: string) => {
    try {
      if (name) localStorage.setItem(KEY, name);
      else localStorage.removeItem(KEY);
    } catch {
      /* storage blocked: the pseudonym lasts for this visit */
    }
    setPseudonym(name);
  };
  return { pseudonym, save };
}

function DemoBanner() {
  return (
    <Notice icon={FlaskConical}>
      <p><strong>Δοκιμαστική λειτουργία με προσομοιωμένα δεδομένα.</strong> Δεν είναι ενεργή στην πραγματική εφαρμογή.</p>
    </Notice>
  );
}

/** «Κοινότητα»: exists only in demo mode. Outside it, the screen says so and asks nothing from the server. */
export function CommunityScreen() {
  const features = useFeatures();
  const { pseudonym, save } = usePseudonym();
  const q = demoQuery(features.demo);
  const posts = useLoad<CommunityPost[]>(features.community && pseudonym ? `/community/posts${q}` : null);
  const [writing, setWriting] = useState(false);
  const [status, setStatus] = useState("");

  const sent = (message: string) => {
    setStatus(message);
    setWriting(false);
    posts.reload();
  };

  return (
    <Screen title="Κοινότητα φοιτητών" back="/forum">
      {!features.community ? (
        <Notice><p>Η κοινότητα δεν είναι ενεργή. Υπάρχει μόνο ως δοκιμή, για την παρουσίαση.</p></Notice>
      ) : !pseudonym ? (
        <>
          <DemoBanner />
          <Welcome onDone={save} />
        </>
      ) : (
        <>
          <DemoBanner />
          <p>
            Γράφεις ως <strong>«{pseudonym}»</strong>.{" "}
            <button type="button" className="link-button" onClick={() => save("")}>Άλλαξε ψευδώνυμο</button>
          </p>
          <p className="saved" role="status">{status}</p>
          {writing ? (
            <PostForm pseudonym={pseudonym} q={q} onSent={() => sent(SENT)} onCancel={() => setWriting(false)}
              label="Τι θέλεις να γράψεις στην κοινότητα;" />
          ) : (
            <div className="actions actions-row">
              <button type="button" className="btn btn-primary" onClick={() => { setStatus(""); setWriting(true); }}>
                <PenLine aria-hidden="true" />
                Νέα ανάρτηση
              </button>
              <Link className="btn" to="/community/milestone">
                <Flag aria-hidden="true" />
                Μοιράσου ένα ορόσημο
              </Link>
            </div>
          )}

          <h2>Αναρτήσεις</h2>
          {posts.error && <Notice tone="error" live>{posts.error}</Notice>}
          {!posts.data && !posts.error && <Loading />}
          {posts.data?.length === 0 && <p>Δεν υπάρχουν ακόμα αναρτήσεις.</p>}
          <ul className="forum-list">
            {posts.data?.map((p) => (
              <li key={p.id}>
                <PostCard post={p} q={q} pseudonym={pseudonym} onChange={sent} />
              </li>
            ))}
          </ul>
          <p>
            Για την παρουσίαση: <Link className="text-link" to="/community/moderate">δες τι βλέπει ο επόπτης</Link>.
          </p>
        </>
      )}
    </Screen>
  );
}

/** First visit: the rules in Easy-to-Read, and a pseudonym. Never the real name. */
function Welcome({ onDone }: { onDone: (name: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim().replace(/\s+/g, " ");
    if (clean.length < 2 || clean.length > 30) {
      setError("Το ψευδώνυμο θέλει από 2 μέχρι 30 χαρακτήρες.");
      input.current?.focus();
      return;
    }
    onDone(clean);
  };

  return (
    <>
      <section aria-labelledby="rules-title">
        <h2 id="rules-title">Οι κανόνες της κοινότητας</h2>
        <ul className="plain-list">
          <li>Γράφεις με σεβασμό. Όλοι εδώ μαθαίνουν.</li>
          <li>Δεν γράφεις προσωπικά στοιχεία: όνομα, τηλέφωνο, email ή διεύθυνση. Ούτε δικά σου ούτε άλλων.</li>
          <li>Ό,τι γράφεις το βλέπουν όλοι. Δεν υπάρχουν προσωπικά μηνύματα.</li>
          <li>Κάθε ανάρτηση τη βλέπει πρώτα ένας επόπτης. Μετά τη βλέπουν οι άλλοι.</li>
          <li>Αν κάτι σε ενοχλεί, πατάς «Ανέφερε». Η ανάρτηση κρύβεται για σένα και τη βλέπει ο επόπτης.</li>
          <li>
            Αν θες να μιλήσεις με κάποιον για το πώς νιώθεις, υπάρχει το{" "}
            <Link className="text-link" to="/help"><LifeBuoy aria-hidden="true" />Μίλα με κάποιον</Link>.
          </li>
        </ul>
      </section>
      <form onSubmit={submit} noValidate aria-labelledby="pseudonym-title">
        <h2 id="pseudonym-title">Διάλεξε ψευδώνυμο</h2>
        <div className="field">
          <label htmlFor="pseudonym">Ψευδώνυμο</label>
          <p id="pseudonym-hint" className="field-hint">Οι άλλοι θα βλέπουν μόνο αυτό. Όχι το πραγματικό σου όνομα.</p>
          <input id="pseudonym" ref={input} value={name} maxLength={30} autoComplete="off"
            onChange={(e) => setName(e.target.value)} aria-invalid={!!error}
            aria-describedby={error ? "pseudonym-hint pseudonym-error" : "pseudonym-hint"} />
          {error && <p id="pseudonym-error" className="field-error" role="alert">{error}</p>}
        </div>
        <p id="ideas-title">Ιδέες για ψευδώνυμο:</p>
        <div className="actions actions-row" role="group" aria-labelledby="ideas-title">
          {IDEAS.slice(0, 3).map((idea) => (
            <button key={idea} type="button" className="btn" onClick={() => { setName(idea); setError(null); input.current?.focus(); }}>
              {idea}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-primary">
            <Check aria-hidden="true" />
            Συμφωνώ με τους κανόνες και μπαίνω
          </button>
        </div>
      </form>
    </>
  );
}

/** A new post or a reply. Text only, at most 500 characters. Contact details need a second yes. */
function PostForm({ pseudonym, q, parentId, label, onSent, onCancel }: {
  pseudonym: string;
  q: string;
  parentId?: number;
  label: string;
  onSent: () => void;
  onCancel: () => void;
}) {
  const id = `post-text-${parentId ?? "new"}`;
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const warningRef = useRef<HTMLDivElement>(null);

  useEffect(() => box.current?.focus(), []);

  const send = async (confirmContact = false) => {
    if (!text.trim()) {
      setError("Γράψε κάτι πριν το στείλεις.");
      box.current?.focus();
      return;
    }
    try {
      await api.post(`/community/posts${q}`, { pseudonym, text, parent_id: parentId ?? null, confirm_contact: confirmContact });
      onSent();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setWarning(err.message);
        setTimeout(() => warningRef.current?.focus(), 0);
      } else {
        setError(errorText(err));
      }
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setWarning(null);
    send();
  };

  return (
    <form onSubmit={submit} noValidate className="panel">
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <textarea id={id} ref={box} rows={4} maxLength={MAX} value={text}
          onChange={(e) => { setText(e.target.value); setWarning(null); }}
          aria-invalid={!!error} aria-describedby={`${id}-count${error ? ` ${id}-error` : ""}`} />
        <p id={`${id}-count`} className="field-hint">{text.length} από {MAX} χαρακτήρες. Μόνο κείμενο.</p>
        {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
      </div>
      {warning ? (
        <div ref={warningRef} tabIndex={-1}>
          <Notice tone="calm" icon={ShieldAlert}>
            <p>{warning}</p>
            <div className="actions actions-row">
              <button type="button" className="btn" onClick={() => send(true)}>
                <Send aria-hidden="true" />
                Ναι, μοιράσου το
              </button>
              <button type="button" className="btn btn-primary" onClick={() => { setWarning(null); box.current?.focus(); }}>
                <PenLine aria-hidden="true" />
                Όχι, θα το αλλάξω
              </button>
            </div>
          </Notice>
        </div>
      ) : (
        <div className="actions actions-row">
          <button type="submit" className="btn btn-primary">
            <Send aria-hidden="true" />
            Στείλε για έγκριση
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            <X aria-hidden="true" />
            Άκυρο
          </button>
        </div>
      )}
    </form>
  );
}

function StatusNote({ post }: { post: CommunityPost }) {
  if (post.status === "pending") {
    return <p className="forum-status"><Clock aria-hidden="true" /> Σε αναμονή: θα εμφανιστεί όταν την δει ένας επόπτης. Τη βλέπεις μόνο εσύ.</p>;
  }
  if (post.status === "rejected") {
    return <p className="forum-status"><X aria-hidden="true" /> Δεν δημοσιεύτηκε. Τη βλέπεις μόνο εσύ.</p>;
  }
  return null;
}

function PostBody({ post, headingId, level }: { post: CommunityPost; headingId: string; level: 3 | 4 }) {
  const Heading = level === 3 ? "h3" : "h4";
  return (
    <>
      <Heading id={headingId} className="forum-author with-icon">
        {post.kind === "milestone" ? <Flag aria-hidden="true" /> : <UserRound aria-hidden="true" />}
        {post.pseudonym}
        {post.kind === "milestone" && <span className="forum-kind"> μοιράστηκε ένα ορόσημο</span>}
      </Heading>
      <p className="forum-date">{dayFmt.format(new Date(post.created_at))}</p>
      <p className="forum-text">{post.text}</p>
      {post.own && <StatusNote post={post} />}
    </>
  );
}

/** One post with its replies. `preview`: exactly how others will see it, without buttons. */
export function PostCard({ post, q, pseudonym, onChange, preview = false }: {
  post: CommunityPost;
  q?: string;
  pseudonym?: string;
  onChange?: (message: string) => void;
  preview?: boolean;
}) {
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = `post-${post.id}`;

  const report = async (p: CommunityPost) => {
    try {
      await api.post(`/community/posts/${p.id}/report${q}`);
      onChange?.("Η ανάρτηση κρύφτηκε για σένα. Θα τη δει ένας επόπτης.");
    } catch (err) {
      setError(errorText(err));
    }
  };

  const reportButton = (p: CommunityPost) => !preview && !p.own && (
    <button type="button" className="btn btn-quiet" onClick={() => report(p)} aria-label={`Ανέφερε: ${p.pseudonym}, ${dayFmt.format(new Date(p.created_at))}`}>
      <Flag aria-hidden="true" />
      Ανέφερε
    </button>
  );

  return (
    <article className={`forum-post ${post.kind === "milestone" ? "forum-milestone" : ""}`} aria-labelledby={titleId}>
      <PostBody post={post} headingId={titleId} level={3} />
      {error && <Notice tone="error" live>{error}</Notice>}
      {post.replies.length > 0 && (
        <ul className="forum-replies" aria-label={`Απαντήσεις στο «${post.pseudonym}»`}>
          {post.replies.map((r) => (
            <li key={r.id}>
              <article aria-labelledby={`post-${r.id}`}>
                <PostBody post={r} headingId={`post-${r.id}`} level={4} />
                <div className="actions actions-row">{reportButton(r)}</div>
              </article>
            </li>
          ))}
        </ul>
      )}
      {!preview && (
        replying && pseudonym && q !== undefined ? (
          <PostForm pseudonym={pseudonym} q={q} parentId={post.id} label={`Η απάντησή σου στο «${post.pseudonym}»`}
            onSent={() => { setReplying(false); onChange?.(SENT); }} onCancel={() => setReplying(false)} />
        ) : (
          <div className="actions actions-row">
            {post.status === "approved" && post.kind !== "milestone" && (
              <button type="button" className="btn" onClick={() => setReplying(true)}
                aria-label={`Απάντησε: ${post.pseudonym}, ${dayFmt.format(new Date(post.created_at))}`}>
                <MessageSquareReply aria-hidden="true" />
                Απάντησε
              </button>
            )}
            {reportButton(post)}
          </div>
        )
      )}
    </article>
  );
}

/** «Μοιράσου ένα ορόσημο»: choose, see the preview exactly as others will, then yes or no. Never automatic. */
export function ShareMilestoneScreen() {
  const navigate = useNavigate();
  const features = useFeatures();
  const { pseudonym } = usePseudonym();
  const q = demoQuery(features.demo);
  const milestones = useLoad<CommunityMilestone[]>(features.community && pseudonym ? `/community/milestones${q}` : null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewTitle = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const milestone = milestones.data?.find((m) => m.key === chosen);

  const share = async () => {
    if (!milestone) return;
    try {
      await api.post(`/community/milestones/${milestone.key}/share${q}`, { pseudonym, confirm: true });
      setDone(true);
      setTimeout(() => doneRef.current?.focus(), 0);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const shown: CommunityPost | null = milestone ? {
    id: 0, pseudonym, text: milestone.share_text, kind: "milestone", status: "approved",
    created_at: new Date().toISOString(), own: false, replies: [],
  } : null;

  return (
    <Screen title="Μοιράσου ένα ορόσημο" back="/community">
      {!features.community ? (
        <Notice><p>Η κοινότητα δεν είναι ενεργή. Υπάρχει μόνο ως δοκιμή, για την παρουσίαση.</p></Notice>
      ) : !pseudonym ? (
        <p>Πρώτα χρειάζεται ψευδώνυμο. <Link className="text-link" to="/community">Πήγαινε στην Κοινότητα</Link></p>
      ) : done ? (
        <div ref={doneRef} tabIndex={-1}>
          <Notice tone="success" icon={CircleCheck} live><p>{SENT}</p></Notice>
          <div className="actions">
            <Link className="btn btn-primary" to="/community">Πίσω στην Κοινότητα</Link>
          </div>
        </div>
      ) : (
        <>
          <DemoBanner />
          <p>Μοιράζεσαι μόνο αν το θες. Πριν σταλεί, βλέπεις ακριβώς τι θα δουν οι άλλοι.</p>
          {milestones.error && <Notice tone="error" live>{milestones.error}</Notice>}
          {!milestones.data && !milestones.error && <Loading />}
          {milestones.data?.length === 0 && <p>Δεν έχεις ακόμα ορόσημα για να μοιραστείς.</p>}
          {milestones.data && milestones.data.length > 0 && !preview && (
            <>
              <fieldset className="field">
                <legend>Ποιο ορόσημο θες να μοιραστείς;</legend>
                <div className="radio-cards">
                  {milestones.data.map((m) => (
                    <label key={m.key} className={`radio-card ${chosen === m.key ? "is-on" : ""}`}>
                      <input type="radio" name="milestone" checked={chosen === m.key} onChange={() => setChosen(m.key)} />
                      <span>{m.text}</span>
                      {chosen === m.key && <Check aria-hidden="true" className="tick" />}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="actions">
                <button type="button" className="btn btn-primary" aria-disabled={!chosen}
                  onClick={() => { if (chosen) { setPreview(true); setTimeout(() => previewTitle.current?.focus(), 0); } }}>
                  Δες πώς θα φαίνεται
                </button>
              </div>
            </>
          )}
          {preview && shown && (
            <section aria-labelledby="preview-title">
              <h2 id="preview-title" ref={previewTitle} tabIndex={-1}>Έτσι θα το δουν οι άλλοι</h2>
              <PostCard post={shown} preview />
              <p>Δεν φαίνονται νούμερα, μαθήματα ή τρόπος μελέτης. Θα το δει πρώτα ένας επόπτης.</p>
              <p className="lead">Θες να το μοιραστείς;</p>
              {error && <Notice tone="error" live>{error}</Notice>}
              <div className="actions actions-row">
                <button type="button" className="btn btn-primary" onClick={share}>
                  <Send aria-hidden="true" />
                  Ναι, μοιράσου το
                </button>
                <button type="button" className="btn" onClick={() => navigate("/community")}>
                  <X aria-hidden="true" />
                  Όχι
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </Screen>
  );
}
