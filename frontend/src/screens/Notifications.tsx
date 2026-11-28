import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { Screen } from "../components/Screen";
import { fullDateTime } from "../dates";
import { Loading, Notice } from "../components/common";
import type { AppNotification } from "../types";
import { useLoad } from "../useLoad";


/** Every notification, newest first. Only inside the app: no push, no email. */
export function NotificationsScreen() {
  const { data, error } = useLoad<AppNotification[]>("/notifications?all=true");
  return (
    <Screen title="Ειδοποιήσεις" back="/">
      {error && <Notice tone="error" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data?.length === 0 && <p className="lead">Δεν υπάρχουν ειδοποιήσεις.</p>}
      {data && data.length > 0 && (
        <ul className="cards">
          {data.map((n) => (
            <li key={n.id} className="card">
              <Bell aria-hidden="true" className="course-icon" />
              <span className="card-body">
                <span>{n.text}</span>
                <span className="step-count">{fullDateTime(n.created_at)}</span>
                <Link className="text-link" to={n.link}>Δες το<span className="sr-only">: {n.text}</span></Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}
