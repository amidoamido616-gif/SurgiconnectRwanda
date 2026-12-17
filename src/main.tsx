import { Visit } from "./Visit";
import { DirectoryPage, Support } from "./Public";
import React, { useEffect, useState, useMemo, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  PhoneCall,
  ExternalLink,
  CircleHelp,
  Accessibility,
  Globe,
  ChevronDown,
  UserRound,
  Menu,
  X,
  Hospital,
  CalendarCheck,
  ClipboardList,
  MapPin,
  Stethoscope,
  Search,
  Headset,
  Network,
  Building2,
  Navigation,
  Map,
  List,
  ShieldCheck,
  HeartPulse,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "./style.css";
import "./design.css";
import "./suite.css";
import "./styles/navigation.css";
import "./styles/landing.css";
import { BrowserRouter } from "react-router-dom";
import { SiteHeader } from "./components/layout/SiteHeader";
import {
  Appearance,
  useText,
  Utilities,
  Boundary,
  Counter,
  Failure,
  Language,
} from "./Shared";
import {
  Bone,
  Brain,
  Eye,
  Baby,
  Heart,
  Scissors,
  Microscope,
  Ear,
  Flower2,
  ScanFace,
  Wind,
  Dna,
  Scan,
  HandHeart,
  BookOpen,
  NotebookTabs,
  MessagesSquare,
  ShieldPlus,
  ArrowUpRight,
} from "lucide-react";
import { loadHomeDirectory, useSamples } from "./services/homeDirectory";
import { type Directory } from "./api";
const Portal = lazy(() =>
  import("./portal").then((m) => ({ default: m.Portal })),
);
const MapView = lazy(() => import("./Map"));
const areas: Record<string, string> = {
  Kigali: "Gasabo Kicukiro Nyarugenge",
  Eastern: "Bugesera Gatsibo Kayonza Kirehe Ngoma Nyagatare Rwamagana",
  Northern: "Burera Gakenke Gicumbi Musanze Rulindo",
  Southern: "Gisagara Huye Kamonyi Muhanga Nyamagabe Nyanza Nyaruguru Ruhango",
  Western: "Karongi Ngororero Nyabihu Nyamasheke Rubavu Rusizi Rutsiro",
};
const specialties =
  "General Surgery|Orthopedic Surgery|Neurosurgery|Cardiac Surgery|Pediatric Surgery|Obstetric and Gynecological Surgery|Urological Surgery|Ophthalmic Surgery|ENT Surgery|Plastic and Reconstructive Surgery|Oral and Maxillofacial Surgery|Thoracic Surgery|Vascular Surgery|Oncology Surgery|Minimally Invasive Surgery".split(
    "|",
  );
const langs = ["en", "rw", "fr", "sw"];
function Brand() {
  return (
    <a href="/#home" className="brand">
      <img
        className="logo-image"
        src="/mark.svg"
        alt=""
        width="46"
        height="46"
      />
      <span>
        Surgi<span>Connect</span>
        <small>RWANDA</small>
      </span>
    </a>
  );
}
function Landing() {
  const [lang, setLang] = useState(
    Math.max(0, langs.indexOf(localStorage.language)),
  );
  const t = (s: string) => s.split("|")[lang] || s.split("|")[0];
  useEffect(() => {
    localStorage.language = langs[lang];
    document.documentElement.lang = langs[lang];
    return () => {
      document.documentElement.lang = "en";
    };
  }, [lang]);
  const [panel, show] = useState("");
  const [data, set] = useState<Directory | null>();
  const [province, P] = useState(""),
    [district, D] = useState(""),
    [service, S] = useState(""),
    [name, N] = useState("");
  const [map, M] = useState(false),
    [pos, locate] = useState<GeolocationCoordinates>(),
    [denied, deny] = useState(false);
  const load = () => {
    set(undefined);
    loadHomeDirectory()
      .then(set)
      .catch(() => set(null));
  };
  useEffect(() => {
    load();
  }, []);
  const districts = (areas[province] || Object.values(areas).join(" "))
    .split(" ")
    .sort();
  const translated = [
    [],
    "Kubaga rusange|Kubaga amagufwa|Kubaga ubwonko n’imyakura|Kubaga umutima|Kubaga abana|Kubaga mu bijyanye n’ububyaza n’indwara z’abagore|Kubaga inzira z’inkari|Kubaga amaso|Kubaga amatwi, amazuru n’umuhogo|Kubaga no gusana ibice by’umubiri|Kubaga umunwa n’urwasaya|Kubaga mu gituza|Kubaga imiyoboro y’amaraso|Kubaga kanseri|Kubaga hakoreshejwe imyenge mito".split(
      "|",
    ),
    "Chirurgie générale|Chirurgie orthopédique|Neurochirurgie|Chirurgie cardiaque|Chirurgie pédiatrique|Chirurgie gynécologique et obstétricale|Chirurgie urologique|Chirurgie ophtalmologique|Chirurgie ORL|Chirurgie plastique et reconstructrice|Chirurgie orale et maxillo-faciale|Chirurgie thoracique|Chirurgie vasculaire|Chirurgie oncologique|Chirurgie mini-invasive".split(
      "|",
    ),
    "Upasuaji wa jumla|Upasuaji wa mifupa|Upasuaji wa ubongo na neva|Upasuaji wa moyo|Upasuaji wa watoto|Upasuaji wa uzazi na magonjwa ya wanawake|Upasuaji wa njia ya mkojo|Upasuaji wa macho|Upasuaji wa masikio, pua na koo|Upasuaji wa kurekebisha mwili|Upasuaji wa mdomo na taya|Upasuaji wa kifua|Upasuaji wa mishipa ya damu|Upasuaji wa saratani|Upasuaji kupitia matundu madogo".split(
      "|",
    ),
  ];
  const localName = (s: string) =>
    translated[lang][specialties.indexOf(s)] || s;
  const rows = useMemo(() => {
    const list = (data?.hospitals || []).filter(
      (h) =>
        (!province || province === h.province) &&
        (!district || district === h.district) &&
        (!service || h.services.includes(service)) &&
        h.name.toLowerCase().includes(name.trim().toLowerCase()),
    );
    const distance = (h: (typeof list)[number]) =>
      pos
        ? Math.hypot(
            pos.latitude - h.lat,
            (pos.longitude - h.lng) * Math.cos((h.lat * Math.PI) / 180),
          ) * 111
        : 0;
    return list
      .map((h) => ({ ...h, km: distance(h) }))
      .sort((a, b) => a.km - b.km);
  }, [data, province, district, service, name, pos]);
  const find = t(
    "Find a Hospital|Shaka ibitaro|Trouver un hôpital|Tafuta hospitali",
  );
  const track = t(
    "Track My Surgery|Kurikirana ubuvuzi|Suivre mon opération|Fuatilia upasuaji",
  );
  const patient = t(
    "Patient Portal|Urubuga rw’umurwayi|Espace patient|Akaunti ya mgonjwa",
  );
  const help = t("Help & Support|Ubufasha|Aide et assistance|Msaada");
  const ministry = t(
    "Ministry of Health|Minisiteri y’Ubuzima|Ministère de la Santé|Wizara ya Afya",
  );
  const how = t(
    "How It Works|Uko bikora|Fonctionnement|Jinsi inavyofanya kazi",
  );
  const about = t("About Us|Abo turi bo|À propos|Kuhusu sisi");
  const contact = t("Contact Us|Twandikire|Contact|Wasiliana nasi");
  const nav = [
    t("Home|Ahabanza|Accueil|Mwanzo"),
    find,
    t("Surgical Services|Kubaga|Chirurgie|Upasuaji"),
    how,
    t("Patient Resources|Amakuru|Ressources|Maelezo"),
    about,
    contact,
  ];
  const toggle = (s: string) => show(panel === s ? "" : s);
  const sign = t("Sign In|Injira|Connexion|Ingia");
  const logins = (
    <div className="pop">
      <a href="/#login">
        {t(
          "Sign in to existing account|Injira muri konti|Connexion au compte existant|Ingia kwenye akaunti",
        )}
      </a>
      <a href="/#register/patient">
        {t(
          "Create patient account|Kwiyandikisha|Créer un compte patient|Fungua akaunti",
        )}
      </a>
      {[
        patient,
        t("Hospital|Ibitaro|Hôpital|Hospitali"),
        t("Doctor|Muganga|Médecin|Daktari"),
        t("Health Center|Ikigo nderabuzima|Centre de santé|Kituo cha afya"),
        ministry,
        "Referral officer",
        "Super administrator",
        t("Coordinator|Umuhuzabikorwa|Coordinateur|Mratibu"),
      ].map((r, i) => (
        <a
          href={
            [
              "/patient/login",
              "/hospital/login",
              "/doctor/login",
              "/health-center/login",
              "/ministry/login",
              "/referral-officer/login",
              "/super-admin/login",
              "/coordinator/login",
            ][i]
          }
          key={r}
        >
          {r} · {sign}
        </a>
      ))}
    </div>
  );
  const filters = [
    [
      t("Province|Intara|Province|Mkoa"),
      t("All provinces|Intara zose|Toutes les provinces|Mikoa yote"),
      Object.keys(areas),
      province,
      (s: string) => {
        P(s);
        D("");
      },
      MapPin,
    ],
    [
      t("District|Akarere|District|Wilaya"),
      t("All districts|Uturere twose|Tous les districts|Wilaya zote"),
      districts,
      district,
      D,
      Building2,
    ],
    [
      t(
        "Surgical specialty|Ubwoko bwo kubaga|Spécialité chirurgicale|Aina ya upasuaji",
      ),
      t("All specialties|Byose|Toutes les spécialités|Zote"),
      Array.from(
        new Set([
          ...specialties,
          ...(data?.hospitals.flatMap((h) => h.services) || []),
        ]),
      ),
      service,
      S,
      Stethoscope,
    ],
  ] as const;
  const demoLabel = t(
    "Synthetic demo data|Amakuru y’icyitegererezo|Données fictives|Data ya mfano",
  );
  const clear = () => {
    P("");
    D("");
    N("");
    S("");
    locate(undefined);
    deny(false);
  };
  const go = () => {
    location.hash = "hospitals";
    document.getElementById("hospitals")?.focus();
  };
  const [slide, setSlide] = useState(0);
  const steps = [
    {
      title: find,
      icon: MapPin,
      href: "#search",
      hint: t(
        "Search by location or specialty.|Shaka aho biherereye cyangwa serivisi.|Par lieu ou spécialité.|Tafuta kwa eneo au taaluma.",
      ),
      description: t(
        "Find hospitals across Rwanda, explore surgical services and plan your next visit.|Shaka ibitaro mu Rwanda, serivisi zo kubaga kandi utegure urugendo rwawe.|Trouvez un hôpital au Rwanda, découvrez les services chirurgicaux et préparez votre visite.|Tafuta hospitali nchini Rwanda, huduma za upasuaji na upange ziara yako.",
      ),
    },
    {
      title: t(
        "Plan Your Visit|Tegura urugendo rwawe|Préparez votre visite|Panga ziara yako",
      ),
      icon: CalendarCheck,
      href: "#visit",
      hint: t(
        "Prepare for your hospital visit.|Itegure kujya ku bitaro.|Préparez votre rendez-vous.|Jiandae kwenda hospitalini.",
      ),
      description: t(
        "Get ready for your hospital visit with practical guidance on what to bring and how to get there.|Menya ibyo witwaza n’uko ugera ku bitaro.|Découvrez quoi apporter et comment vous rendre à l’hôpital.|Jua utakachobeba na jinsi ya kufika hospitalini.",
      ),
    },
    {
      title: track,
      icon: ClipboardList,
      href: "/patient/waiting-status",
      hint: t(
        "Check your waiting status.|Reba aho ugeze ku rutonde.|Consultez votre statut.|Angalia hali yako.",
      ),
      description: t(
        "Sign in to your patient portal to check your surgery waiting status.|Injira urebe aho ugeze ku rutonde rwo kubagwa.|Connectez-vous pour consulter votre statut sur la liste d’attente.|Ingia ili kuangalia hali yako kwenye orodha ya kusubiri upasuaji.",
      ),
    },
  ];
  const current = steps[slide];
  return (
    <div
      className="landing"
      onKeyDown={(e) => {
        if (e.key === "Escape") show("");
      }}
      onClick={(e) => {
        if (!(e.target as Element).closest("button,select")) show("");
      }}
    >
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="topstrip">
        <div className="wrap strip-inner">
          <a href="tel:912">
            <PhoneCall size={15} />
            {t("Emergency|Ubutabazi|Urgences|Dharura")} <b>912</b>
          </a>
          <a className="wide" href="https://www.moh.gov.rw/">
            {ministry}
            <ExternalLink size={13} />
          </a>
          <a className="wide push" href="#faq">
            <CircleHelp size={15} />
            {help}
          </a>
          <button
            aria-label={t(
              "Accessibility|Korohereza bose|Accessibilité|Ufikivu",
            )}
            onClick={() => toggle("access")}
            aria-expanded={panel === "access"}
          >
            <Accessibility size={17} />
            <span className="wide">
              {t("Accessibility|Korohereza bose|Accessibilité|Ufikivu")}
            </span>
          </button>
          <label>
            <Globe size={15} />
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => setLang(+e.target.value)}
            >
              {["English", "Kinyarwanda", "Français", "Kiswahili"].map(
                (l, i) => (
                  <option key={l} value={i}>
                    {l}
                  </option>
                ),
              )}
            </select>
          </label>
          <Appearance />
          {panel === "access" && (
            <div className="pop">
              <button
                onClick={() => document.documentElement.classList.toggle("big")}
              >
                A+ / A
              </button>
              <button
                onClick={() =>
                  document.documentElement.classList.toggle("contrast")
                }
              >
                {t("Contrast|Amabara|Contraste|Utofauti wa rangi")}
              </button>
            </div>
          )}
        </div>
      </div>
      <SiteHeader
        brand={<Brand />}
        {...{ t, patient, sign, logins, panel, toggle }}
        close={() => show("")}
      />
      <main id="main">
        <section id="home" className="care-banner">
          <img src="/surgical-team.png" alt="" fetchPriority="high" />
          <div className="care-inner">
            <div className="care-copy" aria-live="polite">
              <span className="care-tag">
                <HeartPulse size={16} />
                {t(
                  "Your health, our priority|Ubuzima bwawe ni ingenzi|Votre santé, notre priorité|Afya yako ni kipaumbele",
                )}
              </span>
              <h1>
                {lang === 0 ? (
                  <>
                    {["Surgical", "Hospital", "Surgery"][slide]}{" "}
                    <span aria-hidden="true">✚</span>
                    <br />
                    <strong>{["Care", "Visits", "Updates"][slide]}</strong> For
                    You
                  </>
                ) : slide === 0 ? (
                  t(
                    "|Kubona serivisi zo kubaga byoroshye.|Faciliter l’accès à la chirurgie.|Upatikanaji bora wa huduma za upasuaji.",
                  )
                ) : (
                  current.title
                )}
              </h1>
              <p>{current.description}</p>
              <a className="care-button" href={current.href}>
                <current.icon size={19} />
                {current.title}
              </a>
            </div>
            <div className="care-pages">
              {steps.map(({ title }, i) => (
                <button
                  key={i}
                  aria-label={title}
                  aria-pressed={slide === i}
                  onClick={() => setSlide(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <div className="care-links">
              {steps.map(({ icon: Icon, title, href, hint }) => (
                <a href={href} key={href}>
                  <Icon size={32} strokeWidth={1.45} />
                  <b>{title}</b>
                  <small>{hint}</small>
                </a>
              ))}
            </div>
          </div>
        </section>
        <form
          className="wrap finder"
          id="search"
          onSubmit={(e) => {
            e.preventDefault();
            go();
          }}
        >
          <div className="finder-title">
            <span>
              <Hospital size={21} />
              {t(
                "Search surgical hospitals|Shaka ibitaro|Rechercher un hôpital|Tafuta hospitali",
              )}
            </span>
            {useSamples ? (
              <small>{demoLabel}</small>
            ) : (
              <a href="/hospitals">
                {t("All filters|Amahitamo|Tous les filtres|Vichujio vyote")}
                <ArrowRight size={16} />
              </a>
            )}
          </div>
          {filters.map(([label, all, options, value, change, Icon]) => (
            <label key={label}>
              {label}
              <span>
                <Icon />
                <select value={value} onChange={(e) => change(e.target.value)}>
                  <option value="">{all}</option>
                  {options.map((o) => (
                    <option key={o} value={o}>
                      {localName(o)}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
          ))}
          <label>
            {t(
              "Hospital name|Izina ry’ibitaro|Nom de l’hôpital|Jina la hospitali",
            )}
            <span>
              <Hospital />
              <input
                type="search"
                value={name}
                onChange={(e) => N(e.target.value)}
                placeholder={t(
                  "Enter hospital name|Andika izina|Saisir le nom|Andika jina",
                )}
              />
            </span>
          </label>
          <button className="btn solid">
            <Search size={19} />
            {t("Search Hospitals|Shaka|Rechercher|Tafuta")}
          </button>
        </form>

        <section className="wrap suite-access">
          <h2>
            {t(
              "Access your workspace|Injira aho ukorera|Accédez à votre espace|Ingia kwenye akaunti yako",
            )}
          </h2>
          <Workspaces t={t} />
        </section>
        <Visit lang={lang} />
        <section className="wrap section quick">
          <h2>
            {t(
              "Quick Healthcare Services|Serivisi z’ubuzima|Services rapides|Huduma za haraka",
            )}
          </h2>
          <div className="cards three">
            {[
              Hospital,
              ClipboardList,
              CalendarCheck,
              Network,
              Stethoscope,
              Headset,
            ].map((Icon, i) => (
              <a
                key={i}
                className="card"
                href={
                  "#" +
                  [
                    "search",
                    "patient",
                    "appointments",
                    "referrals",
                    "services",
                    "faq",
                  ][i]
                }
              >
                <span className="tile-icon">
                  <Icon />
                </span>
                <div>
                  <h3>
                    {
                      [
                        lang ? find : "Find a Surgical Hospital",
                        lang ? track : "Track My Surgery Status",
                        t(
                          "Manage My Appointments|Gahunda zanjye|Mes rendez-vous|Miadi yangu",
                        ),
                        t(
                          "Hospital Referral Services|Koherezwa ku bindi bitaro|Orientations|Rufaa",
                        ),
                        lang ? nav[2] : "Explore Surgical Specialties",
                        lang ? help : "Get Patient Support",
                      ][i]
                    }
                  </h3>
                  <p>
                    {t(
                      "Search by location or specialty.|Reba aho ibitaro biri.|Rechercher par lieu.|Tafuta kwa eneo.",
                    ) &&
                      [
                        t(
                          "Search by location or specialty.|Shaka ukurikije aho uri.|Chercher par lieu ou spécialité.|Tafuta kwa eneo au huduma.",
                        ),
                        t(
                          "Check your waiting list status.|Reba aho ugeze ku rutonde.|Consulter la liste d’attente.|Angalia hali ya kusubiri.",
                        ),
                        t(
                          "Review dates and schedule changes.|Reba amatariki yahindutse.|Vérifier les dates et changements.|Angalia tarehe na mabadiliko.",
                        ),
                        t(
                          "Follow your referral to another hospital.|Kurikirana aho woherejwe.|Suivre un transfert.|Fuatilia rufaa yako.",
                        ),
                        t(
                          "Browse types of surgical care.|Reba ubwoko bwo kubaga.|Découvrir les interventions.|Gundua aina za upasuaji.",
                        ),
                        t(
                          "Get answers to common questions.|Reba ibisubizo.|Lire les réponses fréquentes.|Soma majibu ya kawaida.",
                        ),
                      ][i]}
                  </p>
                </div>
                <ArrowRight size={18} />
              </a>
            ))}
          </div>
        </section>
        <section className="soft section" id="hospitals" tabIndex={-1}>
          <div className="wrap">
            <div className="section-title split">
              <h2>
                {useSamples
                  ? demoLabel
                  : t(
                      "Participating hospitals|Ibitaro bifatanyije|Hôpitaux participants|Hospitali zinazoshiriki",
                    )}
              </h2>
              <div className="actions">
                <a
                  href={useSamples ? "#search" : "/hospitals"}
                  className="btn outline small"
                >
                  {find}
                </a>
                <button className="btn outline small" onClick={clear}>
                  {t("Reset|Siba|Effacer|Futa")}
                </button>
                <button
                  className="btn outline small"
                  disabled={!rows.length}
                  onClick={() =>
                    navigator.geolocation
                      ? navigator.geolocation.getCurrentPosition(
                          (p) => {
                            locate(p.coords);
                            deny(false);
                          },
                          () => deny(true),
                          { timeout: 10000 },
                        )
                      : deny(true)
                  }
                >
                  <Navigation size={16} />
                  {t("Near me|Hafi yanjye|À proximité|Karibu nami")}
                </button>
                <button className="btn solid small" onClick={() => M(!map)}>
                  {map ? (
                    <>
                      <List size={16} />
                      {t("List|Urutonde|Liste|Orodha")}
                    </>
                  ) : (
                    <>
                      <Map size={16} />
                      {t("Map|Ikarita|Carte|Ramani")}
                    </>
                  )}
                </button>
              </div>
            </div>
            <p role="status">
              {[province, district, localName(service), name]
                .filter(Boolean)
                .join(" / ")}
            </p>
            {denied && (
              <p role="alert">
                {t(
                  "Location unavailable|Aho uri ntihaboneka|Position indisponible|Eneo halipatikani",
                )}
              </p>
            )}
            {map && (
              <Suspense fallback={<div className="skeleton" />}>
                <MapView
                  rows={rows}
                  select={(s) => {
                    P("");
                    D(s);
                    M(false);
                  }}
                />
              </Suspense>
            )}
            {data === undefined ? (
              <div className="skeleton" />
            ) : !rows.length ? (
              <div className="card" role="status">
                {data === null ? (
                  <>
                    {t(
                      "Hospital directory unavailable.|Urutonde ntiruboneka.|Annuaire indisponible.|Orodha haipatikani.",
                    )}{" "}
                    <button className="login" onClick={load}>
                      {t("Try again|Ongera|Réessayer|Jaribu tena")}
                    </button>
                  </>
                ) : data.hospitals.length ? (
                  t(
                    "No matching hospitals.|Nta bitaro bihuye.|Aucun résultat.|Hakuna matokeo.",
                  )
                ) : (
                  t(
                    "No verified hospitals have been published yet.|Nta bitaro byemejwe biratangazwa.|Aucun hôpital vérifié publié.|Hakuna hospitali iliyothibitishwa iliyochapishwa.",
                  )
                )}
              </div>
            ) : (
              <div className="cards three">
                {rows.map((h) => (
                  <article className="card" key={h.id} id={"facility-" + h.id}>
                    {h.photo && (
                      <img
                        loading="lazy"
                        src={"/facilities/" + h.photo + ".webp"}
                        alt=""
                      />
                    )}
                    {useSamples ? (
                      demoLabel
                    ) : (
                      <>
                        <ShieldCheck />{" "}
                        {t("Verified|Byemejwe|Vérifié|Imethibitishwa")}
                      </>
                    )}{" "}
                    · {h.category}
                    <h3>
                      {useSamples ? (
                        h.name
                      ) : (
                        <a className="login" href={"/hospitals/" + h.slug}>
                          {h.name} <ArrowRight size={16} />
                        </a>
                      )}
                    </h3>
                    <p>
                      {h.district}, {h.province}{" "}
                      {pos && " · " + h.km.toFixed(1) + " km"}
                    </p>
                    <p>{h.services.map(localName).join(", ")}</p>
                    <details>
                      <summary>
                        {t(
                          "View Hospital|Reba ibitaro|Voir l’hôpital|Angalia hospitali",
                        )}
                      </summary>
                      {h.availability}
                    </details>
                    {!useSamples && (
                      <a
                        className="login"
                        href={
                          "https://www.google.com/maps/dir/?api=1&destination=" +
                          h.lat +
                          "," +
                          h.lng
                        }
                      >
                        {t("Get Directions|Inzira|Itinéraire|Maelekezo")}
                      </a>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
        <section className="wrap section" id="services">
          <h2>{nav[2]}</h2>
          <div className="cards three">
            {specialties.map((s, index) => {
              const Icon = [
                Stethoscope,
                Bone,
                Brain,
                HeartPulse,
                Baby,
                Flower2,
                Microscope,
                Eye,
                Ear,
                HandHeart,
                ScanFace,
                Wind,
                Heart,
                Dna,
                Scan,
              ][index];
              return (
                <button
                  className="card"
                  key={s}
                  onClick={() => {
                    clear();
                    S(s);
                    go();
                  }}
                >
                  <Icon size={23} />
                  <span>{localName(s)}</span>
                  <ArrowRight size={17} />
                </button>
              );
            })}
          </div>
        </section>
        <section className="soft section" id="how">
          <div className="wrap about-grid">
            <div>
              <h2>{how}</h2>
              <ol>
                {[
                  t(
                    "Visit a healthcare professional.|Sura muganga.|Consultez un professionnel.|Tembelea mtaalamu.",
                  ),
                  t(
                    "Receive a surgical assessment.|Isuzumishe.|Passez un bilan chirurgical.|Pata tathmini ya upasuaji.",
                  ),
                  t(
                    "Obtain an approved surgery request.|Haboneke uburenganzira bwo kubagwa.|Obtenez une demande approuvée.|Pata idhini ya upasuaji.",
                  ),
                  t(
                    "Join the appropriate waiting list.|Jya ku rutonde rw’abategereje.|Rejoignez la liste d’attente.|Jiunge na orodha ya kusubiri.",
                  ),
                  t(
                    "Receive a confirmed hospital appointment.|Menya itariki yemejwe.|Recevez un rendez-vous confirmé.|Pata miadi iliyothibitishwa.",
                  ),
                  t(
                    "Track preparation and progress.|Kurikirana imyiteguro.|Suivez la préparation.|Fuatilia maandalizi.",
                  ),
                  t(
                    "Receive follow-up care.|Subira kwisuzumisha.|Bénéficiez du suivi.|Pata huduma ya ufuatiliaji.",
                  ),
                ].map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
            <div id="about">
              <h2>{about}</h2>
              <p>
                {t(
                  "SurgiConnect Rwanda is an independent proposal to connect surgical teams and patients. Coordination between hospitals can reduce unnecessary trips and help patients follow referrals, check waiting status and receive appointment updates in one place.|SurgiConnect Rwanda ni umushinga wigenga uhuza abarwayi n’abaganga kugira ngo bakurikirane gahunda zo kubagwa kandi bagabanye ingendo.|Ce projet indépendant relie patients et équipes chirurgicales pour limiter les déplacements et suivre les orientations, l’attente et les rendez-vous.|Mradi huu huru unaunganisha wagonjwa na madaktari ili kupunguza safari na kufuatilia rufaa, hali ya kusubiri na miadi.",
                )}
              </p>
              <a href="/patient/login" className="btn solid">
                {patient}
              </a>
            </div>
          </div>
        </section>
        <section className="wrap section learn" id="learn">
          <h2>{nav[4]}</h2>
          <div className="cards three">
            {[BookOpen, NotebookTabs, MessagesSquare].map((Icon, i) => (
              <article className="card" key={i}>
                <Icon />
                <h3>
                  {
                    [
                      t(
                        "Before your visit|Mbere yo gusura ibitaro|Avant la visite|Kabla ya ziara",
                      ),
                      t(
                        "Check your appointment|Reba gahunda|Consulter le rendez-vous|Angalia miadi",
                      ),
                      t(
                        "Questions for your team|Ibibazo|Questions à poser|Maswali",
                      ),
                    ][i]
                  }
                </h3>
                <p>
                  {
                    [
                      t(
                        "Ask your hospital which documents and referral information to bring.|Baza ibitaro impapuro ukenera.|Demandez quels documents apporter.|Uliza ni nyaraka zipi zinahitajika.",
                      ),
                      t(
                        "Confirm the date, location and time with your care team before travelling.|Banza wemeze itariki n’aho ugomba kujya.|Vérifiez le lieu et la date avant de voyager.|Thibitisha tarehe na mahali kabla ya kusafiri.",
                      ),
                      t(
                        "Ask who to contact if plans change and how to arrange follow-up.|Baza uwo wahamagara.|Demandez qui contacter en cas de changement.|Uliza mtu wa kuwasiliana naye mipango ikibadilika.",
                      ),
                    ][i]
                  }
                </p>
                <a
                  className="login"
                  href={["/hospitals", "/patient/appointments", "#faq"][i]}
                >
                  {[find, patient, help][i]}
                  <ArrowRight size={16} />
                </a>
              </article>
            ))}
          </div>
        </section>
        <section className="wrap section faq" id="faq">
          <h2>
            {t(
              "Frequently asked questions|Ibibazo bikunze kubazwa|Questions fréquentes|Maswali ya kawaida",
            )}
          </h2>
          {[
            [
              t(
                "How do I register?|Niyandikisha nte?|Comment m’inscrire ?|Ninajisajili vipi?",
              ),
              t(
                "Ask your care team to link your account and send you an activation link.|Saba muganga kugufungurira konti.|Demandez un lien d’activation à votre équipe.|Omba kiungo cha kuwezesha akaunti kutoka hospitalini.",
              ),
            ],
            [
              t(
                "How can I track my surgery?|Nakurikirana nte gahunda yo kubagwa?|Comment suivre mon opération ?|Ninafuatiliaje upasuaji?",
              ),
              t(
                "Sign in to the Patient Portal and open Waiting List or Surgery Schedule.|Injira urebe urutonde cyangwa gahunda.|Connectez-vous pour consulter la liste ou le calendrier.|Ingia kuona orodha au ratiba.",
              ),
            ],
            [
              t(
                "Can I choose another hospital?|Nahindura ibitaro?|Puis-je changer d’hôpital ?|Naweza kubadili hospitali?",
              ),
              t(
                "Discuss a referral with your clinician. The receiving team must confirm availability.|Biganireho na muganga wawe.|Discutez du transfert avec votre médecin.|Jadili rufaa na daktari wako.",
              ),
            ],
            [
              t(
                "How are patients prioritized?|Ni nde uhabwa umwanya mbere?|Qui est prioritaire ?|Nani anapewa kipaumbele?",
              ),
              t(
                "The clinical team assigns priority after assessment. Contact your team for an explanation of your status.|Abaganga bagena uwihutirwa nyuma y’isuzuma.|L’équipe médicale fixe la priorité après évaluation.|Madaktari huamua baada ya tathmini.",
              ),
            ],
            [
              t(
                "What happens when surgery is cancelled?|Bigenda bite iyo kubagwa bisubitswe?|Que se passe-t-il après une annulation ?|Nini hutokea upasuaji ukifutwa?",
              ),
              t(
                "Contact the hospital for the next steps. A cancelled booking returns to the waiting list. Declining an earlier offer does not affect priority.|Vugana n’ibitaro. Gusubika gahunda bigusubiza ku rutonde. Kwanga itariki ya mbere ntibihindura uburemere bw’ikibazo cyawe.|Contactez l’hôpital. Après annulation vous revenez sur la liste. Refuser une offre anticipée ne change pas votre priorité.|Wasiliana na hospitali. Utarudi kwenye orodha. Kukataa nafasi ya mapema hakubadili kipaumbele.",
              ),
            ],
            [
              t(
                "How do I change my phone number?|Nahindura nte nimero ya telefoni?|Comment modifier mon téléphone ?|Ninabadilishaje nambari ya simu?",
              ),
              t(
                "Ask your hospital to verify your identity and update your contact details.|Saba ibitaro kugenzura umwirondoro wawe no guhindura nimero.|Demandez à l’hôpital de vérifier votre identité et de modifier vos coordonnées.|Omba hospitali ithibitishe utambulisho wako na kubadili nambari.",
              ),
            ],
            [
              t(
                "How does a referral work?|Koherezwa ku bindi bitaro bikorwa bite?|Comment fonctionne une orientation ?|Rufaa hufanyikaje?",
              ),
              t(
                "Your team submits a request for review by the receiving hospital. Acceptance does not set a surgery date.|Ibitaro byakira bisuzuma ubusabe. Kwemera si ugutanga itariki yo kubagwa.|L’hôpital destinataire examine la demande. L’accord ne fixe pas de date opératoire.|Hospitali inayopokea hutathmini ombi. Kukubaliwa hakupangi tarehe ya upasuaji.",
              ),
            ],
            [
              t(
                "Is my medical information protected?|Amakuru yanjye arinzwe?|Mes données sont-elles protégées ?|Taarifa zangu zinalindwa?",
              ),
              t(
                "Account access is restricted by role. This testing environment is not approved for real medical data.|Uburenganzira butangwa hakurikijwe inshingano. Ntukoreshe amakuru nyakuri hano.|Les accès dépendent du rôle. Ne saisissez aucune donnée médicale réelle ici.|Ufikiaji hutegemea jukumu. Usitumie taarifa halisi za afya hapa.",
              ),
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ChevronDown />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <section className="wrap section soft numbers">
          <h2>
            {t(
              "National statistics|Imibare y’igihugu|Statistiques nationales|Takwimu za kitaifa",
            )}
          </h2>
          {data?.counts.published_at && (
            <time>{String(data.counts.published_at).slice(0, 10)}</time>
          )}
          <div className="cards three">
            {[
              "hospitals",
              "completed",
              "districts",
              "specialties",
              "patients",
              "referrals",
            ].map((k, i) => (
              <div key={k}>
                {
                  t(
                    "Participating hospitals,Completed surgeries,Districts covered,Surgical specialties,Patients supported,Coordinated referrals|Ibitaro,Ababazwe,Uturere,Ubwoko bwo kubaga,Abarwayi,Abimuwe|Hôpitaux,Opérations,Districts,Spécialités,Patients,Orientations|Hospitali,Upasuaji,Wilaya,Utaalamu,Wagonjwa,Rufaa",
                  ).split(",")[i]
                }
                <strong>
                  {typeof data?.counts[k] === "number" ? (
                    <Counter value={Number(data.counts[k])} />
                  ) : (
                    t("Unavailable|Ntibihari|Indisponible|Haipatikani")
                  )}
                </strong>
              </div>
            ))}
          </div>
        </section>
      </main>
      <Support t={t} />
      <footer className="national">
        <div className="wrap foot-grid">
          <div>
            <Brand />
            <p>
              {t(
                "Reducing Waiting Time. Saving Lives.|Kugabanya igihe cyo gutegereza. Kurokora ubuzima.|Réduire l’attente. Sauver des vies.|Kupunguza muda wa kusubiri. Kuokoa maisha.",
              )}
            </p>
          </div>
          <div>
            <h3>{nav[2]}</h3>
            <a href="/hospitals">{find}</a>
            <a href="#services">{nav[2]}</a>
            <a href="#how">{how}</a>
          </div>
          <div>
            <h3>{nav[4]}</h3>
            <a href="#learn">{nav[4]}</a>
            <a href="/patient/login">{patient}</a>
            <a href="#faq">{help}</a>
          </div>
          <div>
            <h3>{about}</h3>
            <a href="#contact">{contact}</a>
            <a href="/auth/select-role">{sign}</a>
            <a href="https://www.moh.gov.rw/">
              {ministry} <ExternalLink size={14} />
            </a>
          </div>
        </div>
        <div className="wrap policies">
          <details>
            <summary>Privacy notice</summary>
            <p>
              Language preference is stored on this device. Location is optional
              and used locally. Directions open Google Maps. Support submissions
              are stored in the platform database. Do not submit clinical
              records here.
            </p>
          </details>
          <details>
            <summary>Terms of use</summary>
            <p>
              This is an independent development environment for authorized
              testing. Use fictional data only. It does not provide emergency
              assistance or clinical advice.
            </p>
          </details>
          <details>
            <summary>Accessibility</summary>
            <p>
              Use text size and contrast controls above. A list is available as
              an alternative to the map. Report barriers through the support
              form.
            </p>
          </details>
        </div>
        <div className="wrap footer-main">
          <span>© {new Date().getFullYear()} SurgiConnect Rwanda</span>
          <a href="#faq">{help}</a>
          <a href="https://www.moh.gov.rw/contact">
            {ministry} · {contact}
          </a>
          <a href="tel:912">912</a>
        </div>
      </footer>
    </div>
  );
}

function Workspaces({
  t = (s: string) => s.split("|")[0],
}: {
  t?: (s: string) => string;
}) {
  const links = [
    ["patient", UserRound, "Patient|Umurwayi|Patient|Mgonjwa"],
    ["hospital", Hospital, "Hospital|Ibitaro|Hôpital|Hospitali"],
    ["doctor", Stethoscope, "Doctor|Muganga|Médecin|Daktari"],
    [
      "health-center",
      Building2,
      "Health center|Ikigo nderabuzima|Centre de santé|Kituo cha afya",
    ],
    ["referral-officer", ClipboardList, "Referral officer"],
    ["super-admin", ShieldCheck, "Super administrator"],
    ["coordinator", Network, "Coordinator|Umuhuzabikorwa|Coordinateur|Mratibu"],
    [
      "ministry",
      ShieldCheck,
      "Ministry of Health|Minisiteri y’Ubuzima|Ministère de la Santé|Wizara ya Afya",
    ],
  ] as const;
  return (
    <nav
      className="suite-links"
      aria-label={t("Workspaces|Aho gukorera|Espaces|Sehemu za kazi")}
    >
      {links.map(([route, Icon, label]) => (
        <a key={route} href={"/" + route + "/login"}>
          <i>
            <Icon size={23} />
          </i>
          <span>{t(label)}</span>
          <ArrowRight size={15} />
        </a>
      ))}
    </nav>
  );
}

function App() {
  const tr = useText();
  const path = location.pathname;
  const role = path.split("/")[1];
  const entry: Record<string, string> = {
    patient: "#patient",
    hospital: "#login/hospital",
    doctor: "#login/doctor",
    "health-center": "#login/center",
    "super-admin": "#login/super_admin",
    "referral-officer": "#login/referral_officer",
    coordinator: "#login/coordinator",
    ministry: "#login/ministry",
  };
  const [hash, H] = useState(
    location.hash ||
      entry[role] ||
      (path === "/auth/forgot-password" ? "#forgot" : ""),
  );
  useEffect(() => {
    const change = () => {
      if (
        document.querySelector('[data-dirty="true"]') &&
        (portal ||
          /^#(login|patient|appointments|referrals)/.test(location.hash)) &&
        !window.confirm("Discard unsaved changes?")
      ) {
        history.replaceState(
          history.state,
          "",
          location.pathname + location.search + hash,
        );
        return;
      }
      H(location.hash || entry[role] || "");
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [hash, role]);
  const portal =
    /^#(register|verify|forgot|login|reset|patient|referrals|appointments|workspace)(\/|$)/.test(
      hash,
    );
  useEffect(() => {
    if (portal || !hash || hash === "#home") window.scrollTo(0, 0);
    else
      requestAnimationFrame(() =>
        document.getElementById(hash.slice(1))?.scrollIntoView(),
      );
  }, [hash, portal]);
  const failures: Record<string, string> = {
    "/403": "403",
    "/auth/access-denied": "403",
    "/500": "500",
    "/503": "503",
    "/maintenance": "maintenance",
    "/offline": "offline",
    "/session-expired": "expired",
  };
  useEffect(() => {
    document.title =
      (role === "hospitals"
        ? "Hospital directory"
        : portal
          ? "Sign in"
          : path === "/auth/select-role"
            ? "Choose your workspace"
            : "Surgical care") + " · SurgiConnect Rwanda";
  }, [path, portal, role]);
  if (failures[path]) return <Failure code={failures[path]} />;
  if (
    path !== "/" &&
    !Object.hasOwn(entry, role) &&
    !["/auth/forgot-password", "/auth/select-role"].includes(path) &&
    role !== "hospitals"
  )
    return <Failure code="404" />;
  if (path === "/auth/select-role")
    return (
      <main className="wrap section directory">
        <Brand />
        <div className="preferences">
          <a className="login" href="/">
            ← Home
          </a>
          <Language />
          <Appearance />
        </div>
        <h1>
          {tr(
            "Choose your workspace|Hitamo aho ukorera|Choisissez votre espace|Chagua sehemu yako ya kazi",
          )}
        </h1>
        <p>
          {tr(
            "Continue with the account assigned to you by your institution.|Koresha konti wahawe n’ikigo cyawe.|Utilisez le compte fourni par votre établissement.|Tumia akaunti uliyopewa na taasisi yako.",
          )}
        </p>
        <Workspaces t={tr} />
      </main>
    );
  if (role === "hospitals") return <DirectoryPage brand={<Brand />} />;
  return portal ? (
    <Suspense fallback={<div className="skeleton" />}>
      <Portal mode={hash} brand={<Brand />} />
    </Suspense>
  ) : (
    <Landing />
  );
}
export const root = createRoot(document.getElementById("root")!);
root.render(
  <BrowserRouter>
    <Boundary>
      <App />
      <Utilities />
    </Boundary>
  </BrowserRouter>,
);
