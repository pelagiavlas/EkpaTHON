import { BookOpen, ExternalLink, HeartHandshake, Mail, Phone, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { Screen } from "../components/Screen";
import { Notice } from "../components/common";
import contacts from "../config/contacts.json";
import { useFeatures } from "../features";
import type { Supporter } from "../types";
import { useLoad } from "../useLoad";

const PLACEHOLDER = "ΠΡΟΣ ΕΠΙΒΕΒΑΙΩΣΗ";
const ICONS: Record<string, LucideIcon> = { study: BookOpen, feelings: HeartHandshake };
const INTRO = "Δεν είσαι μόνος. Διάλεξε με ποιον θέλεις να μιλήσεις.";
const NOBODY = "Η εφαρμογή δεν ειδοποιεί κανέναν. Εσύ αποφασίζεις αν και πότε θα επικοινωνήσεις.";

/** «Μίλα με κάποιον»: a calm support screen, not an emergency screen. Information only:
 *  it stores nothing (not that it was opened, not what was pressed) and changes nothing else.
 *  The contacts are built into the app (src/config/contacts.json); the only request is
 *  reading the active supporters, which are already on this device. */
export function HelpNowScreen() {
  const features = useFeatures();
  const { data: supporters } = useLoad<Supporter[]>("/supporters");
  const active = (supporters ?? []).filter((s) => s.active);
  const names = active.map((s) => `«${s.name}»`).join(", ");

  const listen = [
    { text: `Μίλα με κάποιον. ${INTRO}` },
    ...contacts.services.map((s) => ({ text: `${s.topic}: ${s.name}. ${s.description}` })),
    ...(active.length ? [{ text: `Ο υποστηρικτής σου: ${names}.` }] : []),
    { text: NOBODY },
    { text: `Αν κινδυνεύεις άμεσα, κάλεσε το ${contacts.emergency_number}.` },
  ];

  const emergency = (
    <section className="panel help-emergency" aria-labelledby="help-emergency-title">
      <h2 id="help-emergency-title" className="sr-only">Αν κινδυνεύεις άμεσα</h2>
      <p>
        Αν κινδυνεύεις άμεσα: <a className="text-link" href={`tel:${contacts.emergency_number}`}>κάλεσε το {contacts.emergency_number}</a>
      </p>
    </section>
  );

  if (!features.help_now) {
    return (
      <Screen title="Μίλα με κάποιον" back="/">
        {emergency}
      </Screen>
    );
  }

  return (
    <Screen title="Μίλα με κάποιον" back="/" listen={listen}>
      <p className="lead">{INTRO}</p>

      <ul className="help-options">
        {contacts.services.map((s) => {
          const Icon = ICONS[s.icon] ?? HeartHandshake;
          const verified = Boolean(s.verified_at);
          const shown = (v: string) => verified && v && v !== PLACEHOLDER;
          const titleId = `help-${s.id}`;
          return (
            <li key={s.id}>
              <section className="help-option" aria-labelledby={titleId}>
                <h2 id={titleId} className="with-icon">
                  <Icon aria-hidden="true" />
                  {s.topic}
                </h2>
                <p className="help-service">{s.name}</p>
                <p>{s.description}</p>
                {shown(s.hours) && <p>Ώρες: {s.hours}</p>}
                <div className="actions">
                  {shown(s.phone) && (
                    <a className="btn" href={`tel:${s.phone}`}>
                      <Phone aria-hidden="true" />
                      Τηλέφωνο: {s.phone}
                    </a>
                  )}
                  {shown(s.email) && (
                    <a className="btn" href={`mailto:${s.email}`}>
                      <Mail aria-hidden="true" />
                      Email: {s.email}
                    </a>
                  )}
                  <a className="btn" href={s.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden="true" />
                    {s.contact_label}
                    <span className="link-note">(ανοίγει σε νέα καρτέλα)</span>
                  </a>
                </div>
                {!verified && <p className="help-note">Τα τηλέφωνα και οι ώρες είναι στη σελίδα της Μονάδας.</p>}
              </section>
            </li>
          );
        })}

        {active.length > 0 && (
          <li>
            <section className="help-option" aria-labelledby="help-supporter">
              <h2 id="help-supporter" className="with-icon">
                <UserRound aria-hidden="true" />
                Ο υποστηρικτής σου
              </h2>
              <p className="help-service">{names}</p>
              <p>Μπορείς να επικοινωνήσεις όπως κάνεις συνήθως, με τηλέφωνο ή μήνυμα.</p>
            </section>
          </li>
        )}
      </ul>

      <Notice icon={ShieldCheck}>
        <p>{NOBODY}</p>
      </Notice>

      {emergency}
    </Screen>
  );
}
