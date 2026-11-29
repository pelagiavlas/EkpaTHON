// The mascot (docs/ui-redesign.md chapter 7): the illustrator's 5 poses, never redrawn or recoloured.
// Always decorative: the message is always in text too. It moves once, under 5 seconds, and not at all
// with «Λιγότερη κίνηση» (styles.css).
import { CheerMascot } from "./CheerMascot";

export type Pose = "idle" | "wave" | "encourage" | "rest" | "cheer";

const FILE: Record<Exclude<Pose, "cheer">, string> = {
  idle: "/mascot/Mascot_Pose__1.svg",
  wave: "/mascot/Mascot_Pose__2.svg",
  encourage: "/mascot/Mascot_Pose__3.svg",
  rest: "/mascot/Mascot_Pose__4.svg",
};

export function Mascot({ pose, className = "" }: { pose: Pose; className?: string }) {
  if (pose === "cheer") return <CheerMascot className={className} />;
  return <img className={`sb-mascot pose-${pose} ${className}`} src={FILE[pose]} alt="" />;
}

/** The mascot whole inside its lavender circle (66% of its height), also while it moves. */
export function MascotDisc({ pose, className = "" }: { pose: Pose; className?: string }) {
  return (
    <span className={`mascot-disc ${className}`}>
      <Mascot pose={pose} />
    </span>
  );
}

/** «Σήμερα» waves only the first time each day; after that the mascot stands calm (ui-redesign 7). */
export function dailyGreeting(today = new Date()): Pose {
  const key = `sb-wave-${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  try {
    if (localStorage.getItem(key)) return "idle";
    localStorage.setItem(key, "1");
  } catch {
    return "idle"; // no storage (private mode): no motion rather than a wave every time
  }
  return "wave";
}
