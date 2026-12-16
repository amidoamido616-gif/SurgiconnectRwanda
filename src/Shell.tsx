import "./identity.css";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { Appearance, Language, Dialog, toast, useText, leave } from "./Shared";
import { request, type Session, type Page, type Entry } from "./api";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  FolderHeart,
  Hospital,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeft,
  Search,
  Settings,
  ShieldCheck,
  Stethoscope,
  UserRound,
  UsersRound,
  CalendarClock,
  Network,
  Inbox,
  Building2,
  CheckCheck,
  Clock,
  Dot,
  Boxes,
  FileText,
  HeartPulse,
  Microscope,
  Contact,
  BookOpen,
  type LucideIcon,
} from "lucide-react";
const icons: Record<string, LucideIcon> = {
  overview: LayoutDashboard,
  reports: ChartColumn,
  notifications: Bell,
  waiting: ClipboardList,
  appointments: CalendarDays,
  patients: FolderHeart,
  hospitals: Hospital,
  replacements: CalendarClock,
  referrals: Network,
  assessments: Inbox,
  doctors: Stethoscope,
  care: ClipboardList,
  identity: UsersRound,
  accounts: UsersRound,
  resources: Boxes,
  rooms: Building2,
  slots: Clock,
  registry: ShieldCheck,
  audit: FileText,
  "system-health": Activity,
  support: CircleHelp,
  campaigns: HeartPulse,
  equipment: Microscope,
  specialties: BookOpen,
  departments: Contact,
  procedures: ClipboardList,
};
export const translated: Record<string, string> = {
  overview: "Dashboard|Ahabanza|Tableau de bord|Dashibodi",
  reports: "Overview|Incamake|Vue d’ensemble|Muhtasari",
  notifications: "Notifications|Ubutumwa|Notifications|Arifa",
  waiting: "Waiting list|Abategereje|Liste d’attente|Orodha ya kusubiri",
  appointments: "Appointments|Gahunda|Rendez-vous|Miadi",
  referrals: "Referrals|Koherezwa|Orientations|Rufaa",
  replacements:
    "Replacement offers|Indi myanya|Offres de créneaux|Nafasi mbadala",
  patients: "Patient records|Abarwayi|Dossiers patients|Wagonjwa",
  hospitals: "Hospitals|Ibitaro|Hôpitaux|Hospitali",
  doctors: "Doctors and surgeons|Abaganga|Médecins et chirurgiens|Madaktari",
  assessments:
    "Assessment referrals|Kohereza abarwayi|Demandes d’évaluation|Rufaa za tathmini",
  resources: "Resources|Ibikoresho|Ressources|Rasilimali",
  rooms: "Operating rooms|Aho babagira|Blocs opératoires|Vyumba vya upasuaji",
  support: "Support requests|Ubufasha|Assistance|Msaada",
  care: "Care and communication|Ubuvuzi n’itumanaho|Soins et communication",
  accounts: "Accounts|Konti|Comptes|Akaunti",
  registry:
    "Facility verification|Kugenzura ibitaro|Vérification|Uthibitishaji",
  slots: "Available slots|Imyanya|Créneaux libres|Nafasi wazi",
  equipment: "Equipment|Ibikoresho|Équipement|Vifaa",
  campaigns: "Campaigns|Ubukangurambaga|Campagnes|Kampeni",
  specialties: "Specialties|Inzobere|Spécialités|Utaalamu",
  departments: "Departments|Amashami|Services|Idara",
  procedures: "Procedures|Uburyo|Interventions|Taratibu",
  audit: "Audit log|Igenzura|Journal d’audit|Ukaguzi",
  "system-health": "System health|Imikorere|État du système|Hali ya mfumo",
};
const intro: Record<string, string> = {
  patient:
    "Follow your surgery request and review the next steps with your care team.|Kurikirana gahunda yo kubagwa.|Suivez votre demande et les prochaines étapes.|Fuatilia ombi la upasuaji na hatua zinazofuata.",
  doctor:
    "Review clinical requests, patient readiness and upcoming procedures.",
  ministry:
    "Monitor surgical access, referrals and capacity across participating facilities.",
  hospital_admin:
    "Review hospital activity, surgical demand and resource availability.",
  super_admin: "Manage authorized accounts and review access history.",
  referral_officer: "Coordinate assessments and track referral decisions.",
  center: "Track assessments and responses from receiving hospitals.",
  coordinator:
    "Coordinate upcoming procedures, released slots and patient confirmations.",
};
const recent = (e: Entry) =>
  e.event === "cancelled"
    ? "Schedule change"
    : String(e.event).includes("referral")
      ? "Referral update"
      : String(e.event).includes("replacement")
        ? "Offer update"
        : "Account update";
