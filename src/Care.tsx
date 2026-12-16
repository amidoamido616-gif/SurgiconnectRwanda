import {
  useState,
  useEffect,
  lazy,
  Suspense,
  useCallback,
  type FormEvent,
  type ReactNode,
} from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  MapPin,
  ShieldCheck,
  MessageSquare,
  Activity,
  RefreshCw,
} from "lucide-react";
import { request, type Facility, type Session } from "./api";
import { useText } from "./Shared";
import "./journey.css";
const MapView = lazy(() => import("./Map"));
type Stage = { stage: string; status: string; at?: string; hospital?: string };
type EventRow = {
  id: number;
  kind: string;
  at: string;
  text: string;
  parent?: number;
  sender?: string;
  own?: boolean;
  status: string;
  due?: string;
  document?: boolean;
};
type Timeline = {
  id: number;
  name: string;
  hospital: string;
  status: string;
  priority: string;
  latest: Stage;
  stages: Stage[];
  activity: EventRow[];
  appointments: { start: string; status: string }[];
};
type Summary = {
  cases: {
    id: number;
    patient__full_name: string;
    procedure__name: string;
    status: string;
  }[];
  agenda?: {
    referrals: {
      id: number;
      waiting_id: number;
      destination__name: string;
      waiting__procedure__name: string;
      created_at: string;
    }[];
    follow_ups: {
      id: number;
      waiting_id: number;
      hospital__name: string;
      waiting__procedure__name: string;
      due: string;
    }[];
    documents: number;
  };
  registered: string;
  completed: number;
  fields: number;
  verified: string;
  linked: boolean;
  alerts: Record<string, boolean>;
  support: EventRow[];
  grants: {
    id: number;
    patient__full_name: string;
    caregiver__username: string;
    caregiver_id: number;
    reviewer_id: number;
    expires: string;
  }[];
};
type Match = Facility & {
  capacity_checked?: string;
  next_slot: string | null;
  covered: boolean;
  days: number | null;
};
const when = (value: string) =>
  new Date(value).toLocaleString(undefined, { timeZone: "Africa/Kigali" });
