import { Shell, translated } from "./Shell";
import {
  Dialog,
  Language,
  Appearance,
  toast,
  leave,
  useText,
  Counter,
} from "./Shared";
import {
  Check,
  Clock3,
  ArrowRight,
  ChevronDown,
  Columns3,
  Inbox,
  UserRound,
  ArrowUpRight,
  Network,
  ClipboardCheck,
  Eye,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  Save,
  X,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Activity,
  Bell,
  CalendarDays,
  ChevronLeft,
  ClipboardList,
  Hospital,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
} from "lucide-react";
import {
  Pie,
  PieChart,
  Line,
  LineChart,
  Legend,
  Cell,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  request,
  type Directory,
  type Entry,
  type Page,
  type Session,
} from "./api";
import "./portal.css";
import "./styles/patient.css";

const PatientSignup = lazy(() =>
  import("./PatientSignup").then((m) => ({ default: m.PatientSignup })),
);
const NetworkMap = lazy(() => import("./NetworkMap"));
const Care = lazy(() => import("./Care"));
const Management = lazy(() =>
  import("./Identity").then((m) => ({ default: m.Management })),
);
const Registration = lazy(() =>
  import("./Identity").then((m) => ({ default: m.Registration })),
);

const roles: Record<string, string> = {
  super_admin: "Super administrator",
  center: "Health Center",
  referral_officer: "Referral officer",
  ministry: "Ministry administrator",
  hospital_admin: "Hospital administrator",
  doctor: "Surgeon",
  coordinator: "Surgery coordinator",
  patient: "Patient",
};
const titles: Record<string, string> = {
  network: "National hospital map",
  care: "Care and communication",
  overview: "Dashboard",
  "system-health": "System health",
  registry: "Facility verification",
  support: "Support requests",
  assessments: "Assessment referrals",
  reports: "Overview",
  waiting: "Waiting List",
  appointments: "Surgery Schedule",
  replacements: "Replacement Offers",
  referrals: "Referrals",
  hospitals: "Hospitals",
  patients: "Patient Records",
  doctors: "Doctors and surgeons",
  accounts: "User Accounts",
  identity: "User management",
  rooms: "Operating Rooms",
  resources: "Resources",
  campaigns: "Campaigns",
  slots: "Available Slots",
  notifications: "Notifications",
  audit: "Audit Log",
  procedures: "Procedures",
  specialties: "Specialties",
  equipment: "Equipment",
  departments: "Departments",
};
const access: Record<string, string[]> = {
  super_admin: ["identity", "hospitals", "notifications"],
  referral_officer: ["overview", "assessments", "hospitals", "notifications"],
  center: ["overview", "assessments", "hospitals", "notifications"],
  ministry: [
    "reports",
    "network",
    "registry",
    "system-health",
    "support",
    "waiting",
    "hospitals",
    "identity",
    "accounts",
    "specialties",
    "procedures",
    "equipment",
    "resources",
    "campaigns",
    "notifications",
    "audit",
  ],
  hospital_admin: [
    "reports",
    "care",
    "waiting",
    "appointments",
    "patients",
    "doctors",
    "identity",
    "accounts",
    "hospitals",
    "rooms",
    "departments",
    "resources",
    "slots",
    "replacements",
    "referrals",
    "campaigns",
    "notifications",
  ],
  doctor: [
    "overview",
    "care",
    "assessments",
    "waiting",
    "appointments",
    "patients",
    "doctors",
    "rooms",
    "slots",
    "replacements",
    "referrals",
    "campaigns",
    "notifications",
  ],
  coordinator: [
    "overview",
    "appointments",
    "waiting",
    "doctors",
    "rooms",
    "slots",
    "replacements",
    "referrals",
    "notifications",
  ],
  patient: [
    "overview",
    "care",
    "waiting",
    "appointments",
    "replacements",
    "referrals",
    "notifications",
  ],
};
const columns: Record<string, string[]> = {
  waiting: [
    "id",
    "reference",
    "patient_name",
    "procedure_name",
    "hospital_name",
    "priority_label",
    "waiting_days",
    "status",
  ],
  appointments: [
    "id",
    "procedure_name",
    "hospital_name",
    "room_name",
    "start",
    "end",
    "status",
    "cancellation_requested",
  ],
  replacements: [
    "id",
    "expires_at",
    "priority_label",
    "ready",
    "procedure_name",
    "hospital_name",
    "start",
    "end",
    "status",
  ],
  referrals: [
    "id",
    "procedure_name",
    "source_name",
    "destination_name",
    "status",
  ],
  hospitals: ["id", "name", "province", "district", "public", "active"],
  patients: [
    "id",
    "full_name",
    "identification_number",
    "district",
    "hospital",
  ],
  notifications: ["id", "event", "message", "created_at", "read"],
};
const statuses = [
  "waiting",
  "pending",
  "scheduled",
  "confirmed",
  "in_progress",
  "completed",
  "cancelled",
  "referred",
];
const provinces = ["Kigali", "Eastern", "Northern", "Southern", "Western"];
type Report = {
  metrics: Record<string, number | null>;
  charts: Record<
    string,
    { name: string; value: number; scheduled?: number; cancelled?: number }[]
  >;
};
type Field = [string, string, string?];
type Operation = {
  label: string;
  path: string;
  data?: Record<string, unknown>;
  fields?: Field[];
  method?: string;
  inspect?: boolean;
};
const field = (name: string, type = "text", options?: string): Field => [
  name,
  type,
  options,
];
const strings = (value: unknown): string =>
  typeof value === "boolean"
    ? value
      ? "Yes"
      : "No"
    : value == null
      ? "—"
      : Array.isArray(value)
        ? value.join(", ")
        : String(value);
const title = (s: string) =>
  s.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
const fmtDate = (s: unknown) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Kigali",
  }).format(new Date(String(s)));
const appointmentFields = [
  field("room", "number"),
  field("surgeon", "number"),
  field("start", "datetime-local"),
  field("end", "datetime-local"),
  field("campaign", "optional-number"),
];
const edits: Record<string, { roles: string[]; fields: Field[] }> = {
  assessments: {
    roles: ["center", "referral_officer"],
    fields: [
      field("destination", "number"),
      field("patient_reference"),
      field("assessment"),
    ],
  },
  hospitals: {
    roles: ["ministry"],
    fields: [
      field("name"),
      field("province", "select", provinces.join("|")),
      field("district"),
      field("description", "optional"),
      field("public", "boolean"),
      field("active", "boolean"),
      field("specialties", "ids"),
    ],
  },
  patients: {
    roles: ["doctor"],
    fields: [
      field("identification_number"),
      field("full_name"),
      field("date_of_birth", "date"),
      field("gender"),
      field("phone", "optional"),
      field("district"),
      field("hospital", "number"),
    ],
  },
  waiting: {
    roles: ["doctor"],
    fields: [
      field("patient", "number"),
      field("procedure", "number"),
      field("hospital", "number"),
      field("priority", "number"),
    ],
  },
  appointments: {
    roles: ["doctor", "hospital_admin", "coordinator"],
    fields: [field("waiting", "number"), ...appointmentFields],
  },
  doctors: {
    roles: ["hospital_admin"],
    fields: [
      field("user", "number"),
      field("specialty", "number"),
      field("available", "boolean"),
    ],
  },
  rooms: {
    roles: ["hospital_admin"],
    fields: [
      field("hospital", "number"),
      field("name"),
      field("available", "boolean"),
    ],
  },
  departments: {
    roles: ["hospital_admin"],
    fields: [field("hospital", "number"), field("name")],
  },
  resources: {
    roles: ["hospital_admin"],
    fields: [
      field("hospital", "number"),
      field("kind", "select", "equipment|anesthesia|beds|icu"),
      field("equipment", "optional-number"),
      field("quantity", "number"),
      field("maintenance", "boolean"),
    ],
  },
  campaigns: {
    roles: ["ministry", "hospital_admin"],
    fields: [
      field("name"),
      field("hospitals", "ids"),
      field("specialty", "number"),
      field("starts", "date"),
      field("ends", "date"),
      field("capacity", "number"),
    ],
  },
  referrals: {
    roles: ["doctor", "coordinator"],
    fields: [field("waiting", "number"), field("destination", "number")],
  },
  specialties: {
    roles: ["ministry"],
    fields: [
      field("name"),
      field("description", "optional"),
      field("public", "boolean"),
    ],
  },
  procedures: {
    roles: ["ministry"],
    fields: [
      field("name"),
      field("specialty", "number"),
      field("equipment", "ids"),
      field("needs_icu", "boolean"),
    ],
  },
  equipment: { roles: ["ministry"], fields: [field("name")] },
};

