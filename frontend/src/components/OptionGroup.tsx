import type { ReactNode } from "react";
import { Check } from "lucide-react";

/** A group of options where one is chosen (native radios: keyboard and screen readers work as expected). */
export function OptionGroup<T extends string | number | boolean>({ legend, name, value, options, onChange }: {
  legend: string;
  name: string;
  value: T;
  options: { value: T; label: string; preview?: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="radio-cards">
        {options.map((o) => (
          <label key={String(o.value)} className={`radio-card ${o.value === value ? "is-on" : ""}`}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>
              {o.label}
              {o.preview}
            </span>
            {o.value === value && <Check aria-hidden="true" className="tick" />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export const onOff = [
  { value: true, label: "Ναι" },
  { value: false, label: "Όχι" },
];

/** A button that stays pressed (aria-pressed) and shows a ✓ when it is, so the state never
 *  depends on colour alone, also in Windows High Contrast (WCAG 1.4.1). Only for real toggles. */
export function ToggleButton({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="btn btn-toggle" aria-pressed={pressed} onClick={onClick}>
      {children}
      {pressed && <Check aria-hidden="true" className="tick" />}
    </button>
  );
}

