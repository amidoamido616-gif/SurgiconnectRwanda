import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { request, type Session } from "./api";
import { useText } from "./Shared";
import "./journey.css";

const levels = ["province", "district", "sector", "cell", "village"];
const labels = [
  "Province|Intara|Province",
  "District|Akarere|District",
  "Sector|Umurenge|Secteur",
  "Cell|Akagari|Cellule",
  "Village|Umudugudu|Village",
];
function LocationFields() {
  const t = useText();
  const [path, set] = useState<string[]>([]),
    [lists, options] = useState<string[][]>([]),
    [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    if (path.length === 5) return;
    fail("");
    request<string[]>(
      "locations/?" + new URLSearchParams(path.map((v, i) => [levels[i], v])),
    )
      .then((list) => {
        if (live) options((prev) => [...prev.slice(0, path.length), list]);
      })
      .catch(() => {
        if (live)
          fail(
            t(
              "Address options could not load. Please retry.|Guhitamo aho utuye ntibishobotse. Ongera ugerageze.|Impossible de charger les adresses. Réessayez.",
            ),
          );
      });
    return () => {
      live = false;
    };
  }, [path]);
  return (
    <>
      {levels.map((key, i) => (
        <label key={key}>
          {t(labels[i])}
          <select
            required
            name={key}
            value={path[i] || ""}
            disabled={!lists[i]}
            onChange={(e) => {
              options(lists.slice(0, i + 1));
              set([
                ...path.slice(0, i),
                ...(e.target.value ? [e.target.value] : []),
              ]);
            }}
          >
            <option value="">
              {lists[i]
                ? t("Select|Hitamo|Choisir")
                : i === path.length
                  ? error
                    ? t("Unavailable|Ntibishoboka|Indisponible")
                    : t("Loading…|Tegereza…|Chargement…")
                  : t(
                      "Select the previous field first|Banza uhitemo ahabanza|Sélectionnez le champ précédent",
                    )}
            </option>
            {lists[i]?.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      ))}
      <small>
        NISR boundaries · 2006 edition. Ask hospital staff if your current
        address is missing.
      </small>
      {error && (
        <p role="alert">
          {error}
          <button type="button" onClick={() => set([...path])}>
            Retry
          </button>
        </p>
      )}
    </>
  );
}