const crudModules = new Set([
  "rooms",
  "departments",
  "resources",
  "equipment",
  "specialties",
  "procedures",
]);

function actions(
  module: string,
  row: Entry,
  user: Session["user"],
): Operation[] {
  const path = module + "/" + row.id + "/";
  const status = row.status;
  const role = user.role;
  const staff = !["ministry", "patient"].includes(role);
  const result: Operation[] = [];
  const post = (
    label: string,
    route: string,
    data?: Record<string, unknown>,
    fields?: Field[],
  ) => result.push({ label, path: path + route + "/", data, fields });
  const view = (label: string, route: string) =>
    result.push({ label, path: path + route + "/", inspect: true });
  if (module === "registry" && status === "pending") {
    view("Registration details", "application");
    post("Approve institution", "verify", { decision: "approve" }, [
      field("code"),
    ]);
    post("Reject", "verify", { decision: "reject" }, []);
  }
  if (module === "assessments" && role === "doctor" && status === "pending")
    post("Review assessment", "review", undefined, [
      field("status", "select", "accepted|rejected"),
      field("response"),
    ]);
  if (module === "support" && status === "new" && row.can_resolve === true)
    post("Resolve", "resolve", undefined, []);
  if (module === "waiting" && staff) {
    view("Match hospitals", "matching");
    view("Clinical history", "history");
    if (
      role === "doctor" &&
      ["waiting", "pending", "referred"].includes(String(status))
    )
      post("Clinical review", "review", undefined, [
        field("approve", "boolean"),
        field("priority", "number"),
        field("ready", "boolean"),
        field("reason"),
      ]);
  }
  if (module === "appointments") {
    view("History", "history");
    if (status === "scheduled")
      post("Confirm", "transition", { operation: "confirm" });
    if (status === "scheduled" || status === "confirmed") {
      if (role === "patient" && !row.cancellation_requested)
        post("Request cancellation", "transition", {
          operation: "request_cancellation",
        });
      if (staff) {
        post(
          "Reschedule",
          "transition",
          { operation: "reschedule" },
          appointmentFields,
        );
        post("Cancel", "transition", { operation: "cancel" }, [
          field("reason"),
        ]);
      }
    }
    if (role === "doctor" && status === "confirmed")
      post("Start", "transition", { operation: "start" });
    if (role === "doctor" && status === "in_progress")
      post("Complete", "transition", { operation: "complete" }, [
        field("outcome"),
      ]);
  }
  if (
    module === "replacements" &&
    role === "doctor" &&
    status === "suggested"
  ) {
    post("Offer", "decision", { operation: "offer" });
    post("Reject", "decision", { operation: "reject" });
  }
  if (module === "replacements" && role === "patient" && status === "offered") {
    post("Accept slot", "decision", { operation: "accept" });
    post("Decline", "decision", { operation: "decline" });
  }
  if (
    module === "referrals" &&
    role === "doctor" &&
    status === "pending" &&
    row.destination === user.hospital
  ) {
    post("Approve", "review", { approve: true });
    post("Reject", "review", { approve: false });
  }
  if (module === "notifications" && row.read === true)
    post("Mark unread", "mark_unread");
  if (module === "notifications" && row.read === false)
    post("Mark read", "mark_read");

  if (module === "campaigns") view("Performance", "performance");
  const edit = edits[module];
  if (
    edit?.roles.includes(role) &&
    !["waiting", "appointments", "referrals", "assessments"].includes(module)
  )
    result.push({
      label: "Edit Record",
      path,
      method: module === "specialties" ? "PUT" : "PATCH",
      fields: edit.fields,
    });
  if (
    module === "hospitals" &&
    role === "hospital_admin" &&
    row.id === user.hospital
  )
    result.push({
      label: "Edit description",
      path,
      method: "PATCH",
      fields: [field("description", "optional")],
    });
  if (edit?.roles.includes(role) && crudModules.has(module))
    result.push({ label: "Delete Record", path, method: "DELETE" });
  return result;
}

function Input({ spec, initial }: { spec: Field; initial?: unknown }) {
  const [name, type, options] = spec;
  const value =
    initial == null
      ? undefined
      : Array.isArray(initial)
        ? initial.join(", ")
        : String(initial);
  return (
    <label>
      {title(name)}{" "}
      {!type?.startsWith("optional") && type !== "ids" && (
        <small>Required</small>
      )}{" "}
      {type === "ids" && <small>Comma-separated IDs</small>}
      {type === "select" || type === "boolean" ? (
        <select
          name={name}
          defaultValue={value ?? (type === "boolean" ? "false" : undefined)}
        >
          {(options?.split("|") ?? ["false", "true"]).map((item) => (
            <option key={item} value={item}>
              {type === "boolean"
                ? item === "true"
                  ? "Yes"
                  : "No"
                : roles[item] || title(item)}
            </option>
          ))}
        </select>
      ) : (
        <input
          name={name}
          type={
            type === "optional-number"
              ? "number"
              : ["optional", "ids"].includes(type)
                ? "text"
                : type
          }
          defaultValue={
            type === "datetime-local" && value
              ? new Date(new Date(value).getTime() + 7200000)
                  .toISOString()
                  .slice(0, 16)
              : value
          }
          required={!type.startsWith("optional") && type !== "ids"}
          min={
            type.includes("number") ? (name === "quantity" ? 0 : 1) : undefined
          }
        />
      )}
      {type === "datetime-local" && <small>Rwanda time (CAT)</small>}
    </label>
  );
}

function payload(form: HTMLFormElement, fields: Field[] = []) {
  const data = new FormData(form);
  return Object.fromEntries(
    fields.map(([name, type]): [string, unknown] => {
      const value = String(data.get(name) ?? "");
      if (type === "number" || type === "optional-number")
        return [name, value ? Number(value) : null];
      if (type === "ids")
        return [
          name,
          value
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
            .map(Number),
        ];
      if (type === "boolean") return [name, value === "true"];
      if (type === "datetime-local") return [name, value + "+02:00"];
      return [name, value];
    }),
  );
}