const title = (v: string) => v.replaceAll("_", " ");
const stages = [
  "Registration|Kwiyandikisha|Inscription",
  "Medical assessment|Isuzuma|Évaluation médicale",
  "Referral submitted|Koherezwa|Demande envoyée",
  "Referral review|Isuzuma ry’ubusabe|Examen de la demande",
  "Hospital acceptance|Kwakirwa|Acceptation",
  "Preoperative assessment|Isuzuma mbere yo kubagwa|Évaluation préopératoire",
  "Surgery scheduled|Gahunda yo kubagwa|Intervention prévue",
  "Surgery completed|Kubagwa|Intervention terminée",
  "Recovery|Gukira|Rétablissement",
  "Follow-up care|Gukurikirana|Suivi",
];
function Track({ item }: { item: Timeline }) {
  const t = useText();
  const completed = item.stages.filter((v) => v.status === "completed").length;
  return (
    <section>
      <h3>
        <Activity />
        {item.name}
      </h3>
      <p>
        {item.hospital} · {title(item.status)} · {item.priority}
      </p>
      {item.latest?.at && (
        <div className="care-latest">
          <strong>
            {t(
              "Latest recorded stage|Icyiciro giheruka|Dernière étape enregistrée",
            )}
          </strong>
          <span>
            {t(
              stages[
                item.stages.findIndex((s) => s.stage === item.latest.stage)
              ] || title(item.latest.stage),
            )}{" "}
            · {title(item.latest.status)}
          </span>
          <small>
            {item.latest.hospital} · {when(item.latest.at)}
          </small>
        </div>
      )}
      <strong>
        {completed} / {item.stages.length} stages documented as complete
      </strong>
      <progress
        max={item.stages.length}
        value={completed}
        aria-label="Recorded progress"
      />
      <ol className="care-track">
        {item.stages.map((v, i) => (
          <li
            key={v.stage}
            data-state={v.status}
            aria-current={v.status === "current" ? "step" : undefined}
          >
            {v.status === "completed" ? (
              <CheckCircle2 />
            ) : v.at ? (
              <Clock />
            ) : (
              <Circle />
            )}
            <div>
              {t(stages[i])}
              <small>
                {v.status === "upcoming" ? "Not recorded" : title(v.status)}{" "}
                {v.at && " · " + when(v.at)}
              </small>
              {v.hospital && <small>{v.hospital}</small>}
            </div>
          </li>
        ))}
      </ol>
      {item.appointments.map((a) => (
        <p key={a.start}>
          {title(a.status)} · {when(a.start)}
        </p>
      ))}
      <p>
        Stages may be skipped or repeated. Follow instructions from your care
        team.
      </p>
    </section>
  );
}
function Finder({ token, item }: { token: string; item: Timeline }) {
  const [rows, set] = useState<Match[]>(),
    [point, locate] = useState<GeolocationCoordinates>(),
    [error, fail] = useState(""),
    [map, toggle] = useState(false),
    [district, select] = useState("");
  const choose = useCallback((d: string) => select(d), []);
  useEffect(() => {
    let live = true,
      pending = false;
    async function refresh() {
      if (pending || !live) return;
      pending = true;
      try {
        const options = await request<Match[]>(
          "care/?matches=1&waiting=" + item.id,
          token,
        );
        if (live) {
          set(options);
          fail("");
          select((old) => (options.some((r) => r.district === old) ? old : ""));
        }
      } catch (e) {
        if (live) {
          set(undefined);
          fail((e as Error).message);
        }
      } finally {
        pending = false;
      }
    }
    function check() {
      if (!document.hidden) void refresh();
    }
    void refresh();
    const timer = setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [token, item.id]);
  const distance = (r: Match) =>
    point
      ? 111 *
        Math.hypot(
          r.lat - point.latitude,
          (r.lng - point.longitude) *
            Math.cos((point.latitude * Math.PI) / 180),
        )
      : 0;
  const rank = (r: Match) =>
    r.next_slot
      ? Date.parse(r.next_slot)
      : r.days !== null
        ? Date.now() + r.days * 86400000
        : Infinity;
  const options = rows
    ?.filter((r) => !district || r.district === district)
    .sort((a, b) => {
      const time = rank(a) - rank(b),
        insurance = Number(b.covered) - Number(a.covered);
      return (
        (item.priority === "Urgent" ? time || insurance : insurance || time) ||
        distance(a) - distance(b)
      );
    });
  return (
    <section>
      <h3>
        <MapPin /> Hospital options
      </h3>
      <p>
        Based on recorded specialty, surgeon, equipment, theatre and bed
        availability. Historical waits and released slots are estimates. Your
        clinician confirms suitability.
      </p>
      {error && <p role="alert">{error}</p>}
      {!rows && !error ? (
        <p>Checking availability…</p>
      ) : !rows?.length ? (
        <p>
          No published matches for this procedure. Contact the responsible
          hospital.
        </p>
      ) : (
        <>
          <div className="identity-actions">
            <button
              onClick={() =>
                point
                  ? locate(undefined)
                  : navigator.geolocation
                    ? navigator.geolocation.getCurrentPosition(
                        (p) => locate(p.coords),
                        () => fail("Location unavailable."),
                      )
                    : fail("Location unavailable.")
              }
            >
              {point
                ? "Stop using location"
                : "Use my location on this device for distance"}
            </button>
            <button onClick={() => toggle(!map)}>
              {map ? "Hide map" : "Show map"}
            </button>
            {district && (
              <button onClick={() => select("")}>Clear {district}</button>
            )}
          </div>
          {map && (
            <Suspense fallback={<p>Loading map…</p>}>
              <MapView rows={rows} select={choose} />
            </Suspense>
          )}
          {options?.map((r) => (
            <article key={r.id} id={"facility-" + r.id}>
              <strong>{r.name}</strong>{" "}
              {point && distance(r).toFixed(1) + " km"}
              <p>
                {r.services.join(", ")} · {r.phone} ·{" "}
                {r.covered ? "Insurance listed" : "Confirm insurance"}
              </p>
              <p>
                {r.next_slot
                  ? "Released slot " + when(r.next_slot)
                  : "No released slot"}{" "}
                ·{" "}
                {r.days === null
                  ? "Wait unknown"
                  : r.days + " days historical median"}
              </p>
              {r.capacity_checked && (
                <small>Oldest capacity update {when(r.capacity_checked)}</small>
              )}
              <small>Directory checked {when(r.verified)}</small>{" "}
              <a
                target="_blank"
                rel="noreferrer"
                href={
                  "https://www.google.com/maps/dir/?api=1&destination=" +
                  r.lat +
                  "," +
                  r.lng
                }
              >
                Directions
              </a>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
function ActivityList({
  rows,
  render,
  label,
}: {
  rows: EventRow[];
  render: (r: EventRow) => ReactNode;
  label: string;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [ascending, sort] = useState(false);
  const [page, go] = useState(1);
  const filtered = rows.filter(
    (r) =>
      (!kind || kind === r.kind) &&
      (!status || r.status === status) &&
      [r.text, r.sender, title(r.kind), String(r.id)].some((value) =>
        value?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  if (ascending) filtered.reverse();
  const pages = Math.max(1, Math.ceil(filtered.length / 8));
  const current = Math.min(page, pages);
  return (
    <div className="care-list">
      <div className="toolbar">
        <input
          type="search"
          aria-label={"Search " + label}
          placeholder={"Search " + label}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            go(1);
          }}
        />
        <select
          aria-label={label + " type"}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            go(1);
          }}
        >
          <option value="">All types</option>
          {[...new Set(rows.map((r) => r.kind))].map((k) => (
            <option key={k} value={k}>
              {title(k)}
            </option>
          ))}
        </select>
        <select
          aria-label={label + " status"}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            go(1);
          }}
        >
          <option value="">All statuses</option>
          {[...new Set(rows.map((r) => r.status))].map((k) => (
            <option key={k} value={k}>
              {title(k)}
            </option>
          ))}
        </select>
        <select
          aria-label={"Sort " + label}
          value={ascending ? "old" : "new"}
          onChange={(e) => {
            sort(e.target.value === "old");
            go(1);
          }}
        >
          <option value="new">Newest first</option>
          <option value="old">Oldest first</option>
        </select>
      </div>
      {filtered.length === 0 && <p>No matching records.</p>}
      {filtered.slice((current - 1) * 8, current * 8).map(render)}
      <div className="toolbar pagination">
        <small>
          {filtered.length} recent records · Page {current} of {pages}
        </small>
        <button
          type="button"
          className="btn outline small"
          disabled={current === 1}
          onClick={() => go(current - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="btn outline small"
          disabled={current === pages}
          onClick={() => go(current + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export default function Care({
  session,
  compact = false,
}: {
  session: Session;
  compact?: boolean;
}) {
  const { access: token, user } = session,
    patient = user.role === "patient",
    doctor = user.role === "doctor",
    admin = user.role === "hospital_admin";
  const t = useText();
  const [data, set] = useState<Summary>(),
    [selected, pick] = useState(0),
    [detail, view] = useState<Timeline>(),
    [error, fail] = useState(""),
    [notice, show] = useState(""),
    [revision, reload] = useState(0),
    [busy, wait] = useState(false),
    [tab, open] = useState("message"),
    [pass, issue] = useState(""),
    [delegated, read] = useState<Timeline[]>(),
    [scan, preview] = useState<{ caseId: number; image: string }>();
  const id = selected || data?.cases?.[0]?.id;
  const image = scan && scan.caseId === id ? scan.image : "";
  function selectCase(value: number) {
    pick(value);
    preview(undefined);
    show("");
    fail("");
  }
  useEffect(() => {
    let live = true,
      loading = false;
    async function load(first = false) {
      if (loading || (!first && document.hidden)) return;
      loading = true;
      try {
        const summary = await request<Summary>("care/", token);
        if (!live) return;
        if (!first) read(undefined);
        set(summary);
        if (id && summary.cases?.some((row) => row.id === id)) {
          const value = await request<Timeline>(
            "care/?waiting=" + id + (first ? "&open=1" : ""),
            token,
          );
          if (live) {
            view(value);
            if (!first) fail("");
          }
        } else {
          view(undefined);
          preview(undefined);
          if (selected) pick(0);
        }
      } catch (e) {
        if (live) {
          view(undefined);
          set(undefined);
          fail((e as Error).message);
        }
      } finally {
        loading = false;
      }
    }
    void load(true);
    const timer = setInterval(() => load(), 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [token, id, revision]);
  useEffect(() => {
    if (pass) {
      const timer = setTimeout(() => issue(""), 120000);
      return () => clearTimeout(timer);
    }
  }, [pass]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      body = Object.fromEntries(new FormData(form)),
      op = String(body.operation);
    if (
      [
        "withdraw_booking",
        "cancel_follow_up",
        "grant",
        "authorize",
        "revoke",
        "response",
        "progress",
        "document",
      ].includes(op) &&
      !window.confirm("Confirm this action for the selected record?")
    )
      return;
    wait(true);
    fail("");
    show("");
    try {
      let image = "";
      if (op === "document" && body.file instanceof File) {
        if (!body.file.size || body.file.size > 1000000)
          throw Error("Select a scan up to 1 MB.");
        let binary = "";
        for (const byte of new Uint8Array(await body.file.arrayBuffer()))
          binary += String.fromCharCode(byte);
        image = btoa(binary);
        delete body.file;
      }
      const result = await request<{ detail: string; token?: string }>(
        op === "preferences" ? "preferences/" : "care/",
        token,
        "POST",
        { ...body, image, waiting: id, enabled: body.enabled === "on" },
      );
      if (result.token) issue(result.token);
      show(result.detail || "Code valid for two minutes.");
      form.reset();
      read(undefined);
      reload((x) => x + 1);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const action = (name: string, label: string) => (
    <>
      <input type="hidden" name="operation" value={name} />
      <button className="btn solid small" disabled={busy}>
        {busy ? "Saving…" : label}
      </button>
    </>
  );
  const note = (r: EventRow) => (
    <article key={r.id}>
      <strong>
        {title(r.kind)} {r.parent ? " · #" + r.parent : " #" + r.id}
      </strong>
      <small>
        {r.sender} · {when(r.at)} · {title(r.status)}
      </small>
      <p>{r.text}</p>
      {r.due && (
        <p>
          {r.status === "cancelled" ? "Cancelled reminder" : "Reminder"}{" "}
          {when(r.due)}
        </p>
      )}
      {!compact &&
        r.own &&
        r.status === "sent" &&
        patient &&
        r.kind === "booking_request" &&
        !detail?.appointments.length && (
          <form onSubmit={submit}>
            <input type="hidden" name="id" value={r.id} />
            {action("withdraw_booking", "Withdraw booking request")}
          </form>
        )}
      {!compact &&
        r.own &&
        r.status === "sent" &&
        doctor &&
        r.kind === "follow_up" &&
        r.due &&
        Date.parse(r.due) > Date.now() && (
          <form onSubmit={submit}>
            <input type="hidden" name="id" value={r.id} />
            {action("cancel_follow_up", "Cancel follow-up reminder")}
          </form>
        )}
      {r.document && id !== undefined && (
        <button
          onClick={() =>
            request<{ image: string }>(
              "care/?waiting=" + id + "&document=" + r.id,
              token,
            )
              .then((x) => preview({ caseId: id, image: x.image }))
              .catch((e) => fail(e.message))
          }
        >
          View scan
        </button>
      )}
      {admin && r.status === "open" && (
        <form onSubmit={submit}>
          <input type="hidden" name="id" value={r.id} />
          <label>
            Response
            <textarea required name="text" />
          </label>
          {action("response", "Respond and close")}
        </form>
      )}
    </article>
  );
  if (!data?.cases)
    return error ? (
      <p role="alert">
        {error} <button onClick={() => reload((x) => x + 1)}>Retry</button>
      </p>
    ) : (
      <div
        role="status"
        className="skeleton"
        aria-label="Loading care history"
      />
    );
  const current = detail?.id === id ? detail : undefined;
  return (
    <div className="sc-care">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!compact && (
        <div>
          <button
            type="button"
            className="btn outline small"
            disabled={busy}
            onClick={() => {
              fail("");
              reload((v) => v + 1);
            }}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {patient && (
        <section>
          <h3>
            <ShieldCheck />
            {user.full_name || user.username}
          </h3>
          <small>
            Patient ID · {user.patient_code || "Pending verification"}
          </small>
          <p>
            {user.verification} · {when(data.registered)}
          </p>
          <label>
            Profile fields completed {data.completed} / {data.fields}
            <progress max={data.fields} value={data.completed} />
          </label>
          {!data.linked && (
            <p>
              Bring your identification to your hospital to link your medical
              record.
            </p>
          )}
          {!compact && (
            <>
              <form onSubmit={submit}>
                {action("pass", "Generate one-use verification QR")}
              </form>
              {pass && (
                <div className="sc-pass">
                  <QRCodeSVG value={pass} size={150} />
                  <p>{pass}</p>
                  <small>
                    Show only to authorized staff. Expires in two minutes.
                  </small>
                </div>
              )}
            </>
          )}
        </section>
      )}
      {!compact && !patient && (
        <section>
          <form onSubmit={submit}>
            <label>
              One-use code from patient QR
              <input required name="token" />
            </label>
            {action("check", "Verify patient ID")}
          </form>
        </section>
      )}
      {patient && data.agenda && data.linked && (
        <section>
          <h3>
            <Clock />
            {t("Your care plan|Gahunda yawe|Votre plan de soins")}
          </h3>
          <div className="care-agenda">
            <div>
              <strong>
                {t(
                  "Pending referrals|Koherezwa gutegerejwe|Transferts en attente",
                )}{" "}
                · {data.agenda.referrals.length}
              </strong>
              {data.agenda.referrals.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  onClick={() => selectCase(r.waiting_id)}
                >
                  {r.waiting__procedure__name} · {r.destination__name}
                  <small>{when(r.created_at)}</small>
                </button>
              ))}
            </div>
            <div>
              <strong>
                {t("Next follow-ups|Gukurikirana|Prochains suivis")}
              </strong>
              {!data.agenda.follow_ups.length && (
                <small>
                  {t("No reminders scheduled|Nta rwibutso|Aucun rappel prévu")}
                </small>
              )}
              {data.agenda.follow_ups.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  onClick={() => selectCase(r.waiting_id)}
                >
                  {r.waiting__procedure__name} · {r.hospital__name}
                  <small>{when(r.due)}</small>
                </button>
              ))}
            </div>
            <div>
              <strong>
                {t("Medical documents|Inyandiko z’ubuvuzi|Documents médicaux")}{" "}
                · {data.agenda.documents}
              </strong>
              <small>
                {t(
                  "Select a record to view its activity.|Hitamo dosiye urebe amakuru.|Sélectionnez un dossier pour voir son activité.",
                )}
              </small>
            </div>
          </div>
        </section>
      )}
      {data.cases.length > 0 && (
        <>
          <label>
            {t("Surgical record|Dosiye|Dossier chirurgical")}
            <select value={id} onChange={(e) => selectCase(+e.target.value)}>
              {data.cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.patient__full_name} · {c.procedure__name} · #{c.id}
                </option>
              ))}
            </select>
          </label>
          {current && (
            <>
              <Track item={current} />
              <section>
                <h3>
                  <MessageSquare />
                  {t("Care activity|Amakuru y’ubuvuzi|Activité de soins")}
                </h3>
                {!compact && (
                  <form key={id + tab} onSubmit={submit}>
                    <label>
                      Action
                      <select
                        value={tab}
                        onChange={(e) => open(e.target.value)}
                      >
                        {[
                          "message",
                          "document",
                          ...(doctor
                            ? ["instruction", "progress", "follow_up"]
                            : ["booking_request"]),
                        ].map((k) => (
                          <option key={k} value={k}>
                            {title(k)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {tab === "progress" && (
                      <>
                        <label>
                          Stage
                          <select name="stage">
                            {[
                              "assessment",
                              "preoperative",
                              "recovery",
                              "follow_up",
                            ].map((k) => (
                              <option key={k} value={k}>
                                {title(k)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Status
                          <select name="status">
                            {[
                              "current",
                              "completed",
                              "postponed",
                              "cancelled",
                              "awaiting_information",
                            ].map((k) => (
                              <option key={k} value={k}>
                                {title(k)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                    {tab === "document" && (
                      <label>
                        Scan (JPEG or PNG, 1 MB)
                        <input
                          type="file"
                          name="file"
                          required
                          accept="image/png,image/jpeg"
                        />
                      </label>
                    )}
                    {tab === "follow_up" && (
                      <label>
                        Reminder (Kigali time)
                        <input type="datetime-local" name="due" required />
                      </label>
                    )}
                    <label>
                      {tab === "booking_request"
                        ? "Preferred appointment time and reason (requires hospital confirmation)"
                        : "Note visible to the patient and authorized care team"}
                      <textarea name="text" required maxLength={1500} />
                    </label>
                    {action(tab, "Send " + title(tab))}
                  </form>
                )}
                {image && (
                  <>
                    <button onClick={() => preview(undefined)}>
                      Close document
                    </button>
                    <img
                      src={"data:image/png;base64," + image}
                      alt="Medical scan"
                    />
                  </>
                )}
                {!current.activity.length && <p>No care notes yet.</p>}
                {compact
                  ? current.activity.slice(0, 3).map(note)
                  : current.activity.length > 0 && (
                      <ActivityList
                        key={current.id}
                        rows={current.activity}
                        render={note}
                        label="care activity"
                      />
                    )}
              </section>
              {patient && !compact && (
                <Finder key={id} item={current} token={token} />
              )}
            </>
          )}
        </>
      )}
      {!compact && (
        <>
          {doctor && !id && <p>No surgical cases assigned.</p>}
          {patient && (
            <section>
              <h3>Assistance</h3>
              <div className="identity-actions">
                <a href="tel:912">Emergency · 912</a>
                <button
                  onClick={() => window.dispatchEvent(new Event("openhelp"))}
                >
                  Help and FAQ
                </button>
              </div>
              {data.linked &&
                ["complaint", "survey"].map((k) => (
                  <form key={k} onSubmit={submit}>
                    {k === "survey" && (
                      <label>
                        Patient satisfaction (1 low to 5 high)
                        <select name="rating">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label>
                      {k === "survey"
                        ? "Feedback"
                        : "Complaint to hospital administration"}
                      <textarea name="text" required />
                    </label>
                    {action(k, "Submit " + k)}
                  </form>
                ))}
            </section>
          )}
          {!doctor && (
            <>
              <section>
                <h3>
                  <FileText />
                  Complaints and responses
                </h3>
                {data.support.length ? (
                  <ActivityList
                    rows={data.support}
                    render={note}
                    label="complaints"
                  />
                ) : (
                  <p>No complaints.</p>
                )}
              </section>
              <section>
                <h3>Caregiver access</h3>
                <p>
                  Read-only access to the surgical timeline and care
                  instructions requires a hospital review. Messages and scans
                  remain private.
                </p>
                {patient && data.linked && (
                  <form onSubmit={submit}>
                    <label>
                      Caregiver username
                      <input required name="username" />
                    </label>
                    <label>
                      Access expiry
                      <input name="expires" type="date" required />
                    </label>
                    {action("grant", "Request review")}
                  </form>
                )}
                {data.grants.map((g) => (
                  <article key={g.id}>
                    <strong>
                      {g.patient__full_name} · {g.caregiver__username}
                    </strong>
                    <p>
                      {g.reviewer_id ? "Approved" : "Pending"} · {g.expires}
                    </p>
                    {g.caregiver_id === user.id ? (
                      <button
                        onClick={() =>
                          request<{ cases: Timeline[] }>(
                            "care/?proxy=" + g.id,
                            token,
                          )
                            .then((r) => read(r.cases))
                            .catch((e) => {
                              read(undefined);
                              fail(e.message);
                            })
                        }
                      >
                        View shared timeline
                      </button>
                    ) : (
                      <>
                        {admin && !g.reviewer_id && (
                          <form onSubmit={submit}>
                            <input type="hidden" name="id" value={g.id} />
                            <label>
                              Reviewed authority reference
                              <input required name="reference" />
                            </label>
                            {action("authorize", "Approve")}
                          </form>
                        )}
                        <form onSubmit={submit}>
                          <input type="hidden" name="id" value={g.id} />
                          {action("revoke", "Revoke")}
                        </form>
                      </>
                    )}
                  </article>
                ))}
                {delegated && (
                  <>
                    <button onClick={() => read(undefined)}>
                      Close shared view
                    </button>
                    {!delegated.length && <p>No shared records.</p>}
                    {delegated.map((c) => (
                      <div key={c.id}>
                        <Track item={c} />
                        {c.activity.map(note)}
                      </div>
                    ))}
                  </>
                )}
              </section>
            </>
          )}
          {data.verified && (
            <section>
              <form onSubmit={submit}>
                <label>
                  <input
                    type="checkbox"
                    name="enabled"
                    defaultChecked={data.alerts[data.verified]}
                  />{" "}
                  Send generic updates by verified {data.verified}
                </label>
                {action("preferences", "Save preferences")}
              </form>
            </section>
          )}
        </>
      )}
    </div>
  );
}
