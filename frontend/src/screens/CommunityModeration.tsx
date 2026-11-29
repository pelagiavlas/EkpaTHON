// «Κοινότητα φοιτητών» moderation (demo only). Written for the moderator, not the student.
// Nothing appears to others before it is approved; a reported post comes back here.

import { useRef, useState } from "react";
import { Check, Flag, X } from "lucide-react";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { Loading, Notice } from "../components/common";
import { demoQuery, useFeatures } from "../features";
import type { CommunityReviewPost } from "../types";
import { useLoad } from "../useLoad";

const dayFmt = new Intl.DateTimeFormat("el-GR", { day: "numeric", month: "long" });

export function CommunityModerationScreen() {
  const features = useFeatures();
  return (
    <Screen title="Έλεγχος κοινότητας" back="/community">
      {features.community
        ? <CommunityReview q={demoQuery(features.demo)} />
        : <Notice><p>Η κοινότητα δεν είναι ενεργή. Υπάρχει μόνο ως δοκιμή, για την παρουσίαση.</p></Notice>}
    </Screen>
  );
}

const KIND: Record<CommunityReviewPost["kind"], string> = { post: "Ανάρτηση", reply: "Απάντηση", milestone: "Ορόσημο" };

/** «Κοινότητα» (demo only): nothing appears to others before a moderator approves it,
 *  and a reported post comes back here. */
function CommunityReview({ q }: { q: string }) {
  const queue = useLoad<{ pending: CommunityReviewPost[]; reported: CommunityReviewPost[] }>(`/community/moderation${q}`);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const decide = async (p: CommunityReviewPost, action: "approve" | "reject", message: string) => {
    try {
      await api.post(`/community/moderation/${p.id}/${action}${q}`);
      setStatus(message);
      setError(null);
      queue.reload();
      heading.current?.focus();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const item = (p: CommunityReviewPost, actions: { action: "approve" | "reject"; label: string; message: string }[]) => (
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