export function Portal({ mode, brand }: { mode: string; brand: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [module, setModule] = useState("waiting");
  const t = useText();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, reveal] = useState(false);
  const [strength, score] = useState(0);
  const resuming = mode === "#login/finish";
  const [reset, setReset] = useState(mode === "#forgot");
  const [recovery, setRecovery] = useState("");
  const [enrollment, setEnrollment] = useState("");
  useEffect(() => {
    if (
      localStorage.getItem("sc-remember") === "1" &&
      !mode.startsWith("#reset") &&
      !mode.startsWith("#register") &&
      !mode.startsWith("#verify") &&
      mode !== "#forgot"
    ) {
      let live = true;
      setBusy(true);
      request<Session>("auth/resume/", undefined, "POST", {})
        .then((v) => {
          if (live) logged(v);
        })
        .catch(() => localStorage.removeItem("sc-remember"))
        .finally(() => {
          if (live) setBusy(false);
        });
      return () => {
        live = false;
      };
    }
  }, []);
  useEffect(() => {
    request<Directory>("public/")
      .then(setDirectory)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!session) return;
    let live = true;
    const timer = setTimeout(
      () => {
        request<{ access: string; refresh: string }>(
          session.refresh === "cookie" ? "auth/resume/" : "auth/refresh/",
          undefined,
          "POST",
          { refresh: session.refresh },
        )
          .then((tokens) => {
            if (live)
              setSession((current) =>
                current?.refresh === session.refresh
                  ? { ...current, ...tokens }
                  : current,
              );
          })
          .catch(() => {
            if (!live) return;
            setSession(null);
            setError(
              t(
                "Your session expired. Sign in again.|Igihe cyo gukoresha konti kirarangiye. Ongera winjire.|Session expirée. Reconnectez-vous.|Kipindi kimeisha. Ingia tena.",
              ),
            );
          });
      },
      8 * 60 * 1000,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [session?.access]);
  async function perform<T>(task: () => Promise<T>, done: (value: T) => void) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      done(await task());
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function logged(value: Session) {
    const selected = location.pathname.split("/").pop() || "";
    const wanted =
      (
        {
          dashboard: access[value.user.role][0],
          "waiting-status": "waiting",
          "my-surgery": "waiting",
          "waiting-list": "waiting",
          "surgery-calendar": "appointments",
          "available-slots": "slots",
          "replacement-patients": "replacements",
          verification: "registry",
        } as Record<string, string>
      )[selected] || selected;
    if (value.refresh === "cookie") localStorage.setItem("sc-remember", "1");
    else localStorage.removeItem("sc-remember");
    setSession(value);
    setModule(
      access[value.user.role].includes(wanted)
        ? wanted
        : value.user.role === "patient" &&
            ["#appointments", "#referrals"].includes(mode)
          ? mode.slice(1)
          : access[value.user.role][0],
    );
    location.hash = "workspace";
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (resuming) {
      if (data.password !== data.confirm) {
        setError("Passwords must match.");
        return;
      }
      void perform(
        async () => {
          const result = await request<{ challenge?: string }>(
            "auth/register/",
            undefined,
            "POST",
            {
              role: "patient",
              intake: "resume_patient",
              username: data.username,
              phone: data.phone,
              email: data.email,
              ...(directory?.demo ? { password: data.password } : {}),
            },
          );
          if (result.challenge) {
            location.hash = "verify/" + result.challenge + "/patient";
            return;
          }
          logged(
            await request<Session>("auth/login/", undefined, "POST", {
              username: data.username,
              password: data.password,
              workspace: "patient",
            }),
          );
        },
        () => {},
      );
      return;
    }
    if (mode.startsWith("#reset/")) {
      const [, purpose, token] = mode.split("/");
      if (data.password !== data.confirm) {
        setError("Passwords must match.");
        return;
      }
      const body = { ...data, purpose, token };
      void perform(
        () =>
          request<{ detail: string; secret?: string }>(
            "auth/reset/complete/",
            undefined,
            "POST",
            body,
          ),
        (result) => {
          if (result.secret) setEnrollment(result.secret);
          else {
            setNotice(result.detail);
            location.hash = "login";
          }
        },
      );
    } else if (reset) {
      void perform(
        () =>
          request<{ detail: string; challenge: string }>(
            "auth/reset/",
            undefined,
            "POST",
            data,
          ),
        (res) => {
          setNotice(res.detail);
          setRecovery(res.challenge);
          setReset(false);
        },
      );
    } else
      void perform(
        () =>
          request<Session>("auth/login/", undefined, "POST", {
            ...data,
            workspace:
              mode === "#patient"
                ? "patient"
                : mode === "#login/hospital"
                  ? "hospital_admin"
                  : mode.split("/")[1],
          }),
        logged,
      );
  }
  if (mode === "#register/patient" && !session)
    return (
      <Suspense fallback={<div className="skeleton" />}>
        <PatientSignup demo={!!directory?.demo} logged={logged} brand={brand} />
      </Suspense>
    );
  if (
    !session &&
    (mode.startsWith("#register/") || mode.startsWith("#verify/"))
  )
    return <Registration key={mode} mode={mode} brand={brand} />;
  if (!session) {
    const accountLink = mode.startsWith("#reset/");
    const staffTitle =
      (
        {
          hospital: "Hospital",
          doctor: "Doctor",
          center: "Health Center",
          referral_officer: "Referral officer",
          super_admin: "Super administrator",
          coordinator: "Coordinator",
          ministry: "Ministry of Health",
        } as Record<string, string>
      )[mode.split("/")[1]] || "Staff";
    const patient =
      resuming || ["#patient", "#appointments", "#referrals"].includes(mode);
    return (
      <div className="auth-page">
        <header className="wrap portal-header">
          {brand}
          <a className="btn outline small" href="/#home">
            <ChevronLeft size={16} /> Back to website
          </a>
        </header>
        <div className="auth-layout">
          <aside>
            <img src="/surgical-team.png" alt="" />
            <h2>Reducing Waiting Time. Saving Lives.</h2>
            <p>
              Use your own account. Keep passwords and authenticator codes
              private. Sign out before leaving a shared device.
            </p>
            <a href="/#contact">Get support</a>
          </aside>
          <main className="auth-card">
            <div className="preferences">
              <Language />
              <Appearance />
            </div>
            <a className="crumb" href="/auth/select-role">
              {t("Workspaces|Konti|Espaces|Akaunti")} /{" "}
              {t("Sign in|Injira|Connexion|Ingia")}
            </a>
            <span className="tile-icon">
              <ShieldCheck />
            </span>
            <h1>
              {accountLink
                ? t(
                    "Set your password|Shyiraho ijambobanga|Créer un mot de passe|Weka nenosiri",
                  )
                : reset
                  ? t(
                      "Reset your password|Hindura ijambobanga|Réinitialiser le mot de passe|Badili nenosiri",
                    )
                  : resuming
                    ? "Finish patient registration"
                    : mode === "#login"
                      ? "Sign in to your account"
                      : patient
                        ? t(
                            "Patient Portal|Urubuga rw’umurwayi|Espace patient|Akaunti ya mgonjwa",
                          )
                        : staffTitle +
                          " · " +
                          t("Sign in|Injira|Connexion|Ingia")}
            </h1>
            <p>
              {accountLink
                ? "Complete your account access setup."
                : directory?.demo
                  ? t(
                      "Local training only. Use fictional information.|Igerageza gusa. Koresha amakuru y’impimbano.|Formation uniquement. Utilisez des données fictives.|Mafunzo tu. Tumia taarifa za kubuni.",
                    )
                  : "Sign in to your SurgiConnect Rwanda account."}
            </p>
            {!accountLink &&
              !reset &&
              !resuming &&
              !recovery &&
              directory?.demo && (
                <div className="demo-options">
                  <h2>Open a demo dashboard · fictional data</h2>
                  {Object.entries(roles)
                    .filter(([key]) => {
                      const expected: Record<string, string> = {
                        super_admin: "super_admin",
                        hospital: "hospital_admin",
                        center: "center",
                        referral_officer: "referral_officer",
                        doctor: "doctor",
                        ministry: "ministry",
                        coordinator: "coordinator",
                      };
                      const selected = patient
                        ? "patient"
                        : expected[mode.split("/")[1]];
                      return !selected || selected === key;
                    })
                    .map(([key, label]) => (
                      <button
                        key={key}
                        className="btn solid small"
                        disabled={busy}
                        onClick={() =>
                          void perform(
                            () =>
                              request<Session>(
                                "auth/demo/",
                                undefined,
                                "POST",
                                {
                                  role: key,
                                },
                              ),
                            logged,
                          )
                        }
                      >
                        {label}
                      </button>
                    ))}
                </div>
              )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}
            {recovery && !accountLink && (
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = new FormData(e.currentTarget).get("code");
                  void perform(
                    () =>
                      request<{ token: string }>(
                        "auth/recovery-code/",
                        undefined,
                        "POST",
                        { challenge: recovery, code },
                      ),
                    (r) => {
                      setRecovery("");
                      location.hash = "reset/password/" + r.token;
                    },
                  );
                }}
              >
                <label>
                  Phone recovery code
                  <input
                    name="code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
                <button disabled={busy} className="btn outline">
                  Verify reset code
                </button>
                <button type="button" onClick={() => setRecovery("")}>
                  Back to sign in
                </button>
              </form>
            )}
            <form
              key={mode}
              className="form-stack"
              hidden={!!recovery && !accountLink}
              onSubmit={submit}
            >
              {!accountLink && (
                <label>
                  {resuming
                    ? "Original username"
                    : t(
                        "Username or email|Izina ry’ukoresha|Identifiant|Jina la mtumiaji",
                      )}
                  <input name="username" autoComplete="username" required />
                </label>
              )}
              {resuming && (
                <>
                  <p>
                    Use the same contact details you entered when registering.
                    Leave email blank if you did not provide one.
                  </p>
                  <label>
                    Original phone number
                    <input
                      name="phone"
                      type="tel"
                      required
                      autoComplete="tel"
                    />
                  </label>
                  <label>
                    Original email
                    <input name="email" type="email" autoComplete="email" />
                  </label>
                </>
              )}
              {!reset && (!resuming || directory?.demo) && (
                <label>
                  {resuming
                    ? "Choose password for local SMS signup"
                    : t("Password|Ijambobanga|Mot de passe|Nenosiri")}
                  <input
                    type={visible ? "text" : "password"}
                    name="password"
                    onChange={(e) => {
                      if (accountLink) {
                        const v = e.target.value;
                        score(
                          Number(v.length >= 8) +
                            Number(v.length >= 12) +
                            Number(v.length >= 16) +
                            Number(
                              /[0-9]/.test(v) &&
                                /[a-z]/i.test(v) &&
                                /[^a-z0-9]/i.test(v),
                            ),
                        );
                      }
                    }}
                    autoComplete={
                      accountLink || resuming
                        ? "new-password"
                        : "current-password"
                    }
                    required
                  />
                </label>
              )}
              {!resuming && !accountLink && !reset && (
                <label>
                  <input type="checkbox" name="remember" /> Remember me on this
                  private device for up to 8 hours
                </label>
              )}
              {(accountLink || (resuming && directory?.demo)) && (
                <label>
                  Confirm password
                  <input
                    type={visible ? "text" : "password"}
                    name="confirm"
                    required
                    autoComplete="new-password"
                  />
                </label>
              )}
              {accountLink && (
                <label>
                  Password strength estimate
                  <meter max="4" min="0" value={strength} />
                </label>
              )}
              {!reset && (
                <button
                  type="button"
                  className="login"
                  aria-pressed={visible}
                  onClick={() => reveal(!visible)}
                >
                  {visible
                    ? t(
                        "Hide password|Hisha ijambobanga|Masquer|Ficha nenosiri",
                      )
                    : t(
                        "Show password|Erekana ijambobanga|Afficher|Onyesha nenosiri",
                      )}
                </button>
              )}
              {!reset && !patient && (
                <label>
                  Authenticator code <small>For staff accounts</small>
                  <input
                    name="otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                  />
                </label>
              )}
              {enrollment && (
                <p>
                  Add this key to your authenticator{" "}
                  <strong>{enrollment}</strong>
                </p>
              )}
              {mode.startsWith("#reset/activation/") && !enrollment && (
                <button
                  type="button"
                  className="btn outline"
                  disabled={busy}
                  onClick={() => {
                    const [, purpose, token] = mode.split("/");
                    void perform(
                      () =>
                        request<{ secret: string }>(
                          "auth/reset/complete/",
                          undefined,
                          "POST",
                          { purpose, token, enroll: true },
                        ),
                      (res) => setEnrollment(res.secret),
                    );
                  }}
                >
                  Get staff authenticator key
                </button>
              )}
              <button
                className="btn solid"
                disabled={busy || (resuming && !directory)}
              >
                {busy
                  ? t("Please wait…|Tegereza…|Patientez…|Subiri…")
                  : resuming
                    ? "Continue registration"
                    : accountLink
                      ? "Save password"
                      : reset
                        ? "Send recovery instructions"
                        : t("Sign in|Injira|Connexion|Ingia")}
              </button>
              {!accountLink && !resuming && (
                <button
                  className="text-btn"
                  type="button"
                  onClick={() => {
                    setReset(!reset);
                    setError("");
                    setNotice("");
                  }}
                >
                  {reset
                    ? t("Back to sign in|Subira inyuma|Retour|Rudi")
                    : t(
                        "Forgot your password?|Wibagiwe ijambobanga?|Mot de passe oublié ?|Umesahau nenosiri?",
                      )}
                </button>
              )}
            </form>
            {!accountLink && !reset && !recovery && (
              <div className="form-stack">
                {resuming ? (
                  <a className="btn outline" href="/#login">
                    Back to sign in
                  </a>
                ) : patient || mode === "#login" ? (
                  <>
                    <a href="/#login/finish">
                      Finish an incomplete patient registration
                    </a>
                    <a className="btn outline" href="/#register/patient">
                      Create patient account
                    </a>
                  </>
                ) : mode === "#login/doctor" ? (
                  <>
                    <a className="btn outline" href="/#register/surgeon">
                      Apply as a surgeon
                    </a>
                    <a className="btn outline" href="/#register/doctor">
                      Apply as a doctor
                    </a>
                  </>
                ) : mode === "#login/hospital" ? (
                  <a className="btn outline" href="/#register/facility">
                    Register a hospital
                  </a>
                ) : (
                  <p>Staff access requires a private invitation.</p>
                )}
              </div>
            )}
          </main>
        </div>
      </div>
    );
  }
  return (
    <Shell
      brand={brand}
      session={session}
      module={module}
      role={
        session.user.role === "doctor" && session.user.profession === "doctor"
          ? "Doctor"
          : roles[session.user.role]
      }
      updateUser={(user) =>
        setSession((prev) => (prev ? { ...prev, user } : null))
      }
      demo={!!directory?.demo}
      allowed={access[session.user.role]}
      titles={titles}
      open={(key) => {
        if (access[session.user.role].includes(key)) {
          setModule(key);
          setError("");
        }
      }}
      language={(language) =>
        void perform(
          () =>
            request<Session["user"]>("auth/profile/", session.access, "PATCH", {
              language,
            }),
          (user) => {
            setSession((prev) => (prev ? { ...prev, user } : null));
            toast("Notification preferences saved");
          },
        )
      }
      logout={() => {
        if (!leave()) return;
        localStorage.removeItem("sc-remember");
        void request("auth/logout/", session.access, "POST", {
          refresh: session.refresh,
        }).catch(() =>
          toast(
            "Signed out locally. Server logout could not be confirmed.",
            true,
          ),
        );
        setSession(null);
        location.hash = "login";
      }}
    >
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {module === "network" ? (
        <Suspense fallback={<div className="skeleton" />}>
          <NetworkMap />
        </Suspense>
      ) : module === "care" ? (
        <Suspense fallback={<p role="status">Loading care records…</p>}>
          <Care session={session} />
        </Suspense>
      ) : module === "identity" ? (
        <Suspense fallback={<p role="status">Loading accounts…</p>}>
          <Management session={session} />
        </Suspense>
      ) : module === "system-health" ? (
        <SystemHealth token={session.access} />
      ) : module === "overview" ? (
        <Overview session={session} open={setModule} />
      ) : module === "reports" ? (
        <Reports token={session.access} />
      ) : (
        <Records
          key={module + session.user.id}
          module={module}
          session={session}
        />
      )}
    </Shell>
  );
}
function SystemHealth({ token }: { token: string }) {
  const [metrics, set] = useState<{
    checked_at: string;
    indicators: Record<string, string | number>;
  }>();
  const [offline, fail] = useState(false);
  const [version, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    const read = () =>
      request<{
        checked_at: string;
        indicators: Record<string, string | number>;
      }>("system-health/", token)
        .then((m) => {
          if (live) {
            set(m);
            fail(false);
          }
        })
        .catch(() => {
          if (live) fail(true);
        });
    void read();
    const id = setInterval(read, 60000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [version, token]);
  return (
    <>
      <button
        className="btn outline small"
        onClick={() => refresh((v) => v + 1)}
      >
        Refresh
      </button>
      {offline ? (
        <p role="alert" className="error">
          Status unavailable. Check connectivity and the API.
        </p>
      ) : metrics ? (
        <>
          <p>Checked {fmtDate(metrics.checked_at)} ? Rwanda time</p>
          <div className="metrics">
            {Object.entries(metrics.indicators).map(([k, v]) => (
              <article className="card" key={k}>
                <Activity />
                <strong>{v}</strong>
                <span>{k}</span>
              </article>
            ))}
          </div>
        </>
      ) : (
        <div className="skeleton" />
      )}
    </>
  );
}
function Overview({
  session,
  open,
}: {
  session: Session;
  open: (s: string) => void;
}) {
  const t = useText();
  const [retry, again] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) again((n) => n + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, []);
  const [pages, set] = useState<Record<string, Page>>({});
  const [next, upcoming] = useState<Entry[]>([]);
  const [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    fail(false);
    const keys = access[session.user.role].filter((s) =>
      [
        "waiting",
        "appointments",
        "replacements",
        "referrals",
        "notifications",
        "assessments",
      ].includes(s),
    );
    if (keys.includes("appointments")) {
      Promise.all(
        ["scheduled", "confirmed"].map(async (status) => {
          const future: Entry[] = [];
          for (let n = 1; live && future.length < 3; n++) {
            const res = await request<Page>(
              "appointments/?ordering=start&status=" +
                status +
                "&page_size=100&page=" +
                n,
              session.access,
            );
            future.push(
              ...res.results.filter(
                (r) => Date.parse(String(r.start)) > Date.now(),
              ),
            );
            if (!res.next) break;
          }
          return future;
        }),
      )
        .then((arr) => {
          if (live)
            upcoming(
              arr
                .flat()
                .sort(
                  (a, b) =>
                    Date.parse(String(a.start)) - Date.parse(String(b.start)),
                )
                .slice(0, 3),
            );
        })
        .catch(() => {
          if (live) toast("Could not check upcoming appointments.", true);
        });
    }
    Promise.all(
      keys.map(async (key) => [
        key,
        await request<Page>(
          key === "referrals" ? "referrals/?status=pending" : key + "/",
          session.access,
        ),
      ]),
    )
      .then((items) => {
        if (live) set(Object.fromEntries(items));
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [session.access, session.user.role, retry]);
  if (error)
    return (
      <p role="alert">
        Could not load your overview.{" "}
        <button className="login" onClick={() => again((x) => x + 1)}>
          Retry
        </button>
      </p>
    );
  if (!Object.keys(pages).length)
    return <div className="skeleton" aria-label="Loading overview" />;
  if (session.user.role === "patient") {
    const label = (key: string) => t(translated[key] || titles[key]);
    const locale = document.documentElement.lang || "en";
    const datePart = (date: Date, options: Intl.DateTimeFormatOptions) =>
      date.toLocaleDateString(locale, {
        ...options,
        timeZone: "Africa/Kigali",
      });
    const today = new Date();
    const days = Array.from(
      { length: 7 },
      (_, i) => new Date(today.getTime() + 86400000 * i),
    );
    return (
      <div className="patient-board">
        <div>
          <section>
            <h2>
              {t(
                "Your care journey|Urugendo rwo kuvurwa|Votre parcours|Safari ya matibabu",
              )}
              <button onClick={() => open("care")}>
                {label("care")} <ArrowRight size={15} />
              </button>
            </h2>
            <div className="patient-journey">
              <img src="/anatomy.png" alt="" />
              <div>
                {pages.waiting.results.slice(0, 3).map((r) => (
                  <button
                    className="patient-row"
                    key={r.id}
                    onClick={() => open("waiting")}
                  >
                    <ClipboardList />
                    <span>
                      {strings(r.procedure_name)}
                      <small>
                        {strings(r.hospital_name)} · {title(String(r.status))}
                      </small>
                    </span>
                    <ArrowRight size={16} />
                  </button>
                ))}
                {!pages.waiting.count && (
                  <p>
                    {t(
                      "No surgery requests linked to this account.|Nta busabe bwo kubagwa.|Aucune demande de chirurgie liée à ce compte.|Hakuna ombi la upasuaji.",
                    )}
                  </p>
                )}
                <button className="patient-row" onClick={() => open("care")}>
                  <Network />
                  <span>
                    {t(
                      "Care team and documents|Abavuzi n’inyandiko|Équipe et documents|Timu na nyaraka",
                    )}
                  </span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </section>
          <section>
            <h2>{t("At a glance|Incamake|En bref|Muhtasari")}</h2>
            <div className="patient-counts">
              {["waiting", "appointments", "referrals", "replacements"].map(
                (key, i) => {
                  const Icon = [
                    ClipboardList,
                    CalendarDays,
                    Network,
                    ArrowRight,
                  ][i];
                  return (
                    <button key={key} onClick={() => open(key)}>
                      <Icon size={20} />
                      <strong>{pages[key].count}</strong>
                      <span>
                        {key === "referrals"
                          ? t(
                              "Pending referrals|Koherezwa gutegerejwe|Transferts en attente|Rufaa zinazosubiri",
                            )
                          : label(key)}
                      </span>
                    </button>
                  );
                },
              )}
            </div>
          </section>
          <details>
            <summary>
              {t(
                "Your care plan|Gahunda yawe|Votre plan de soins|Mpango wa huduma",
              )}
            </summary>
            <Suspense fallback={<div className="skeleton" />}>
              <Care session={session} compact />
            </Suspense>
          </details>
        </div>
        <div>
          <section>
            <h2>
              {t(
                "Upcoming appointments|Gahunda zitaha|Prochains rendez-vous|Miadi ijayo",
              )}
              <button onClick={() => open("appointments")}>
                {t("Full schedule|Gahunda zose|Calendrier complet|Ratiba yote")}{" "}
                <ArrowRight size={15} />
              </button>
            </h2>
            <div className="patient-week">
              {days.map((d, i) => (
                <time
                  key={i}
                  aria-current={i === 0 ? "date" : undefined}
                  title={datePart(d, { dateStyle: "full" })}
                >
                  {datePart(d, { day: "2-digit" })}
                  <small>{datePart(d, { weekday: "short" })}</small>
                </time>
              ))}
            </div>
            {next.length === 0 && (
              <p>
                {t(
                  "No upcoming appointments.|Nta gahunda iteganyijwe.|Aucun rendez-vous à venir.|Hakuna miadi ijayo.",
                )}
              </p>
            )}
            {next.map((r) => (
              <button
                className="patient-row"
                key={r.id}
                onClick={() => open("appointments")}
              >
                <CalendarDays />
                <span>
                  {strings(r.procedure_name) || strings(r.hospital_name)}
                  <small>
                    {strings(r.hospital_name)} · {fmtDate(r.start)}
                  </small>
                </span>
                <em>{title(String(r.status))}</em>
              </button>
            ))}
          </section>
          <section>
            <h2>
              {t("Recent updates|Amakuru mashya|Actualités|Taarifa mpya")}
              <button onClick={() => open("notifications")}>
                {label("notifications")} <ArrowRight size={15} />
              </button>
            </h2>
            {!pages.notifications.count && (
              <p>
                {t(
                  "No updates yet.|Nta makuru mashya.|Aucune nouveauté.|Hakuna taarifa mpya.",
                )}
              </p>
            )}
            {pages.notifications.results.slice(0, 4).map((n) => (
              <button
                key={n.id}
                className="patient-row"
                onClick={() => open("notifications")}
              >
                <Bell />
                <span>
                  {n.read
                    ? t("Read|Byasomwe|Lu|Imesomwa")
                    : t("New update|Amakuru mashya|Nouveauté|Taarifa mpya")}
                  <small>{fmtDate(n.created_at)}</small>
                </span>
                <ArrowRight size={16} />
              </button>
            ))}
          </section>
        </div>
      </div>
    );
  }
  return (
    <>
      <h2 className="summary-heading">
        {t("At a glance|Incamake|En bref|Muhtasari")}
      </h2>
      <div className="metrics">
        {Object.entries(pages).map(([key, p]) => (
          <button className="card" key={key} onClick={() => open(key)}>
            <i className="metric-icon">
              {key === "appointments" ? (
                <CalendarDays />
              ) : key === "notifications" ? (
                <Bell />
              ) : key === "referrals" ? (
                <Network />
              ) : (
                <ClipboardList />
              )}
            </i>
            <strong>
              <Counter value={p.count} />
            </strong>
            <span>
              {key === "referrals"
                ? t(
                    "Pending referrals|Koherezwa gutegerejwe|Transferts en attente",
                  )
                : t(translated[key] || titles[key])}
            </span>
          </button>
        ))}
      </div>
      <div className="pulse-grid">
        {pages.appointments && (
          <section className="card">
            <h3>
              <CalendarDays size={20} />
              {t(
                "Upcoming appointments|Gahunda zitaha|Prochains rendez-vous|Miadi ijayo",
              )}
            </h3>
            {!next.length && (
              <p>
                {t(
                  "No upcoming appointments.|Nta gahunda iteganyijwe.|Aucun rendez-vous à venir.",
                )}
              </p>
            )}
            {next.map((r) => (
              <button key={r.id} onClick={() => open("appointments")}>
                <span>
                  {strings(r.hospital_name)}
                  <small>
                    {fmtDate(r.start)} · {title(String(r.status))}
                  </small>
                </span>
                <ArrowRight size={17} />
              </button>
            ))}
            <button className="login" onClick={() => open("appointments")}>
              {t("Full schedule|Gahunda zose|Calendrier complet|Ratiba yote")}{" "}
              <ArrowRight size={16} />
            </button>
          </section>
        )}
        <section className="card">
          <h3>
            <Bell size={20} />{" "}
            {t("Recent updates|Amakuru mashya|Actualités|Taarifa mpya")}
          </h3>
          {pages.notifications?.results.slice(0, 3).map((n) => (
            <button key={n.id} onClick={() => open("notifications")}>
              <span>
                {n.read ? "Read" : "New update"}
                <small>{fmtDate(n.created_at)}</small>
              </span>
              <ArrowRight size={17} />
            </button>
          ))}
          {!pages.notifications?.count && (
            <p>
              {t(
                "No updates yet.|Nta makuru mashya.|Aucune nouveauté.|Hakuna taarifa mpya.",
              )}
            </p>
          )}
        </section>
        {session.user.role !== "patient" && (
          <section className="card">
            <h3>
              <Activity size={20} />
              Workspace activity
            </h3>
            {Object.entries(pages).map(([k, p]) => (
              <button key={k} onClick={() => open(k)}>
                <span>
                  {titles[k]} · {p.count}
                </span>
                <meter
                  aria-label={titles[k]}
                  min={0}
                  max={Math.max(1, ...Object.values(pages).map((x) => x.count))}
                  value={p.count}
                />
              </button>
            ))}
          </section>
        )}
      </div>
      {["center", "referral_officer"].includes(session.user.role) && (
        <article className="card">
          <h3>Refer for surgical assessment</h3>
          <p>
            Find the destination hospital ID, then submit your local patient
            reference and assessment. Acceptance is for assessment only.
          </p>
          <button className="btn solid" onClick={() => open("assessments")}>
            Referral requests
          </button>
        </article>
      )}
    </>
  );
}
const colors = ["#3464cd", "#8049b0", "#de5363", "#008779", "#d18122"];
function ReportPanel({
  name,
  data,
}: {
  name: string;
  data: Report["charts"][string];
}) {
  const t = useText();
  const monthly = name.startsWith("Monthly");
  const peak = data.reduce((n, row) => Math.max(n, row.value), 1);
  const ring =
    name === "Patients waiting by province" && data.some((d) => d.value > 0);
  const [table, show] = useState(name === "Surgeries by hospital");
  const series = monthly
    ? ([
        ["value", t("Completed|Byarangiye|Terminées|Zilizokamilika")],
        ["scheduled", t("Scheduled|Byateganyijwe|Planifiées|Zilizopangwa")],
        ["cancelled", t("Cancelled|Byahagaritswe|Annulées|Zilizoghairiwa")],
      ] as const)
    : ([["value", t("Value|Agaciro|Valeur|Thamani")]] as const);
  return (
    <article className="card analysis-panel">
      <header>
        <h3>{name}</h3>
        {!!data.length && (
          <button
            type="button"
            aria-label={name + " · " + (table ? "Chart" : "Table")}
            onClick={() => show(!table)}
          >
            {table
              ? t("Chart|Igishushanyo|Graphique|Chati")
              : t("Table|Imbonerahamwe|Tableau|Jedwali")}
          </button>
        )}
      </header>
      {!data.length ? (
        <p>
          {t(
            "No records match these filters.|Nta makuru ahuye n’amahitamo.|Aucun résultat.|Hakuna matokeo.",
          )}
        </p>
      ) : table ? (
        <div className="analysis-scroll" tabIndex={0}>
          <table aria-label={name}>
            <thead>
              <tr>
                <th>
                  {monthly
                    ? t("Month|Ukwezi|Mois|Mwezi")
                    : t("Group|Itsinda|Groupe|Kundi")}
                </th>
                {series.map(([key, label]) => (
                  <th key={key}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d, i) => (
                <tr key={i}>
                  <th scope="row">{d.name}</th>
                  {series.map(([key]) => (
                    <td key={key}>{d[key]?.toLocaleString() ?? "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : ring ? (
        <div className="distribution">
          <ResponsiveContainer width="100%" height={184}>
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius={51}
                outerRadius={78}
                paddingAngle={2}
                isAnimationActive={false}
              >
                {data.map((d, i) => (
                  <Cell key={i} fill={colors[i % 5]} />
                ))}
              </Pie>
              <text
                x="50%"
                y="50%"
                textAnchor="middle"
                dominantBaseline="middle"
                fill="var(--ink)"
                fontSize={23}
                fontWeight={700}
              >
                {data.reduce((n, d) => n + d.value, 0).toLocaleString()}
              </text>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div>
            {data.map((d, i) => (
              <div className="ring-key" key={i}>
                <i style={{ background: colors[i % 5] }} />
                {d.name}
                <b>{d.value}</b>
              </div>
            ))}
          </div>
        </div>
      ) : monthly ? (
        <ResponsiveContainer width="100%" height={215}>
          <LineChart data={data} margin={{ left: -20, right: 20, top: 12 }}>
            <CartesianGrid vertical={false} stroke="var(--edge)" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 11, fill: "var(--copy)" }}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "var(--copy)" }}
            />
            <Tooltip />
            <Legend iconType="circle" iconSize={8} />
            {series.map(([key, label], i) => (
              <Line
                key={key}
                name={label}
                dataKey={key}
                stroke={colors[i]}
                strokeWidth={2.5}
                dot={{ r: 3 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="analysis-scroll" tabIndex={0}>
          {data.map((d, i) => (
            <div className="rank" key={i}>
              <span>{d.name}</span>
              <div>
                <i
                  style={{
                    width: (100 * d.value) / peak + "%",
                    background: colors[i % 5],
                  }}
                />
              </div>
              <b>{d.value.toLocaleString()}</b>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function Reports({ token }: { token: string }) {
  const [attempt, retry] = useState(0);
  const t = useText();
  const [report, setReport] = useState<Report | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setReport(null);
    setError("");
    request<Report>("reports/?" + query, token)
      .then((value) => {
        if (current) setReport(value);
      })
      .catch((e) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [token, query, attempt]);
  async function download(kind: string) {
    try {
      const res = await fetch("/api/reports/?" + query + "&export=" + kind, {
        headers: { Authorization: "Bearer " + token },
      });
      if (!res.ok) throw new Error("Could not export this report.");
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "surgiconnect-report." + kind;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <form
        className="toolbar suite-filter"
        onSubmit={(event) => {
          event.preventDefault();
          const next = new URLSearchParams();
          new FormData(event.currentTarget).forEach((value, key) => {
            if (value) next.set(key, String(value));
          });
          if (next.toString() !== query) {
            setLoading(true);
            setError("");
            setQuery(next.toString());
          }
        }}
      >
        <label>
          From
          <input type="date" name="from" />
        </label>
        <label>
          To
          <input type="date" name="to" />
        </label>
        <label>
          Hospital ID
          <input type="number" min="1" name="hospital" />
        </label>
        <label>
          Province
          <select name="province">
            <option value="">All</option>
            {provinces.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          District
          <input name="district" placeholder="All districts" />
        </label>
        <label>
          Specialty ID
          <input type="number" min="1" name="specialty" />
        </label>
        <label>
          Status
          <select name="status">
            <option value="">All</option>
            {statuses.map((s) => (
              <option value={s} key={s}>
                {title(s)}
              </option>
            ))}
          </select>
        </label>
        <button className="btn solid small">
          {t("Apply filters|Shungura|Appliquer les filtres|Chuja")}
        </button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {error && (
        <button className="login" onClick={() => retry((n) => n + 1)}>
          Retry
        </button>
      )}
      {loading && (
        <div className="skeleton" role="status" aria-label="Loading reports" />
      )}
      {report && (
        <>
          <div className="toolbar">
            {["pdf", "csv", "xlsx"].map((kind) => (
              <button
                className="btn outline small"
                key={kind}
                onClick={() => void download(kind)}
              >
                {kind === "xlsx" ? "Excel" : kind.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="metrics">
            {Object.entries(report.metrics).map(([name, value]) => (
              <article className="card" key={name}>
                <Activity size={19} />
                <strong>{value?.toLocaleString() ?? "Unavailable"}</strong>
                <span>{name}</span>
              </article>
            ))}
          </div>
          <div className="suite-board">
            {Object.entries(report.charts)
              .sort(
                ([a], [b]) =>
                  Number(b.startsWith("Monthly")) -
                  Number(a.startsWith("Monthly")),
              )
              .map(([name, data]) => (
                <ReportPanel key={name} name={name} data={data} />
              ))}
          </div>
        </>
      )}
    </>
  );
}

function Records({ module, session }: { module: string; session: Session }) {
  const [page, setPage] = useState<Page | null>(null);
  const t = useText();
  const [hidden, hide] = useState<string[]>([]);
  const [detail, view] = useState<Entry>();
  const [choose, select] = useState<Entry>();
  const [review, confirmAction] = useState(false);
  const [index, setIndex] = useState(1);
  const [query, setQuery] = useState("");
  const pageSearch = ["slots", "replacements"].includes(module);
  const filters: Record<string, [string, string[]]> = {
    waiting: ["status", statuses],
    appointments: [
      "status",
      ["scheduled", "confirmed", "in_progress", "completed", "cancelled"],
    ],
    referrals: ["status", ["pending", "approved", "rejected"]],
    registry: ["status", ["pending", "approved", "rejected"]],
    assessments: ["status", ["pending", "accepted", "rejected"]],
    support: ["status", ["new", "resolved"]],
    rooms: ["available", ["available", "unavailable"]],
    doctors: ["available", ["available", "unavailable"]],
    hospitals: ["active", ["active", "inactive"]],
    specialties: ["public", ["public", "private"]],
    resources: ["maintenance", ["in maintenance", "not in maintenance"]],
    notifications: ["read", ["read", "unread"]],
    replacements: [
      "status",
      ["suggested", "offered", "accepted", "declined", "expired", "rejected"],
    ],
  };
  const [statusKey, statusOptions] = filters[module] ?? ["status", []];
  const [sort, setSort] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [active, setActive] = useState<{
    action: Operation;
    row?: Entry;
  } | null>(null);
  const [inspection, setInspection] = useState<unknown[] | null>(null);
  const [calendar, setCalendar] = useState(false);
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  useEffect(() => {
    let current = true;
    setPage(null);
    const params = new URLSearchParams({
      page: String(index),
      search: pageSearch ? "" : query,
      ordering: sort,
    });
    if (status) params.set(statusKey, status);
    request<Page>(module + "/?" + params, session.access)
      .then((data) => {
        if (current) {
          setPage(
            pageSearch && query
              ? {
                  ...data,
                  results: data.results.filter((row) =>
                    Object.values(row).some((v) =>
                      String(v)
                        .toLowerCase()
                        .includes(query.trim().toLowerCase()),
                    ),
                  ),
                }
              : data,
          );
          setError("");
        }
      })
      .catch((e) => {
        if (current) {
          setError(e.message);
          setPage(null);
        }
      });
    return () => {
      current = false;
    };
  }, [module, session.access, index, query, sort, status, refresh]);
  async function openRecord(row: Entry, action?: Operation) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const current = await request<Entry>(
        module + "/" + row.id + "/",
        session.access,
      );
      if (action) {
        confirmAction(false);
        setActive({ action, row: current });
      } else view(current);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function execute(op: Operation, values?: Record<string, unknown>) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (op.inspect) {
        const value = await request<unknown[]>(op.path, session.access);
        setInspection(Array.isArray(value) ? value : [value]);
      } else {
        await request(
          op.path,
          session.access,
          op.method || "POST",
          op.method === "DELETE" ? undefined : { ...op.data, ...values },
        );
        if (op.method || op.path === module + "/") {
          if (op.method && page?.results.length === 1 && index > 1)
            setIndex(index - 1);
          toast(
            op.method === "DELETE"
              ? "Record deleted successfully."
              : op.method
                ? "Record updated successfully."
                : "Record created successfully.",
          );

          if (!op.method) {
            setIndex(1);
            setQuery("");
            setSort("-id");
            setStatus("");
            const search =
              document.querySelector<HTMLInputElement>("#record-search");
            if (search) search.value = "";
          }
        } else toast(op.label + " · Saved");
        window.dispatchEvent(new Event("records-changed"));
        confirmAction(false);
        setActive(null);
        setRefresh((value) => value + 1);
      }
    } catch (e) {
      setError((e as Error).message);
      toast("Unable to complete operation. Review the details.", true);
    } finally {
      setPending(false);
    }
  }
  const edit = edits[module];
  const create = edit?.roles.includes(session.user.role);
  useEffect(() => {
    const refetch = () => {
      if (module === "notifications") setRefresh((x) => x + 1);
    };
    window.addEventListener("notifications-changed", refetch);
    return () => window.removeEventListener("notifications-changed", refetch);
  }, [module]);
  const allColumns =
    columns[module] ??
    Object.keys(page?.results[0] ?? {}).filter(
      (key) => !["outcome", "updated_at", "can_resolve"].includes(key),
    );
  const display = allColumns.filter((k) => !hidden.includes(k));
  const cancel = () => {
    if (!pending && leave()) {
      setActive(null);
      confirmAction(false);
      setError("");
    }
  };
  const monthDays = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const mondayOffset = (month.getDay() + 6) % 7;
  return (
    <>
      {module === "replacements" && (
        <p className="notice">
          Suggestions match the original procedure and hospital. Priority and
          waiting time guide review. Clinical approval and a resource check are
          required. Declining or missing an offer does not change waiting
          priority.
        </p>
      )}
      {module === "registry" && (
        <p className="notice">
          Review source records against official identification. Approval
          creates an inactive facility. Public surgical services require a
          separate release.
        </p>
      )}
      <div className="toolbar">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!pageSearch) setIndex(1);
            setQuery(String(new FormData(e.currentTarget).get("search") || ""));
          }}
        >
          <label className="sr-only" htmlFor="record-search">
            Search records
          </label>
          <input
            id="record-search"
            name="search"
            placeholder={
              pageSearch
                ? "Search this page"
                : t("Search records|Shakisha|Rechercher|Tafuta")
            }
          />
          <button className="btn outline small">
            {t("Search|Shaka|Rechercher|Tafuta")}
          </button>
        </form>
        <label className="sr-only" htmlFor="record-sort">
          Sort records
        </label>
        <select
          id="record-sort"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setIndex(1);
          }}
        >
          <option value="">Default sort</option>
          <option value="-id">Newest ID</option>
          <option value="id">Oldest ID</option>
          {module === "appointments" && (
            <option value="start">Appointment date</option>
          )}
          {module === "waiting" && (
            <option value="-priority">Clinical priority</option>
          )}
        </select>
        {statusOptions.length > 0 && (
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setIndex(1);
            }}
          >
            <option value="">All statuses</option>
            {statusOptions.map((value, i) => (
              <option
                value={statusKey === "status" ? value : i === 0 ? "1" : "0"}
                key={value}
              >
                {title(value)}
              </option>
            ))}
          </select>
        )}
        {module === "appointments" && (
          <button
            className="btn outline small"
            onClick={() => setCalendar(!calendar)}
          >
            {calendar ? "Show table" : "Show calendar"}
          </button>
        )}
        {page && page.results.length > 0 && (
          <details className="column-pick">
            <summary>
              <Columns3 size={16} />
              Columns
            </summary>
            <div>
              {allColumns.map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={!hidden.includes(k)}
                    disabled={display.length === 1 && display.includes(k)}
                    onChange={() =>
                      hide(
                        hidden.includes(k)
                          ? hidden.filter((x) => x !== k)
                          : [...hidden, k],
                      )
                    }
                  />
                  {title(k)}
                </label>
              ))}
            </div>
          </details>
        )}
        <button
          type="button"
          className="btn outline small"
          disabled={pending || (!page && !error)}
          onClick={() => setRefresh((v) => v + 1)}
        >
          <RefreshCw size={15} />{" "}
          {t("Refresh|Vugurura|Actualiser|Onyesha upya")}
        </button>
        {create && (
          <button
            className="btn solid small"
            onClick={() => {
              setError("");
              setActive({
                action: {
                  label: "Add New Record",
                  path: module + "/",
                  fields: edit.fields,
                },
              });
            }}
          >
            <Plus size={16} /> {t("Add New Record|Ongeraho|Ajouter|Ongeza")}
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {active && (
        <Dialog title={active.action.label} close={cancel}>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <form
            className="record-form"
            onChange={(e) => {
              e.currentTarget.dataset.dirty = "true";
              confirmAction(false);
            }}
            onSubmit={(event) => {
              event.preventDefault();
              if (
                !review &&
                active.action.method !== "DELETE" &&
                active.action.path !== module + "/" &&
                !["PUT", "PATCH"].includes(active.action.method || "")
              ) {
                confirmAction(true);
                return;
              }
              void execute(
                active.action,
                payload(event.currentTarget, active.action.fields),
              );
            }}
          >
            <p>
              {active.row ? "Record #" + active.row.id + " · " : ""}
              {titles[module]}
            </p>
            {active.row && (
              <dl className="facts">
                {[
                  "name",
                  "kind",
                  "equipment_name",
                  "procedure_name",
                  "hospital_name",
                  "start",
                  "destination_name",
                  "status",
                ]
                  .filter((k) => active.row?.[k])
                  .map((k) => (
                    <div key={k}>
                      <dt>{title(k)}</dt>
                      <dd>
                        {k === "start"
                          ? fmtDate(active.row?.[k])
                          : strings(active.row?.[k])}
                      </dd>
                    </div>
                  ))}
              </dl>
            )}
            {review && (
              <div className="notice" role="status">
                Review the details below before confirming. This will submit “
                {active.action.label}” to the care system.{" "}
                {active.action.label.toLowerCase().includes("cancel") &&
                  "This may change the schedule and release the slot."}
              </div>
            )}
            {active.action.method === "DELETE" && (
              <p className="error">
                This removes this record from the directory. Check its ID and
                any dependencies before continuing.
              </p>
            )}
            {active.action.fields?.map((spec) => (
              <Input
                key={spec[0]}
                spec={spec}
                initial={
                  active.row?.[spec[0]] ??
                  (spec[0] === "hospital" ? session.user.hospital : undefined)
                }
              />
            ))}
            <div className="actions">
              <button
                className="btn solid small"
                data-method={active.action.method}
                disabled={pending}
              >
                {pending ? (
                  "Saving…"
                ) : active.action.method === "DELETE" ? (
                  <>
                    <Trash2 size={15} />
                    Confirm Delete
                  </>
                ) : active.action.method ||
                  active.action.path === module + "/" ? (
                  <>
                    <Save size={15} />
                    Save Changes
                  </>
                ) : review ? (
                  t("Confirm action|Emeza|Confirmer|Thibitisha")
                ) : (
                  t("Review|Suzuma|Vérifier|Kagua")
                )}
              </button>
              <button
                type="button"
                className="btn outline small"
                disabled={pending}
                onClick={cancel}
              >
                <X size={15} /> Cancel
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {inspection && (
        <Dialog title="History and details" close={() => setInspection(null)}>
          <div className="card record-form">
            <h3>Record details</h3>
            {inspection.length ? (
              inspection.map((item, itemIndex) => (
                <dl key={itemIndex}>
                  {Object.entries(item as Record<string, unknown>).map(
                    ([key, value]) => (
                      <div key={key}>
                        <dt>{title(key)}</dt>
                        <dd>{strings(value)}</dd>
                      </div>
                    ),
                  )}
                </dl>
              ))
            ) : (
              <p>No records available.</p>
            )}
            <button
              className="btn outline small"
              onClick={() => setInspection(null)}
            >
              Close details
            </button>
          </div>
        </Dialog>
      )}
      {!page && !error && (
        <div className="skeleton" role="status" aria-label="Loading records" />
      )}
      {error && !active && (
        <button
          className="btn outline"
          onClick={() => {
            setError("");
            setRefresh((n) => n + 1);
          }}
        >
          Retry
        </button>
      )}
      {detail && (
        <Dialog
          title={titles[module] + " #" + detail.id}
          close={() => view(undefined)}
        >
          <dl className="facts">
            {Object.entries(detail).map(([k, v]) => (
              <div key={k}>
                <dt>{title(k)}</dt>
                <dd>{strings(v)}</dd>
              </div>
            ))}
          </dl>
          <button className="btn outline" onClick={() => view(undefined)}>
            <ChevronLeft size={16} /> Back to {titles[module]}
          </button>
        </Dialog>
      )}
      {choose && (
        <Dialog
          title={titles[module] + " #" + choose.id}
          close={() => select(undefined)}
        >
          <button
            className="btn outline"
            onClick={() => {
              void openRecord(choose);
              select(undefined);
            }}
          >
            View details
          </button>
          {actions(module, choose, session.user)
            .filter(
              (op) =>
                op.inspect || ["appointments", "replacements"].includes(module),
            )
            .map((op) => (
              <button
                key={op.label}
                className="btn outline"
                disabled={pending}
                onClick={() => {
                  select(undefined);
                  setError("");
                  if (
                    op.inspect ||
                    op.label === "Mark read" ||
                    op.label === "Mark unread"
                  )
                    void execute(op);
                  else setActive({ action: op, row: choose });
                }}
              >
                {op.label}
              </button>
            ))}
        </Dialog>
      )}
      {calendar && page && (
        <section className="card">
          <div className="toolbar">
            <button
              className="btn outline small"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
              }
            >
              Previous month
            </button>
            <strong>
              {month.toLocaleDateString("en", {
                month: "long",
                year: "numeric",
              })}
            </strong>
            <button
              className="btn outline small"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
              }
            >
              Next month
            </button>
          </div>
          <p>Appointments on the current results page are shown.</p>
          <div className="calendar-grid">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <strong key={d}>{d}</strong>
            ))}
            {Array.from({ length: mondayOffset }, (_, i) => (
              <div key={"offset" + i} />
            ))}
            {Array.from({ length: monthDays }, (_, i) => {
              const date =
                month.getFullYear() +
                "-" +
                String(month.getMonth() + 1).padStart(2, "0") +
                "-" +
                String(i + 1).padStart(2, "0");
              return (
                <div key={date}>
                  <strong>{i + 1}</strong>
                  {page.results
                    .filter(
                      (row) =>
                        new Intl.DateTimeFormat("sv-SE", {
                          timeZone: "Africa/Kigali",
                          dateStyle: "short",
                        }).format(new Date(String(row.start))) === date,
                    )
                    .map((row) => (
                      <span key={row.id}>{strings(row.procedure_name)}</span>
                    ))}
                </div>
              );
            })}
          </div>
        </section>
      )}
      {page && page.results.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {display.map((name) => (
                  <th key={name}>{title(name)}</th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {page.results.map((row) => (
                <tr key={row.id}>
                  {display.map((key) => (
                    <td key={key} data-label={title(key)}>
                      {key === "status" && row[key] ? (
                        <span className={"status " + row[key]}>
                          {title(String(row[key]))}
                        </span>
                      ) : [
                          "start",
                          "end",
                          "created_at",
                          "expires_at",
                          "reviewed_at",
                        ].includes(key) && row[key] ? (
                        fmtDate(row[key])
                      ) : (
                        strings(row[key])
                      )}
                    </td>
                  ))}
                  <td data-label="Actions">
                    <div className="crud-actions">
                      <button
                        className="btn outline small"
                        disabled={pending}
                        onClick={() => void openRecord(row)}
                      >
                        <Eye size={15} />{" "}
                        {t("View Details|Reba|Voir les détails|Tazama")}
                      </button>
                      {actions(module, row, session.user)
                        .filter(
                          (op) =>
                            op.method ||
                            (!op.inspect &&
                              !["appointments", "replacements"].includes(
                                module,
                              )),
                        )
                        .map((op) => (
                          <button
                            key={op.label}
                            className="btn outline small"
                            data-method={op.method}
                            disabled={pending}
                            onClick={() => {
                              if (op.method) void openRecord(row, op);
                              else if (module === "notifications")
                                void execute(op);
                              else {
                                setError("");
                                confirmAction(false);
                                setActive({ action: op, row });
                              }
                            }}
                          >
                            {!op.method ? (
                              <>
                                <ClipboardCheck size={15} />
                                {op.label}
                              </>
                            ) : op.method === "DELETE" ? (
                              <>
                                <Trash2 size={15} />
                                {t("Delete Record|Siba|Supprimer|Futa")}
                              </>
                            ) : (
                              <>
                                <Pencil size={15} />
                                {op.label === "Edit description"
                                  ? op.label
                                  : t("Edit Record|Hindura|Modifier|Hariri")}
                              </>
                            )}
                          </button>
                        ))}
                      {actions(module, row, session.user).some(
                        (op) =>
                          op.inspect ||
                          ["appointments", "replacements"].includes(module),
                      ) && (
                        <button
                          className="btn outline small"
                          disabled={pending}
                          onClick={() => select(row)}
                        >
                          {t("Actions|Ibikorwa|Actions|Vitendo")}{" "}
                          <ChevronDown size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {page && page.results.length === 0 && (
        <div className="card">
          <Inbox />
          <h3>No matching records</h3>
          <p>
            {t(
              "New records will appear here when available.|Amakuru mashya azagaragara hano.|Les nouvelles données seront affichées ici.|Taarifa mpya zitaonekana hapa.",
            )}
          </p>
          {(query || status) && (
            <button
              className="login"
              onClick={() => {
                setQuery("");
                setStatus("");
                setIndex(1);
                const input =
                  document.querySelector<HTMLInputElement>("#record-search");
                if (input) input.value = "";
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      {page && (
        <div className="toolbar pagination">
          <span>
            {page.count.toLocaleString()} records · Page {index}
          </span>
          <button
            className="btn outline small"
            disabled={!page.previous}
            onClick={() => setIndex(index - 1)}
          >
            Previous
          </button>
          <button
            className="btn outline small"
            disabled={!page.next}
            onClick={() => setIndex(index + 1)}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}