export function PatientSignup({
  brand,
  demo = false,
  logged,
}: {
  brand: ReactNode;
  demo?: boolean;
  logged: (s: Session) => void;
}) {
  const t = useText();
  const steps = [
    "Personal details|Amakuru yawe|Identité",
    "Contact & address|Aho utuye|Coordonnées",
    "Insurance & contact|Ubwishingizi|Assurance",
    "Account security|Umutekano|Sécurité",
    "Verification|Kwemeza|Vérification",
  ].map(t);
  const [retryPassword, retry] = useState(false);
  const [step, next] = useState(0),
    [channel, via] = useState("email"),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [show, reveal] = useState(false),
    [password, change] = useState(""),
    [challenge, set] = useState(""),
    [hospitals, list] = useState<{ id: number; name: string }[]>([]),
    [id, success] = useState(""),
    [kind, choose] = useState("National ID"),
    [insurance, cover] = useState("");
  useEffect(() => {
    request<{ id: number; name: string }[]>("auth/facilities/")
      .then(list)
      .catch((e) => fail(e.message));
  }, []);
  const quickSignup = demo && channel === "sms";
  const visibleSteps = quickSignup && step < 4 ? steps.slice(0, 4) : steps;
  const input = (
    name: string,
    label: string,
    type = "text",
    required = true,
  ) => (
    <label>
      {t(label)}
      <input
        required={required}
        type={type}
        name={name}
        maxLength={240}
        max={
          type === "date" ? new Date().toISOString().slice(0, 10) : undefined
        }
      />
    </label>
  );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    fail("");
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (
      step === 0 &&
      kind === "National ID" &&
      !/^[0-9]{16}$/.test(String(body.identification))
    )
      return fail("Enter a 16-digit national ID.");
    if (step === 1 && levels.some((k) => !body[k]))
      return fail("Complete the address first.");
    if (step < 3) {
      next(step + 1);
      return;
    }
    if ((retryPassword ? body.retryConfirm : body.confirm) !== password)
      return fail("Passwords must match.");
    wait(true);
    try {
      const { password: unused, confirm, photo, code, ...details } = body;
      let result: { patient_code: string };
      if (step === 3) {
        const signup = await request<
          { challenge: string } | { patient_code: string }
        >("auth/register/", undefined, "POST", {
          ...details,
          intake: "full",
          role: "patient",
          ...(quickSignup ? { training_signup: true, password } : {}),
        });
        if ("challenge" in signup) {
          set(signup.challenge);
          next(4);
          return;
        }
        result = signup;
      } else
        result = await request<{ patient_code: string }>(
          "auth/verify/",
          undefined,
          "POST",
          { challenge, password, code },
        );
      success(result.patient_code);
      const session = await request<Session>("auth/login/", undefined, "POST", {
        username: body.username,
        password,
        workspace: "patient",
      });
      if (photo instanceof File && photo.size) {
        try {
          const bytes = new Uint8Array(await photo.arrayBuffer());
          let binary = "";
          for (const byte of bytes) binary += String.fromCharCode(byte);
          session.user = await request<Session["user"]>(
            "auth/picture/",
            session.access,
            "POST",
            { image: btoa(binary) },
          );
        } catch {
          fail("Upload your photo later in Profile.");
        }
      }
      setTimeout(() => logged(session), 1800);
    } catch (e) {
      if (step === 4) retry(true);
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const score =
    Number(password.length >= 8) +
    Number(password.length >= 12) +
    Number(/[0-9]/.test(password)) +
    Number(/[^A-Za-z0-9]/.test(password));
  return (
    <main className="wrap sc-signup sc-care">
      {brand}
      <nav>
        <a href="/patient/login">
          <ArrowLeft size={16} /> {t("Already registered? Sign in|Subira inyuma|Connexion")}
        </a>{" "}
        / {t("Patient registration|Kwiyandikisha|Inscription")}
      </nav>
      {demo && (
        <p role="note">
          Training only. Use fictional information. Select SMS to create a local
          training account without a code.
        </p>
      )}
      {id ? (
        <section role="status">
          <CheckCircle2 />
          <h1>Registration complete</h1>
          <p>Your SurgiConnect patient ID</p>
          <strong>{id}</strong>
          <p>{error || "Opening your dashboard…"}</p>
          <a href="/patient/login">Sign in</a>
        </section>
      ) : (
        <section>
          <small>
            {t("Step|Intambwe|Étape")} {step + 1} / {visibleSteps.length}
          </small>
          <h1>{steps[step]}</h1>
          <progress
            max={visibleSteps.length}
            value={step + 1}
            aria-label="Registration progress"
          />
          <ol className="signup-steps">
            {visibleSteps.map((s, i) => (
              <li key={s} aria-current={i === step ? "step" : undefined}>
                {i + 1}. {s}
              </li>
            ))}
          </ol>
          <form className="identity-grid" onSubmit={submit}>
            <fieldset hidden={step !== 0} disabled={false}>
              <legend>{steps[0]}</legend>
              {input("first_name", "First name|Izina|Prénom")}
              {input("last_name", "Last name|Izina ry’umuryango|Nom")}
              <label>
                {t("Gender|Igitsina|Genre")}
                <select name="gender" required>
                  <option value="">Select</option>
                  <option>Female</option>
                  <option>Male</option>
                  <option>Other</option>
                  <option>Prefer not to say</option>
                </select>
              </label>
              {input(
                "birth",
                "Date of birth|Itariki y’amavuko|Date de naissance",
                "date",
              )}
              <label>
                Identification type
                <select name="id_type" onChange={(e) => choose(e.target.value)}>
                  <option>National ID</option>
                  <option>Passport</option>
                  <option>Alternative ID</option>
                </select>
              </label>
              {input(
                "identification",
                "Identification number|Inomero y’irangamuntu|Numéro d’identité",
              )}
              <label>
                Profile picture (optional, up to 1 MB)
                <input
                  name="photo"
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={(e) =>
                    e.target.setCustomValidity(
                      (e.target.files?.[0]?.size || 0) > 1000000
                        ? "Choose a smaller image."
                        : "",
                    )
                  }
                />
              </label>
            </fieldset>
            <fieldset hidden={step !== 1} disabled={step < 1}>
              <legend>{steps[1]}</legend>
              {input("phone", "Phone number|Telefoni|Téléphone", "tel")}
              <label>
                Verification method
                <select
                  name="channel"
                  value={channel}
                  onChange={(e) => via(e.target.value)}
                >
                  <option value="email">Email</option>
                  <option value="sms">
                    {demo ? "SMS (no code in local training)" : "SMS"}
                  </option>
                </select>
              </label>
              {input(
                "email",
                channel === "email" ? "Email" : "Email (optional)",
                "email",
                channel === "email",
              )}
              <LocationFields />
              {input("address", "Detailed address (optional)", "text", false)}
              <label>
                Hospital
                <select name="hospital" required>
                  <option value="">Choose a hospital</option>
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
            <fieldset hidden={step !== 2} disabled={step < 2}>
              <legend>{steps[2]}</legend>
              <label>
                Insurance provider (enter Uninsured if none)
                <input
                  name="insurance"
                  required
                  onChange={(e) => cover(e.target.value)}
                />
              </label>
              {input(
                "membership",
                "Membership number",
                "text",
                insurance !== "Uninsured",
              )}
              {input(
                "emergency_name",
                "Emergency contact name|Uwo wahamagara|Contact d’urgence",
              )}
              {input("emergency_phone", "Emergency phone", "tel")}
              {input("relationship", "Relationship|Isano|Lien")}
            </fieldset>
            <fieldset hidden={step !== 3} disabled={step < 3}>
              <legend>{steps[3]}</legend>
              {input("username", "Username|Izina ry’ukoresha|Identifiant")}
              <label>
                {t("Password|Ijambobanga|Mot de passe")}
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={256}
                  required
                  value={password}
                  onChange={(e) => change(e.target.value)}
                />
                <meter value={score} max="4" aria-label="Password strength" />
              </label>
              {input(
                "confirm",
                "Confirm password|Emeza ijambobanga|Confirmer le mot de passe",
                show ? "text" : "password",
              )}
              <button type="button" onClick={() => reveal(!show)}>
                {show ? "Hide" : "Show"} passwords
              </button>
              <details>
                <summary>Terms and conditions · draft</summary>Use your own
                information and protect your credentials. Registration does not
                confirm clinical eligibility. This training deployment accepts
                fictional information only.
              </details>
              <details>
                <summary>Privacy notice · draft</summary>Contact information
                supports verification and care coordination. Hospital staff must
                verify identity separately before linking records. Optional
                location stays in your browser. Contact support for corrections
                or privacy requests.
              </details>
              <label>
                <input type="checkbox" name="terms" required /> I agree to the
                terms
              </label>
              <label>
                <input type="checkbox" name="privacy" required /> I have read
                the privacy notice
              </label>
            </fieldset>
            {step === 4 && (
              <>
                <p>
                  <ShieldCheck />{" "}
                  {demo ? (
                    <>
                      Training mode saves codes on this computer. Press Windows
                      + R, enter <code>%TEMP%\surgiconnect-training-mail</code>{" "}
                      and open the newest {channel === "sms" ? ".sms" : ".log"}{" "}
                      file in Notepad.
                    </>
                  ) : (
                    <>
                      Check your original{" "}
                      {channel === "sms" ? "phone" : "email"} for the
                      verification code.
                    </>
                  )}{" "}
                  Enter the six-digit code within 10 minutes of delivery.
                </p>
                <label>
                  Verification code
                  <input
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    name="code"
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    wait(true);
                    try {
                      set(
                        (
                          await request<{ challenge: string }>(
                            "auth/verify/",
                            undefined,
                            "POST",
                            { challenge, resend: true },
                          )
                        ).challenge,
                      );
                      fail("");
                    } catch (e) {
                      fail((e as Error).message);
                    } finally {
                      wait(false);
                    }
                  }}
                >
                  Resend code
                </button>
                {retryPassword && (
                  <>
                    <label>
                      Password
                      <input
                        required
                        type="password"
                        value={password}
                        onChange={(e) => change(e.target.value)}
                      />
                    </label>
                    <label>
                      Confirm password
                      <input type="password" name="retryConfirm" required />
                    </label>
                  </>
                )}
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
                {step === 3 && (
                  <>
                    {" "}
                    <a href="/#patient">Sign in</a> ·{" "}
                    <a href="/#forgot">Forgot password?</a>
                  </>
                )}
              </p>
            )}
            {step > 0 && step < 4 && (
              <button
                className="btn outline"
                type="button"
                onClick={() => {
                  next(step - 1);
                  fail("");
                }}
              >
                <ArrowLeft size={16} /> {t("Back|Subira inyuma|Retour")}
              </button>
            )}
            <button className="btn solid" disabled={busy}>
              {busy
                ? "Please wait…"
                : step === 4
                  ? "Verify and sign in"
                  : step === 3
                    ? quickSignup
                      ? "Create training account"
                      : "Send verification code"
                    : t("Continue|Komeza|Continuer")}
              <ArrowRight size={16} />
            </button>
          </form>
        </section>
      )}
    </main>
  );
}
