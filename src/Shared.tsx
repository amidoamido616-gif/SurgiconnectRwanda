import React, {
  useEffect,
  useState,
  useRef,
  useId,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  CircleHelp,
  X,
  Sun,
  Moon,
  Monitor,
  CheckCircle2,
  TriangleAlert,
  ArrowRight,
  PhoneCall,
  Globe,
  ArrowLeft,
} from "lucide-react";
export const languages = {
  en: "English",
  rw: "Kinyarwanda",
  fr: "Français",
  sw: "Kiswahili",
};
const current = () =>
  Object.keys(languages).includes(localStorage.language)
    ? localStorage.language
    : "en";
function subscribe(fn: () => void) {
  window.addEventListener("locale", fn);
  return () => window.removeEventListener("locale", fn);
}
export function useText() {
  const lang = useSyncExternalStore(subscribe, current, current);
  const ix = Object.keys(languages).indexOf(lang);
  return (s: string) => s.split("|")[ix] || s.split("|")[0];
}
export function Language() {
  const t = useText();
  return (
    <label className="locale">
      <Globe size={17} />
      <select
        aria-label={t("Language|Ururimi|Langue|Lugha")}
        value={current()}
        onChange={(e) => {
          localStorage.language = e.target.value;
          document.documentElement.lang = e.target.value;
          window.dispatchEvent(new Event("locale"));
        }}
      >
        {Object.entries(languages).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
const pref = () => localStorage.appearance || "light";
function theme() {
  document.documentElement.dataset.mode =
    pref() === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : pref();
}
export function Appearance() {
  const t = useText();
  const [mode, set] = useState(pref);
  const Icon = mode === "light" ? Sun : mode === "dark" ? Moon : Monitor;
  return (
    <label className="mode">
      <Icon size={19} />
      <select
        aria-label={t("Appearance|Isura|Apparence|Mwonekano")}
        title={t("Appearance|Isura|Apparence|Mwonekano")}
        value={mode}
        onChange={(e) => {
          localStorage.appearance = e.target.value;
          set(pref());
          theme();
        }}
      >
        {["light", "dark", "system"].map((v, i) => (
          <option key={v} value={v}>
            {
              [
                t("Light|Umucyo|Clair|Mwanga"),
                t("Dark|Umwijima|Sombre|Giza"),
                t("System|Sisitemu|Système|Mfumo"),
              ][i]
            }
          </option>
        ))}
      </select>
    </label>
  );
}
export function Dialog({
  title,
  close,
  children,
  side = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  side?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const before = document.activeElement as HTMLElement;
    d.showModal();
    d.querySelector<HTMLElement>("[data-focus]")?.focus();
    return () => {
      d.close();
      before?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"sheet " + (side ? "drawer" : "")}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section>
        <header>
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close"
            onClick={close}
          >
            <X size={19} />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
export function toast(text: string, bad = false) {
  window.dispatchEvent(new CustomEvent("toast", { detail: { text, bad } }));
}
export function leave() {
  return (
    !document.querySelector('[data-dirty="true"]') ||
    window.confirm("Discard unsaved changes?")
  );
}
export function Counter({ value }: { value: number }) {
  const [n, set] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (
      !window.IntersectionObserver ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      set(value);
      return;
    }
    let frame = 0;
    const observer = new IntersectionObserver((items) => {
      if (!items[0].isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      function tick(at: number) {
        const p = Math.max(0, Math.min((at - start) / 280, 1));
        set(Math.round(value * p));
        if (p < 1) frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    });
    observer.observe(ref.current!);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value]);
  return (
    <span ref={ref}>
      <span aria-hidden>{n.toLocaleString()}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}
export function Failure({ code = "500" }: { code?: string }) {
  const messages: Record<string, string[]> = {
    "403": ["Access denied", "Your current account cannot access this page."],
    "404": [
      "Page not found",
      "Check the address or choose a destination below.",
    ],
    "500": [
      "Something went wrong",
      "The page could not be displayed. Please try again.",
    ],
    "503": [
      "Service unavailable",
      "We could not reach the service. Please try again later.",
    ],
    offline: [
      "You are offline",
      "Check your connection before sending changes.",
    ],
    expired: ["Session expired", "Sign in again to access your workspace."],
    maintenance: [
      "Scheduled maintenance",
      "The service is temporarily paused. Please try again later.",
    ],
  };
  const [heading, description] = messages[code] || messages["500"];
  return (
    <main className="wrap section failure">
      <img width="54" alt="" src="/mark.svg" />
      <p className="kicker">SURGICONNECT RWANDA</p>
      <h1>{heading}</h1>
      <p>{description}</p>
      <div className="actions">
        <a className="btn outline" href="/">
          <ArrowLeft size={17} />
          Home
        </a>
        {code === "403" || code === "expired" ? (
          <a className="btn solid" href="/auth/select-role">
            Sign in
          </a>
        ) : (
          code !== "404" && (
            <button className="btn solid" onClick={() => location.reload()}>
              Retry
            </button>
          )
        )}
        <a className="login" href="/#contact">
          Contact support
        </a>
      </div>
    </main>
  );
}
export class Boundary extends React.Component<{ children: ReactNode }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  render() {
    return this.state.bad ? <Failure /> : this.props.children;
  }
}
export function Utilities() {
  const [help, set] = useState(false),
    [q, query] = useState(""),
    [offline, off] = useState(!navigator.onLine),
    [notice, show] = useState<{ text: string; bad: boolean }>();
  const t = useText();
  useEffect(() => {
    theme();
    document.documentElement.lang = current();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const changed = () => off(!navigator.onLine);
    const alert = (e: Event) => show((e as CustomEvent).detail);
    const before = (e: BeforeUnloadEvent) => {
      if (document.querySelector('[data-dirty="true"]')) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const help = () => set(true);
    window.addEventListener("openhelp", help);
    window.addEventListener("beforeunload", before);
    window.addEventListener("toast", alert);
    window.addEventListener("online", changed);
    window.addEventListener("offline", changed);
    mq.addEventListener("change", theme);
    return () => {
      window.removeEventListener("openhelp", help);
      window.removeEventListener("beforeunload", before);
      window.removeEventListener("toast", alert);
      window.removeEventListener("online", changed);
      window.removeEventListener("offline", changed);
      mq.removeEventListener("change", theme);
    };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => show(undefined), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  const label = t("Help and support|Ubufasha|Centre d’aide|Msaada");
  return (
    <>
      {offline && (
        <div role="alert" className="offline">
          Offline · Changes cannot be submitted. Reconnect before trying again.
        </div>
      )}
      {notice && (
        <div
          className={"toast " + (notice.bad ? "error" : "notice")}
          role={notice.bad ? "alert" : "status"}
        >
          {notice.bad ? <TriangleAlert /> : <CheckCircle2 />}
          {notice.text}
          <button aria-label="Dismiss" onClick={() => show(undefined)}>
            <X size={18} />
          </button>
        </div>
      )}
      <button
        className="float-help"
        aria-label={label}
        title={label}
        onClick={() => set(true)}
      >
        <CircleHelp size={23} />
      </button>
      {help && (
        <Dialog
          side
          title={label}
          close={() => {
            set(false);
            query("");
          }}
        >
          <input
            data-focus
            type="search"
            aria-label="Search help"
            placeholder={t(
              "Search help|Shaka ubufasha|Rechercher|Tafuta msaada",
            )}
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          {[
            [
              t(
                "Track my surgery|Gahunda yanjye|Suivre mon opération|Upasuaji wangu",
              ),
              t(
                "Open Waiting List in the patient portal.|Reba urutonde rw’abategereje.|Consultez la liste d’attente.|Fungua orodha ya kusubiri.",
              ),
            ],
            [
              t(
                "Appointment changes|Guhindura gahunda|Changer de rendez-vous|Badilisha miadi",
              ),
              t(
                "Review your schedule or contact your hospital.|Vugana n’ibitaro.|Contactez votre hôpital.|Wasiliana na hospitali.",
              ),
            ],
            [
              t("Support requests|Ubufasha|Demandes d’aide|Maombi ya msaada"),
              t(
                "Keep your reference for follow-up with support. Do not send medical information.|Bika nomero y’ubusabe bwawe.|Conservez votre référence.|Hifadhi nambari ya ombi lako.",
              ),
            ],
          ]
            .filter((pair) =>
              pair.join(" ").toLowerCase().includes(q.trim().toLowerCase()),
            )
            .map(([a, b]) => (
              <details className="answer" key={a}>
                <summary>{a}</summary>
                <p>{b}</p>
              </details>
            ))}
          <a className="login" href="/#faq" target="_blank" rel="noreferrer">
            FAQ <ArrowRight size={17} />
          </a>
          <a
            className="btn solid"
            href="/#contact"
            target="_blank"
            rel="noreferrer"
          >
            {t(
              "Contact support or send feedback|Twandikire|Contacter l’assistance|Wasiliana nasi",
            )}
          </a>
          <a className="emergency" href="tel:912">
            <PhoneCall size={18} /> {t("Emergency|Ubutabazi|Urgences|Dharura")}{" "}
            912
          </a>
        </Dialog>
      )}
    </>
  );
}
