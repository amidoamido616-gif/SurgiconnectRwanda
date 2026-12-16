import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  ShieldCheck,
  UsersRound,
  MailCheck,
  RefreshCw,
} from "lucide-react";
import { request, type Session } from "./api";

const names: Record<string, string> = {
  patient: "Patient",
  doctor: "Doctor",
  surgeon: "Surgeon",
  hospital_admin: "Hospital administrator",
  center: "Health center",
  referral_officer: "Referral officer",
  coordinator: "Surgery coordinator",
  ministry: "Ministry administrator",
  super_admin: "Super administrator",
  facility: "Hospital",
};
type Result = {
  detail: string;
  challenge?: string;
  role?: string;
  state?: string;
};
function Details() {
  return (
    <>
      <label>
        First name
        <input required name="first_name" autoComplete="given-name" />
      </label>
      <label>
        Last name
        <input required name="last_name" autoComplete="family-name" />
      </label>
      <label>
        Email
        <input required type="email" name="email" />
      </label>
      <label>
        Username
        <input required name="username" autoComplete="username" />
      </label>
    </>
  );
}
function Hospital() {
  const [list, set] = useState<{ id: number; name: string }[]>(),
    [error, fail] = useState("");
  useEffect(() => {
    request<{ id: number; name: string }[]>("auth/facilities/")
      .then(set)
      .catch((e) => fail(e.message));
  }, []);
  return (
    <label>
      Hospital
      <select required name="hospital">
        <option value="">
          {error ||
            (!list
              ? "Loading hospitals…"
              : list.length
                ? "Choose a hospital"
                : "No active hospitals")}
        </option>
        {list?.map((h) => (
          <option key={h.id} value={h.id}>
            {h.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Registration({
  mode,
  brand,
}: {
  mode: string;
  brand: ReactNode;
}) {
  const [step, key, kind] = mode.split("/");
  const verify = step === "#verify",
    role = verify ? kind : key;
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [done, set] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const resend =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "resend";
    wait(true);
    fail("");
    try {
      const result = await request<Result>(
        verify ? "auth/verify/" : "auth/register/",
        undefined,
        "POST",
        {
          ...Object.fromEntries(new FormData(e.currentTarget)),
          role: role === "surgeon" ? "doctor" : role,
          profession: role,
          intake: "full",
          challenge: key,
          resend,
        },
      );
      if (result.challenge)
        location.replace("/#verify/" + result.challenge + "/" + result.role);
      else
        set(
          result.state === "pending"
            ? "Email verified. Your licence and hospital affiliation are pending review. We will email an activation link after both approvals."
            : result.detail,
        );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="wrap identity-page">
      {brand}
      <nav>
        <a href="/auth/select-role">
          <ArrowLeft size={16} /> Back to workspaces
        </a>{" "}
        / {names[role]}{" "}
      </nav>
      <section className="card">
        <ShieldCheck size={32} />
        <h1>
          {done
            ? role === "patient"
              ? "Account verified"
              : "Pending approval"
            : verify
              ? "Verify your contact"
              : names[role] + " registration"}
        </h1>
        {done ? (
          <>
            <p role="status">{done}</p>
            <a
              className="btn solid"
              href={role === "patient" ? "/patient/login" : "/auth/select-role"}
            >
              Continue to sign in
            </a>
          </>
        ) : (
          <form className="identity-grid" onSubmit={submit}>
            {verify ? (
              <>
                <p>
                  Enter the six-digit code sent to your phone or email. It
                  expires in 10 minutes.
                </p>
                <label>
                  Verification code
                  <input
                    required
                    name="code"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    inputMode="numeric"
                  />
                </label>
                {role === "patient" && (
                  <label>
                    Choose a password
                    <input
                      type="password"
                      name="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </label>
                )}
              </>
            ) : role === "facility" ? (
              <>
                <p>
                  Submit your facility for Ministry review. Administrator access
                  requires a separate invitation.
                </p>
                {[
                  "name",
                  "category",
                  "province",
                  "district",
                  "sector",
                  "cell",
                  "source",
                  "facility_id",
                  "contact_email",
                  "phone",
                  "specialties",
                  "theatres",
                  "equipment",
                  "beds",
                  "authorized_staff",
                ].map((k) => (
                  <label key={k}>
                    {k === "source"
                      ? "Official facility URL"
                      : k[0].toUpperCase() + k.slice(1).replaceAll("_", " ")}
                    {k === "province" ? (
                      <select name={k}>
                        {[
                          "Kigali",
                          "Northern",
                          "Southern",
                          "Western",
                          "Eastern",
                        ].map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={
                          k === "contact_email"
                            ? "email"
                            : ["theatres", "beds"].includes(k)
                              ? "number"
                              : k === "source"
                                ? "url"
                                : "text"
                        }
                        name={k}
                        required
                      />
                    )}
                  </label>
                ))}
              </>
            ) : (
              <>
                <Details />
                <Hospital />
                {["doctor", "surgeon"].includes(role) && (
                  <>
                    <label>
                      Phone
                      <input type="tel" name="phone" required />
                    </label>
                    <label>
                      Specialization
                      <input name="specialization" required />
                    </label>
                    <label>
                      Credential reference
                      <input name="credentials" required />
                    </label>
                  </>
                )}{" "}
                {["doctor", "surgeon"].includes(role) && (
                  <label>
                    Professional licence number
                    <input name="license_number" required />
                  </label>
                )}
                <p>
                  {["doctor", "surgeon"].includes(role)
                    ? "Your licence and affiliation must be approved before activation."
                    : "Email verification creates a personal account. Hospital staff must verify identity separately before linking clinical records."}
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button className="btn solid" disabled={busy}>
              {busy
                ? "Please wait…"
                : verify
                  ? "Verify email"
                  : role === "facility"
                    ? "Submit for review"
                    : "Send verification code"}
            </button>
            {verify && (
              <button
                className="btn outline"
                value="resend"
                formNoValidate
                disabled={busy}
              >
                Resend code
              </button>
            )}
          </form>
        )}
      </section>
    </main>
  );
}

type Row = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  role: string;
  state: string;
  is_active: boolean;
  hospital__name: string;
  support_access?: string;
  credentials?: Record<string, string>;
  license_number: string;
  license_reference: string;
  affiliation_reference: string;
  license_until: string;
  event: string;
  target: string;
  created_at: string;
  actor__username: string;
};
type Directory = {
  summary: Record<string, number>;
  results: Row[];
  count: number;
  next: string | null;
};
function Roles({
  items,
  change,
}: {
  items: string[];
  change?: (v: string) => void;
}) {
  return (
    <label>
      Role
      <select required name="role" onChange={(e) => change?.(e.target.value)}>
        {items.map((r) => (
          <option key={r} value={r}>
            {names[r]}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Management({ session }: { session: Session }) {
  const admin = session.user.role === "super_admin",
    local = session.user.role === "hospital_admin";
  const [data, set] = useState<Directory>(),
    [error, fail] = useState(""),
    [notice, show] = useState(""),
    [busy, wait] = useState(false),
    [revision, bump] = useState(0);
  const [verification, setVerification] = useState("");
  const [channel, via] = useState("email");
  const [queue, setQueue] = useState<number[]>([]);
  const [page, go] = useState(1),
    [filters, filter] = useState({
      search: "",
      role: "",
      state: "",
      view: "users",
      ordering: "-id",
    });
  const [op, choose] = useState(""),
    [row, select] = useState<Row>(),
    [role, change] = useState("center");
  const update = (part: Partial<typeof filters>) => {
    filter({ ...filters, ...part });
    go(1);
  };
  const action = (key: string, item?: Row) => {
    select(item);
    choose(key);
    via("email");
    change("center");
    fail("");
    show("");
  };
  useEffect(() => {
    let live = true;
    set(undefined);
    fail("");
    const id = setTimeout(
      () =>
        request<Directory>(
          "identity/?" +
            new URLSearchParams({ ...filters, page: String(page) }),
          session.access,
        )
          .then((v) => {
            if (live) set(v);
          })
          .catch((e) => {
            if (live) fail(e.message);
          }),
      220,
    );
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [page, filters, revision, session.access]);
  useEffect(() => {
    if (!["assessment", "referral"].includes(op)) return;
    let live = true;
    setQueue([]);
    request<number[]>("identity/?view=" + op, session.access)
      .then((ids) => {
        if (live) setQueue(ids);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [op, session.access]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    fail("");
    const assisted = op === "assist";
    try {
      const result = await request<Result>(
        assisted ? "auth/register/" : "identity/",
        session.access,
        "POST",
        {
          id: row?.id,
          operation: op,
          role: "patient",
          ...Object.fromEntries(new FormData(e.currentTarget)),
          confirmed: true,
        },
      );
      action("");
      setVerification(
        assisted && channel === "sms" && result.challenge
          ? "/#verify/" + result.challenge + "/patient"
          : "",
      );
      show(
        assisted && result.challenge
          ? channel === "sms"
            ? "Code sent. Open a private patient session on the clinic device using the verification link below."
            : "Verification sent. The patient must finish registration privately using the email link."
          : result.detail,
      );
      bump((n) => n + 1);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const labels: Record<string, string> = {
    invite: "Invite staff",
    support_access: "Support permissions",
    assist: "Register a patient",
    renew: "Renew licence",
    license: "Confirm licence",
    affiliation: "Approve affiliation",
    reject: "Reject application",
    role: "Change role and re-invite",
    resend: "Resend invitation",
    suspend: "Suspend",
    restore: "Restore",
    patient: "Assign patient",
    link: "Link patient account",
    assessment: "Assign assessment",
    referral: "Assign referral",
  };
  const button = (key: string, item?: Row) => (
    <button
      key={key}
      className="btn outline small"
      onClick={() => action(key, item)}
    >
      {labels[key]}
    </button>
  );
  const logs = filters.view !== "users";
  return (
    <section className="identity-admin">
      <h2>
        <UsersRound />{" "}
        {admin
          ? "User management"
          : local
            ? "Hospital staff and access"
            : "Professional verification"}
      </h2>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {verification && (
        <a href={verification} target="_blank" rel="noopener noreferrer">
          Patient verification · open on a private device
        </a>
      )}
      {op ? (
        <form className="card identity-grid" key={op} onSubmit={submit}>
          <h3>
            {labels[op]} {row?.username}
          </h3>
          {op === "invite" && <Details />}
          {op === "support_access" && (
            <label>
              Direct support ticket permissions
              <select
                name="support_access"
                defaultValue={row?.support_access || "none"}
              >
                <option value="none">No direct grant</option>
                <option value="view">View tickets</option>
                <option value="resolve">View and resolve tickets</option>
              </select>
              <small>
                Applies to support requests only. Group permissions remain
                unchanged.
              </small>
            </label>
          )}
          {op === "assist" && (
            <>
              <label>
                Patient access
                <select
                  name="channel"
                  value={channel}
                  onChange={(e) => via(e.target.value)}
                >
                  <option value="email">Email</option>
                  <option value="sms">Basic phone and clinic device</option>
                  <option value="in_person">In person only</option>
                </select>
              </label>
              {channel === "email" ? (
                <Details />
              ) : (
                <>
                  <label>
                    First name
                    <input name="first_name" required />
                  </label>
                  <label>
                    Last name
                    <input name="last_name" required />
                  </label>
                  {channel === "sms" ? (
                    <>
                      <label>
                        Phone
                        <input name="phone" required />
                      </label>
                      <label>
                        Username
                        <input name="username" required />
                      </label>
                    </>
                  ) : (
                    <label>
                      Identity check reference
                      <input name="reference" required />
                    </label>
                  )}
                </>
              )}
            </>
          )}
          {op === "invite" && (
            <>
              <Roles
                items={[
                  "center",
                  "referral_officer",
                  "coordinator",
                  ...(admin
                    ? ["hospital_admin", "ministry", "super_admin"]
                    : []),
                ]}
                change={change}
              />
              {admin && !["ministry", "super_admin"].includes(role) && (
                <Hospital />
              )}
              <p>
                <MailCheck /> The recipient will set their password and enrol an
                authenticator.
              </p>
            </>
          )}
          {op === "role" && (
            <Roles
              items={[
                "center",
                "referral_officer",
                "coordinator",
                "hospital_admin",
              ]}
            />
          )}
          {["patient", "link", "assessment", "referral"].includes(op) && (
            <>
              <label>
                Local record ID{" "}
                {["assessment", "referral"].includes(op) && (
                  <small>Unassigned IDs {queue.join(", ") || "—"}</small>
                )}
                <input name="record" type="number" required min="1" />
              </label>
              <label>
                {op === "link"
                  ? "Patient username or assisted ID"
                  : "Doctor username"}
                <input required name="username" />
              </label>
            </>
          )}
          {["renew", "license", "affiliation", "link"].includes(op) && (
            <>
              <label>
                Verification evidence reference
                <input name="reference" maxLength={40} required />
              </label>
              {(op === "license" || op === "renew") && (
                <>
                  {!row?.license_number && (
                    <label>
                      Licence number
                      <input required name="license_number" />
                    </label>
                  )}
                  <label>
                    Licence expiry
                    <input type="date" name="until" required />
                  </label>
                </>
              )}
              <label>
                <input type="checkbox" required /> I independently verified the{" "}
                {op === "license" || op === "renew"
                  ? "professional licence"
                  : op === "link"
                    ? "patient identity"
                    : "hospital affiliation"}
                .
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button
            className="btn outline"
            disabled={busy}
            type="button"
            onClick={() => action("")}
          >
            Back
          </button>
          <button className="btn solid" disabled={busy}>
            {busy ? "Saving…" : "Confirm " + labels[op].toLowerCase()}
          </button>
        </form>
      ) : (
        <>
          <div className="identity-actions">
            <button
              type="button"
              className="btn outline small"
              onClick={() => bump((n) => n + 1)}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
            {(admin || local) && button("invite")}
            {local &&
              ["assist", "patient", "link", "assessment", "referral"].map((k) =>
                button(k),
              )}
            {admin &&
              ["users", "history", "audit"].map((view, i) => (
                <button
                  key={view}
                  className={
                    "btn small " + (view === filters.view ? "solid" : "outline")
                  }
                  onClick={() =>
                    update({ view, search: "", state: "", role: "" })
                  }
                >
                  {["Accounts", "Login history", "Audit log"][i]}
                </button>
              ))}
          </div>
          {!logs && (
            <div className="identity-metrics">
              {["total", "pending", "active", "suspended"].map((k) => (
                <button
                  key={k}
                  onClick={() => update({ state: k === "total" ? "" : k })}
                >
                  {k}
                  <strong>{data ? data.summary[k] || 0 : "…"}</strong>
                </button>
              ))}
            </div>
          )}
          <div className="identity-actions">
            <label>
              Search
              <input
                type="search"
                value={filters.search}
                onChange={(e) => update({ search: e.target.value })}
              />
            </label>
            {!logs && (
              <>
                <label>
                  Sort accounts
                  <select
                    value={filters.ordering}
                    onChange={(e) => update({ ordering: e.target.value })}
                  >
                    <option value="-id">Newest first</option>
                    <option value="id">Oldest first</option>
                    <option value="username">Username A–Z</option>
                    <option value="-username">Username Z–A</option>
                  </select>
                </label>
                <label>
                  Status
                  <select
                    value={filters.state}
                    onChange={(e) => update({ state: e.target.value })}
                  >
                    <option value="">All statuses</option>
                    {[
                      "verification",
                      "pending",
                      "invited",
                      "active",
                      "rejected",
                      "suspended",
                      "legacy",
                    ].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Role
                  <select
                    value={filters.role}
                    onChange={(e) => update({ role: e.target.value })}
                  >
                    <option value="">All roles</option>
                    {Object.keys(names)
                      .filter((k) => k !== "facility")
                      .map((k) => (
                        <option key={k} value={k}>
                          {names[k]}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
          </div>
          {error ? (
            <p role="alert" className="error">
              {error}
            </p>
          ) : !data ? (
            <p role="status">Loading records…</p>
          ) : !data.results.length ? (
            <p>No matching records.</p>
          ) : (
            <>
              <div className="identity-table" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {(logs
                        ? ["Time", "Account", "Event", "Target"]
                        : ["User", "Role and hospital", "Status", "Actions"]
                      ).map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.results.map((r) => (
                      <tr key={r.id}>
                        {logs ? (
                          <>
                            <td>{new Date(r.created_at).toLocaleString()}</td>
                            <td>{r.actor__username || "—"}</td>
                            <td>{r.event}</td>
                            <td>{r.target}</td>
                          </>
                        ) : (
                          <>
                            <td>
                              {r.first_name} {r.last_name}
                              <small>
                                {r.username} · #{r.id}
                              </small>
                            </td>
                            <td>
                              {names[r.role]}
                              <small>{r.hospital__name}</small>
                              {r.credentials &&
                                Object.keys(r.credentials).length > 0 && (
                                  <small>
                                    {Object.values(r.credentials).join(" · ")}
                                  </small>
                                )}
                              {r.license_number && (
                                <small>
                                  Licence {r.license_number} {r.license_until}
                                </small>
                              )}
                            </td>
                            <td>
                              {r.state === "legacy" && r.is_active
                                ? "Active · existing"
                                : r.state}
                            </td>
                            <td>
                              {r.id !== session.user.id && (
                                <div className="identity-actions">
                                  {!admin &&
                                    !local &&
                                    r.role === "doctor" &&
                                    r.state === "active" &&
                                    button("renew", r)}
                                  {r.role === "doctor" &&
                                    ["pending", "legacy"].includes(r.state) &&
                                    !admin && (
                                      <>
                                        {local
                                          ? !r.affiliation_reference &&
                                            button("affiliation", r)
                                          : !r.license_reference &&
                                            button("license", r)}
                                        {button("reject", r)}
                                      </>
                                    )}
                                  {admin &&
                                    r.role === "ministry" &&
                                    r.is_active &&
                                    button("support_access", r)}
                                  {(admin || local) &&
                                    r.is_active &&
                                    button("suspend", r)}
                                  {admin &&
                                    r.state === "suspended" &&
                                    button("restore", r)}
                                  {(admin || local) &&
                                    r.state === "invited" &&
                                    button("resend", r)}
                                  {admin &&
                                    r.is_active &&
                                    [
                                      "center",
                                      "referral_officer",
                                      "coordinator",
                                      "hospital_admin",
                                    ].includes(r.role) &&
                                    button("role", r)}
                                </div>
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="identity-actions">
                <button disabled={page === 1} onClick={() => go(page - 1)}>
                  Previous
                </button>{" "}
                Page {page} · {data.count} records{" "}
                <button disabled={!data.next} onClick={() => go(page + 1)}>
                  Next
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