const date = (v: unknown) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kigali",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(String(v)));
export function Shell({
  updateUser,
  session,
  brand,
  allowed,
  titles,
  role,
  module,
  open,
  logout,
  language,
  children,
  demo,
}: {
  session: Session;
  brand: ReactNode;
  allowed: string[];
  titles: Record<string, string>;
  role: string;
  module: string;
  open: (k: string) => void;
  logout: () => void;
  language: (v: string) => void;
  children: ReactNode;
  updateUser?: (user: Session["user"]) => void;
  demo: boolean;
}) {
  const t = useText(),
    home = allowed[0],
    user = session.user,
    patient = user.role === "patient";
  const [compact, collapse] = useState(localStorage.compact === "1"),
    [panel, set] = useState(""),
    [org, orgName] = useState(""),
    [items, inbox] = useState<Entry[]>([]),
    [failed, fail] = useState(false),
    [busy, pending] = useState(false),
    [version, reload] = useState(0);
  const [folded, fold] = useState<string[]>([]),
    [query, search] = useState(""),
    [matches, results] = useState<{ key: string; item: Entry }[]>([]),
    [searching, loading] = useState(false),
    [searchError, searchFail] = useState(false);
  const label = (k: string) => t(translated[k] || titles[k] || k);
  const profile = t("Profile|Umwirondoro|Profil|Wasifu"),
    signout = t("Sign out|Sohoka|Déconnexion|Toka");
  const close = () => {
    inspect(undefined);
    set("");
    search("");
    results([]);
  };
  const navigate = (k: string) => {
    if (!allowed.includes(k) || !leave()) return;
    close();
    open(k);
    window.scrollTo(0, 0);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>("#workspace-title")
        ?.focus({ preventScroll: true }),
    );
  };
  const count = items.filter((i) => !i.read).length;
  const displayName = user.full_name || user.username;
  const [photoMessage, photoStatus] = useState("");
  const initials = displayName
    .split(/[^a-z0-9]+/i)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
  useEffect(() => {
    document.title = label(module) + " · SurgiConnect Rwanda";
  }, [module, t]);
  useEffect(() => {
    if (
      !user.hospital ||
      !allowed.includes("hospitals") ||
      ["center", "referral_officer"].includes(user.role)
    )
      return;
    let live = true;
    request<Entry>("hospitals/" + user.hospital + "/", session.access)
      .then((r) => {
        if (live) orgName(String(r.name));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [session.access, user.hospital]);
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        let rows: Entry[] = [];
        let page = 1;
        while (live) {
          const r = await request<Page>(
            "notifications/?page_size=100&page=" + page++,
            session.access,
          );
          rows = rows.concat(r.results);
          if (!r.next) break;
        }
        if (live) {
          inbox(rows);
          fail(false);
        }
      } catch {
        if (live) fail(true);
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 30000);
    window.addEventListener("records-changed", load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("records-changed", load);
    };
  }, [session.access, version]);
  async function mark(rows: Entry[]) {
    if (busy) return;
    pending(true);
    try {
      for (const row of rows.filter((r) => !r.read)) {
        await request(
          "notifications/" + row.id + "/mark_read/",
          session.access,
          "POST",
        );
        inbox((list) =>
          list.map((x) => (x.id === row.id ? { ...x, read: true } : x)),
        );
      }
      toast("Notifications updated");
    } catch {
      toast("Some updates failed. Please retry.", true);
    } finally {
      pending(false);
      reload((v) => v + 1);
      window.dispatchEvent(new Event("notifications-changed"));
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) set("search");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    let live = true;
    results([]);
    searchFail(false);
    loading(false);
    if (panel !== "search" || query.trim().length < 2) return;
    loading(true);
    const timer = setTimeout(async () => {
      const groups = allowed.filter((k) =>
        [
          "hospitals",
          "patients",
          "appointments",
          "waiting",
          "referrals",
          "specialties",
          "assessments",
        ].includes(k),
      );
      const found = await Promise.all(
        groups.map(async (key) => {
          try {
            const p = await request<Page>(
              key +
                "/?page_size=" +
                (key === "referrals" ? 100 : 4) +
                "&search=" +
                encodeURIComponent(query.trim()),
              session.access,
            );
            return p.results
              .filter(
                (r) =>
                  key !== "referrals" ||
                  [r.source_name, r.destination_name, r.procedure_name].some(
                    (v) =>
                      String(v).toLowerCase().includes(query.toLowerCase()),
                  ),
              )
              .slice(0, 4)
              .map((item) => ({ key, item }));
          } catch {
            if (live) searchFail(true);
            return [];
          }
        }),
      );
      if (live) {
        results(found.flat());
        loading(false);
      }
    }, 320);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, session.access, panel]);
  const [detail, inspect] = useState<Entry>();
  const pages = allowed.filter((k) =>
    (label(k) + " " + titles[k] + " " + k)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const help = () => {
    close();
    setTimeout(() => window.dispatchEvent(new Event("openhelp")), 0);
  };
  const side = (mini: boolean) => (
    <nav className="rail" aria-label="Workspace">
      {[
        [t("Workspace|Akazi|Espace|Kazi"), [home, "notifications"]],
        [
          t("Care coordination|Ubuvuzi|Soins|Huduma"),
          [
            "care",
            "patients",
            "waiting",
            "appointments",
            "assessments",
            "referrals",
            "replacements",
            "slots",
          ],
        ],
        [
          t("Operations|Ibikorwa|Opérations|Shughuli"),
          [
            "hospitals",
            "network",
            "doctors",
            "rooms",
            "resources",
            "campaigns",
            "departments",
            "equipment",
            "specialties",
            "procedures",
          ],
        ],
        [
          t("Administration|Ubuyobozi|Administration|Utawala"),
          [
            "identity",
            "registry",
            "support",
            "accounts",
            "audit",
            "system-health",
          ],
        ],
      ].map(([heading, links]) => {
        const name = String(heading),
          keys = (links as string[]).filter((k) => allowed.includes(k)),
          hide = folded.includes(name);
        return !keys.length ? null : (
          <div key={name}>
            {!mini && (
              <button
                className="group-btn"
                aria-expanded={!hide}
                onClick={() =>
                  fold(
                    hide ? folded.filter((h) => h !== name) : [...folded, name],
                  )
                }
              >
                {name}
                <ChevronDown size={14} />
              </button>
            )}
            {(mini || !hide) &&
              keys.map((k) => {
                const Icon = icons[k] || ClipboardList;
                return (
                  <button
                    key={k}
                    aria-label={label(k)}
                    title={label(k)}
                    aria-current={k === module ? "page" : undefined}
                    onClick={() => navigate(k)}
                  >
                    <Icon size={18} />
                    {!mini && label(k)}
                    {!mini && k === "notifications" && count > 0 && (
                      <b>{count}</b>
                    )}
                  </button>
                );
              })}
          </div>
        );
      })}
      <div className="rail-foot">
        {[
          [CircleHelp, t("Help center|Ubufasha|Aide|Msaada"), help],
          [
            Settings,
            t("Settings|Igenamiterere|Paramètres|Mipangilio"),
            () => set("profile"),
          ],
          [LogOut, signout, logout],
        ].map(([I, s, fn]) => {
          const Icon = I as LucideIcon;
          return (
            <button
              title={String(s)}
              aria-label={String(s)}
              key={String(s)}
              onClick={fn as () => void}
            >
              <Icon size={18} />
              {!mini && String(s)}
            </button>
          );
        })}
      </div>
    </nav>
  );
  const dashboard = module === home;
  return (
    <div
      className={
        "workspace studio " +
        (compact ? "mini " : "") +
        (patient ? "patient" : "")
      }
    >
      <a
        className="skip"
        href="#workspace-title"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("workspace-title")?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="desk-head">
        <button
          className="desktop-toggle"
          aria-label="Collapse navigation"
          aria-expanded={!compact}
          onClick={() => {
            collapse(!compact);
            localStorage.compact = compact ? "0" : "1";
          }}
        >
          <PanelLeft size={20} />
        </button>
        <button
          className="mobile-toggle"
          aria-label="Open navigation"
          onClick={() => set("menu")}
        >
          <Menu />
        </button>
        {brand}
        <button
          className="command"
          aria-label="Search workspace"
          onClick={() => set("search")}
        >
          <Search size={18} />
          <span>{t("Search workspace|Shakisha|Rechercher|Tafuta")}</span>
          <kbd>Ctrl K</kbd>
        </button>
        <Language />
        <Appearance />
        <button
          className="inbox"
          aria-label={label("notifications") + " " + count}
          onClick={() => {
            reload((v) => v + 1);
            set("inbox");
          }}
        >
          <Bell size={21} />
          {count > 0 && <b>{count}</b>}
        </button>
        <button
          className="account"
          aria-label={profile}
          aria-expanded={panel === "profile"}
          onClick={() => set("profile")}
        >
          {user.avatar ? (
            <img className="identity-photo" alt="" src={user.avatar} />
          ) : (
            <span className="avatar">{initials}</span>
          )}
          <span>
            {displayName}
            <small>
              {role} {user.verification}
            </small>
          </span>
          <ChevronDown size={15} />
        </button>
      </header>
      <div className="desk-body">
        {side(compact)}
        <main className="desk-main">
          <div className="crumb">
            <span>{org || role}</span>
            <ChevronRight size={14} />
            {!dashboard && (
              <>
                <button onClick={() => navigate(home)}>{label(home)}</button>
                <ChevronRight size={14} />
              </>
            )}
            <strong>{label(module)}</strong>
            {demo && (
              <small>
                {t(
                  "Training · fictional data|Igerageza · amakuru y’impimbano|Formation · données fictives|Mafunzo · data ya kubuni",
                )}
              </small>
            )}
          </div>
          <section className={"desk-title " + (dashboard ? "welcome" : "")}>
            <div>
              <h1 id="workspace-title" tabIndex={-1}>
                {dashboard
                  ? t("Welcome|Murakaza neza|Bienvenue|Karibu") +
                    ", " +
                    displayName
                  : label(module)}
              </h1>
              <p>
                {dashboard
                  ? t(intro[user.role])
                  : t("Review|Reba|Consulter|Angalia") +
                    " " +
                    label(module).toLowerCase() +
                    " · " +
                    (org || role)}
              </p>
            </div>
            {!dashboard ? (
              <button
                className="btn outline small"
                onClick={() => navigate(home)}
              >
                <ArrowLeft size={16} />
                {t("Back to dashboard|Ahabanza|Tableau de bord|Dashibodi")}
              </button>
            ) : (
              <button
                className="btn white"
                onClick={() =>
                  navigate(
                    user.role === "super_admin"
                      ? "notifications"
                      : ["center", "referral_officer"].includes(user.role)
                        ? "assessments"
                        : patient
                          ? "appointments"
                          : "waiting",
                  )
                }
              >
                {label(
                  user.role === "super_admin"
                    ? "notifications"
                    : ["center", "referral_officer"].includes(user.role)
                      ? "assessments"
                      : patient
                        ? "appointments"
                        : "waiting",
                )}
                <ArrowUpRight size={17} />
              </button>
            )}
          </section>
          {children}
        </main>
      </div>
      {patient && (
        <nav className="mobile-bottom">
          {[home, "waiting", "appointments", "notifications", "profile"].map(
            (k, i) => {
              const Icon = icons[k] || UserRound;
              return (
                <button
                  key={k}
                  aria-current={module === k ? "page" : undefined}
                  onClick={() =>
                    k === "profile" ? set("profile") : navigate(k)
                  }
                >
                  <Icon size={20} />
                  {
                    [
                      t("Home|Ahabanza|Accueil|Mwanzo"),
                      t("My surgery|Kubagwa|Chirurgie|Upasuaji"),
                      label("appointments"),
                      label("notifications"),
                      profile,
                    ][i]
                  }
                </button>
              );
            },
          )}
        </nav>
      )}
      {panel === "menu" && (
        <Dialog side title={role} close={close}>
          {side(false)}
        </Dialog>
      )}
      {panel === "profile" && (
        <Dialog side title={profile} close={close}>
          <div className="identity">
            {user.avatar ? (
              <img className="identity-photo" alt="" src={user.avatar} />
            ) : (
              <span className="avatar">{initials}</span>
            )}
            <div>
              <strong>{displayName}</strong>
              <p>{role}</p>
              <small>
                {org ||
                  (user.hospital
                    ? "Institution #" + user.hospital
                    : "SurgiConnect Rwanda")}
              </small>
            </div>
          </div>
          <p>{user.verification}</p>
          {updateUser && (
            <label>
              Profile picture (JPEG or PNG, up to 1 MB)
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 1000000) {
                    photoStatus("Select a file under 1 MB.");
                    return;
                  }
                  photoStatus("Uploading…");
                  const reader = new FileReader();
                  reader.onload = () =>
                    request<Session["user"]>(
                      "auth/picture/",
                      session.access,
                      "POST",
                      { image: String(reader.result).split(",")[1] },
                    )
                      .then((user) => {
                        updateUser(user);
                        photoStatus("Picture updated.");
                      })
                      .catch((e) => photoStatus(e.message));
                  reader.onerror = () =>
                    photoStatus("Could not read the file.");
                  reader.readAsDataURL(file);
                }}
              />
              <span role="status">{photoMessage}</span>
            </label>
          )}
          <h3>{t("Account settings|Igenamiterere|Paramètres|Mipangilio")}</h3>
          <div className="preferences">
            <Language />
            <Appearance />
          </div>
          <label>
            {t(
              "Notification language|Ururimi rw’ubutumwa|Langue des notifications|Lugha ya arifa",
            )}
            <select
              value={user.language}
              onChange={(e) => language(e.target.value)}
            >
              <option value="en">English</option>
              <option value="rw">Kinyarwanda</option>
              <option value="fr">Français</option>
            </select>
          </label>
          <details className="answer">
            <summary>Privacy and security</summary>
            <p>
              Protect your account. Never share access codes. Sign out on shared
              devices.
            </p>
            <a
              className="login"
              href="/auth/forgot-password"
              target="_blank"
              rel="noreferrer"
            >
              Reset password
            </a>
          </details>
          <button className="login" onClick={help}>
            <CircleHelp size={17} />
            Help center
          </button>
          <button className="btn solid" onClick={logout}>
            <LogOut size={17} />
            {signout}
          </button>
        </Dialog>
      )}
      {panel === "inbox" && (
        <Dialog side title={label("notifications")} close={close}>
          <div className="actions">
            <button
              className="login"
              disabled={!count || busy}
              onClick={() => mark(items)}
            >
              <CheckCheck size={18} />
              {t(
                "Mark all as read|Byose byasomwe|Tout marquer comme lu|Weka zote kama zimesomwa",
              )}
            </button>
            <button className="login" onClick={() => set("profile")}>
              Preferences
            </button>
          </div>
          {failed ? (
            <button className="login" onClick={() => reload((v) => v + 1)}>
              Retry notifications
            </button>
          ) : !items.length ? (
            <p>No notifications yet.</p>
          ) : (
            items.slice(0, 8).map((row) => (
              <article
                key={row.id}
                className={"alert-row " + (row.read ? "" : "unread")}
              >
                <strong>{recent(row)}</strong>
                <small>
                  {date(row.created_at)} · {row.read ? "Read" : "Unread"}
                </small>
                {!row.read && (
                  <button
                    disabled={busy}
                    className="login"
                    onClick={() => mark([row])}
                  >
                    Mark as read
                  </button>
                )}
              </article>
            ))
          )}
          <button
            className="btn solid"
            onClick={() => navigate("notifications")}
          >
            {t(
              "View all notifications|Reba ubutumwa bwose|Toutes les notifications|Tazama arifa zote",
            )}
          </button>
        </Dialog>
      )}
      {panel === "search" && (
        <Dialog
          title={t("Search workspace|Shakisha|Rechercher|Tafuta")}
          close={close}
        >
          <div
            className="search-dialog"
            onKeyDown={(e) => {
              if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
              e.preventDefault();
              const els = Array.from(
                e.currentTarget.querySelectorAll<HTMLElement>("button,input"),
              );
              els[
                (els.indexOf(document.activeElement as HTMLElement) +
                  (e.key === "ArrowDown" ? 1 : -1) +
                  els.length) %
                  els.length
              ].focus();
            }}
          >
            <input
              data-focus
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder="Search pages and authorized records"
              aria-label="Search pages and authorized records"
            />
            <h3>Pages</h3>
            {pages.map((k) => (
              <button key={k} onClick={() => navigate(k)}>
                {label(k)}
                <ChevronRight size={16} />
              </button>
            ))}
            <button onClick={help}>
              Help center
              <CircleHelp size={17} />
            </button>
            {searching && <p role="status">Searching…</p>}
            {searchError && <p role="alert">Some results are unavailable.</p>}
            {matches.length > 0 && <h3>Authorized records</h3>}
            {matches.map(({ key, item }) => (
              <button
                key={key + item.id}
                onClick={() => {
                  inspect(item);
                  set("detail");
                }}
              >
                {label(key)} ·{" "}
                {String(
                  item.name ||
                    item.full_name ||
                    item.procedure_name ||
                    item.reference ||
                    item.id,
                )}
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {panel === "detail" && detail && (
        <Dialog
          title="Record details"
          close={() => {
            inspect(undefined);
            set("search");
          }}
        >
          <dl className="facts">
            {Object.entries(detail).map(([k, v]) => (
              <div key={k}>
                <dt>{k.replaceAll("_", " ")}</dt>
                <dd>{String(v ?? "—")}</dd>
              </div>
            ))}
          </dl>
        </Dialog>
      )}
    </div>
  );
}
