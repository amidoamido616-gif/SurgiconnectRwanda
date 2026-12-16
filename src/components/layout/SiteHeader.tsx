import { useRef, type ReactNode } from "react";
import { Menu, X, Hospital, UserRound, ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function SiteHeader({
  brand,
  t,
  patient,
  sign,
  logins,
  panel,
  toggle,
  close,
}: {
  brand: ReactNode;
  t: (text: string) => string;
  patient: string;
  sign: string;
  logins: ReactNode;
  panel: string;
  toggle: (key: string) => void;
  close: () => void;
}) {
  const menu = useRef<HTMLButtonElement>(null);
  const login = useRef<HTMLButtonElement>(null);
  const open = panel === "nav";
  const items = [
    ["home", t("Home|Ahabanza|Accueil|Mwanzo")],
    [
      "search",
      t("Find Hospitals|Shaka ibitaro|Trouver un hôpital|Tafuta hospitali"),
    ],
    ["services", t("Surgical Services|Kubaga|Chirurgie|Upasuaji")],
    ["how", t("How It Works|Uko bikora|Fonctionnement|Jinsi inavyofanya kazi")],
    ["faq", t("Patient Resources|Amakuru|Ressources|Maelezo")],
    ["about", t("About Us|Abo turi bo|À propos|Kuhusu sisi")],
    ["contact", t("Contact|Twandikire|Contact|Wasiliana nasi")],
  ];
  return (
    <header
      className="header site-head"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") (open ? menu : login).current?.focus();
      }}
    >
      <div className="wrap site-bar">
        {brand}
        <Button
          ref={menu}
          variant="ghost"
          className="site-toggle"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => toggle("nav")}
        >
          {open ? <X /> : <Menu />}
        </Button>
        <nav id="site-nav" aria-label="Main" data-open={open}>
          {items.map(([id, label]) => (
            <a
              key={id}
              href={id === "search" ? "/hospitals" : "#" + id}
              aria-current={
                (location.hash || "#home") === "#" + id ? "location" : undefined
              }
            >
              {label}
            </a>
          ))}
          <div className="site-portals">
            <Link reloadDocument to="/patient/login">
              <UserRound size={17} />
              {patient}
            </Link>
            <Link reloadDocument to="/hospital/login">
              <Hospital size={17} />
              {t(
                "Hospital Portal|Urubuga rw’ibitaro|Espace hôpital|Akaunti ya hospitali",
              )}
            </Link>
            <Button
              ref={login}
              className="desktop-sign"
              aria-expanded={panel === "login"}
              onClick={() => toggle("login")}
            >
              {sign}
              <ChevronDown size={15} />
            </Button>
            {panel === "login" && logins}
            <Button asChild className="mobile-sign">
              <Link reloadDocument to="/auth/select-role">
                {sign}
              </Link>
            </Button>
          </div>
        </nav>
      </div>
    </header>
  );
}
