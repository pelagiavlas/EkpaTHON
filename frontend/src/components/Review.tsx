import { useState, type FormEvent } from "react";
import { Check, CircleCheck, Flag, Info, ShieldCheck, X } from "lucide-react";
import { api, errorText } from "../api";
import { Notice } from "./common";
import type { Block } from "../types";

/** Calm label above the Easy-to-Read text: checked by a person, or a draft. */
export function ReviewLabel({ status, by }: { status: string; by: string | null }) {
  if (status === "reviewed") {
    return (
      <Notice tone="success" icon={ShieldCheck}>
        <p>Ελέγχθηκε από άνθρωπο{by ? ` (${by})` : ""}.</p>
      </Notice>
    );
  }
  return (
    <Notice icon={Info}>
      <p>Πρόχειρη απλοποίηση: μπορεί να έχει λάθη. Το πρωτότυπο είναι πάντα εδώ.</p>
    </Notice>
  );
}

const KINDS = [
  { value: "unclear", label: "Δεν το καταλαβαίνω" },
  { value: "wrong", label: "Νομίζω ότι είναι λάθος" },
  { value: "missing", label: "Λείπει κάτι" },
];

/** «Κάτι δεν μου φαίνεται σωστό»: one button per part of the text. Anonymous. */
export function ReportButton({ sectionId, blocks, offset }: { sectionId: number; blocks: Block[]; offset: number }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string | null>(null);
  const [block, setBlock] = useState<string>("");
  const [comment, setComment] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = `report-${sectionId}-${offset}`;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!kind) {
      setError("Διάλεξε τι δεν σου φαίνεται σωστό.");
      return;
    }
    try {
      const r = await api.post<{ message: string }>(`/sections/${sectionId}/reports`, {
        kind, block_index: block === "" ? null : Number(block), comment: comment.trim() || null,
      });
      setDone(r.message);
      setOpen(false);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  if (done) return <Notice tone="success" icon={CircleCheck} live><p>{done}</p></Notice>;
  if (!open) {
    return (
      <button type="button" className="btn btn-quiet report-btn" onClick={() => setOpen(true)}>
        <Flag aria-hidden="true" />
        Κάτι δεν μου φαίνεται σωστό
      </button>
    );
  }
  return (
    <form className="panel" onSubmit={send} noValidate aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>Κάτι δεν μου φαίνεται σωστό</h3>
      <fieldset className="field">
        <legend>Τι συμβαίνει;</legend>
        <div className="radio-cards">
          {KINDS.map((k) => (
            <label key={k.value} className={`radio-card ${kind === k.value ? "is-on" : ""}`}>
              <input type="radio" name={`${id}-kind`} checked={kind === k.value} onChange={() => setKind(k.value)} />
              <span>{k.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-block`}>Σε ποια παράγραφο; (προαιρετικό)</label>
        <select id={`${id}-block`} value={block} onChange={(e) => setBlock(e.target.value)}>
          <option value="">Σε όλο αυτό το κομμάτι</option>
          {blocks.map((b, i) => (
            <option key={i} value={offset + i}>
              Παράγραφος {i + 1}: {(b.text || b.formula || b.alt || "").replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, "$1").slice(0, 40)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-comment`}>Θες να γράψεις κάτι; (προαιρετικό)</label>
        <textarea id={`${id}-comment`} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      {error && <Notice tone="error" live>{error}</Notice>}
      <div className="actions actions-row">
        <button type="submit" className="btn btn-primary">
          <Check aria-hidden="true" />
          Αποστολή
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          <X aria-hidden="true" />
          Άκυρο
        </button>
      </div>
    </form>
  );
}
