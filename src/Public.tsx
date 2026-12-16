import { Dialog, Appearance, Language, useText, toast } from "./Shared";
import { SlidersHorizontal, X } from "lucide-react";
import { useEffect, useState, lazy, Suspense, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  MapPin,
  ShieldCheck,
  Search,
  Navigation,
  Hospital,
  Grid2X2,
  List,
  Map,
} from "lucide-react";
import { request, type Directory, type Facility } from "./api";
const MapView = lazy(() => import("./Map"));
function FilterBox({
  drawer,
  close,
  total,
  children,
}: {
  drawer: boolean;
  close: () => void;
  total: number;
  children: ReactNode;
}) {
  const fields = <div className="card directory-filters">{children}</div>;
  return drawer ? (
    <Dialog side title="Hospital filters" close={close}>
      {fields}
      <button className="btn solid" onClick={close}>
        View results ({total})
      </button>
    </Dialog>
  ) : (
    fields
  );
}
export function DirectoryPage({ brand }: { brand: ReactNode }) {
  const [data, set] = useState<Directory>(),
    [error, fail] = useState(false);
  const t = useText();
  const [saved] = useState(() =>
    location.pathname === "/hospitals" ? history.state?.directory || {} : {},
  );
  const [sort, order] = useState<string>(saved.sort || "name"),
    [drawer, toggle] = useState(false);
  const [q, query] = useState<string>(saved.q || ""),
    [filter, change] = useState<Record<string, string>>(saved.filter || {}),
    [page, go] = useState<number>(saved.page || 1),
    [view, show] = useState<string>(saved.view || "Grid");
  const [position, locate] = useState<GeolocationCoordinates>(),
    [notice, message] = useState("");
  useEffect(() => {
    request<Directory>("public/")
      .then(set)
      .catch(() => fail(true));
  }, []);
  const slug = decodeURI(location.pathname.split("/")[2] || "");
  useEffect(() => {
    if (slug) return;
    const remember = () =>
      history.replaceState(
        {
          ...history.state,
          directory: { q, filter, page, view, sort, y: window.scrollY },
        },
        "",
      );
    remember();
    window.addEventListener("pagehide", remember);
    return () => window.removeEventListener("pagehide", remember);
  }, [slug, q, filter, page, view, sort]);
  useEffect(() => {
    if (data && saved.y && !slug)
      requestAnimationFrame(() =>
        window.scrollTo({ top: saved.y, behavior: "instant" }),
      );
  }, [data]);
  const list = data?.hospitals || [];
  const compare = t(
    "Compare hospitals|Gereranya ibitaro|Comparer les hôpitaux|Linganisha hospitali",
  );
  const [pair, selectPair] = useState<Facility[]>([]);
  const [reviewing, review] = useState(false);
  const fields = [
    "province",
    "district",
    "sector",
    "category",
    "services",
    "availability",
    "insurance",
    "accessibility",
  ] as const;
  const filtered = list.filter(
    (h) =>
      h.name.toLowerCase().includes(q.trim().toLowerCase()) &&
      fields.every((k) => !filter[k] || [h[k]].flat().includes(filter[k])),
  );
  const distance = (h: Facility) =>
    position
      ? 111 *
        Math.hypot(
          position.latitude - h.lat,
          (position.longitude - h.lng) *
            Math.cos((position.latitude * Math.PI) / 180),
        )
      : 0;
  filtered.sort((a, b) =>
    position
      ? distance(a) - distance(b)
      : sort === "date"
        ? b.verified.localeCompare(a.verified)
        : sort === "district"
          ? a.district.localeCompare(b.district)
          : a.name.localeCompare(b.name),
  );
  const selected = list.find((h) => h.slug === slug);
  const rows = slug
    ? selected
      ? [selected]
      : []
    : view === "Map"
      ? filtered
      : filtered.slice((page - 1) * 9, page * 9);
  const setDistrict = (district: string) => {
    query("");
    change({ district });
    go(1);
    show("List");
  };
  return (
    <>
      <header className="header directory-head">
        <div className="wrap nav">
          {brand}
          <a
            href={slug ? "/hospitals" : "/"}
            onClick={(e) => {
              if (
                slug &&
                document.referrer === location.origin + "/hospitals" &&
                history.length > 1
              ) {
                e.preventDefault();
                history.back();
              }
            }}
            className="login"
          >
            <ArrowLeft size={17} />
            {slug
              ? t(
                  "Back to hospitals|Subira ku bitaro|Retour aux hôpitaux|Rudi hospitalini",
                )
              : t("Home|Ahabanza|Accueil|Mwanzo")}
          </a>
          <Language />
          <Appearance />
          <a className="btn solid" href="/patient/login">
            Patient portal
          </a>
        </div>
      </header>
      <main className="wrap section directory">
        <div className="crumb">
          <a href="/">Home</a> / <a href="/hospitals">Hospitals</a>
          {slug && " / Profile"}
        </div>
        <h1>
          {slug
            ? selected?.name || "Hospital profile"
            : t(
                "Find a surgical hospital|Shaka ibitaro|Trouver un hôpital|Tafuta hospitali",
              )}
        </h1>
        <p>
          Distance is approximate. Service listings do not confirm clinical
          suitability or reserve an appointment.
        </p>
        {!slug && (
          <>
            <button
              className="btn outline filter-toggle"
              onClick={() => toggle(true)}
            >
              <SlidersHorizontal size={16} />{" "}
              {t(
                "Search and filters|Shakisha|Rechercher et filtrer|Tafuta na chuja",
              )}
            </button>
            <FilterBox
              drawer={drawer}
              close={() => toggle(false)}
              total={filtered.length}
            >
              <label>
                {t(
                  "Hospital name|Izina ry’ibitaro|Nom de l’hôpital|Jina la hospitali",
                )}
                <input
                  type="search"
                  placeholder={t(
                    "Search by name|Shaka izina|Rechercher par nom|Tafuta kwa jina",
                  )}
                  value={q}
                  onChange={(e) => {
                    query(e.target.value);
                    go(1);
                  }}
                />
              </label>
              {fields.map((k) => (
                <label key={k}>
                  {t(
                    {
                      province: "Province|Intara|Province|Mkoa",
                      district: "District|Akarere|District|Wilaya",
                      sector: "Sector|Umurenge|Secteur|Sekta",
                      category: "Category|Icyiciro|Catégorie|Aina",
                      services:
                        "Surgical specialty|Ubwoko bwo kubaga|Spécialité|Utaalamu",
                      availability:
                        "Availability|Kuboneka|Disponibilité|Upatikanaji",
                      insurance: "Insurance|Ubwishingizi|Assurance|Bima",
                      accessibility:
                        "Accessibility|Korohereza bose|Accessibilité|Ufikivu",
                    }[k],
                  )}
                  <select
                    value={filter[k] || ""}
                    onChange={(e) => {
                      change({ ...filter, [k]: e.target.value });
                      go(1);
                    }}
                  >
                    <option value="">{t("All|Byose|Tous|Zote")}</option>
                    {Array.from(new Set(list.flatMap((h) => h[k])))
                      .filter(Boolean)
                      .sort()
                      .map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                  </select>
                </label>
              ))}
              <button
                className="btn outline"
                onClick={() => {
                  change({});
                  query("");
                  go(1);
                  locate(undefined);
                  message("");
                }}
              >
                {t("Clear filters|Siba|Effacer|Futa")}
              </button>
            </FilterBox>
            <div className="chips">
              {Object.entries({ ...filter, name: q })
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <button
                    key={k}
                    aria-label={"Remove " + k + " " + v}
                    onClick={() => {
                      if (k === "name") query("");
                      else change({ ...filter, [k]: "" });
                      go(1);
                    }}
                  >
                    {v}
                    <X size={14} />
                  </button>
                ))}
            </div>
            <div className="directory-tools">
              <strong role="status">
                {data
                  ? filtered.length +
                    " " +
                    t(
                      "verified hospitals|ibitaro byemejwe|hôpitaux vérifiés|hospitali zilizothibitishwa",
                    )
                  : ""}
              </strong>
              <select
                aria-label="Sort hospitals"
                value={position ? "distance" : sort}
                onChange={(e) => {
                  order(e.target.value);
                  locate(undefined);
                  message("");
                  go(1);
                }}
              >
                {position && <option value="distance">Distance</option>}
                <option value="name">Name A–Z</option>
                <option value="date">Recently verified</option>
                <option value="district">District</option>
              </select>
            </div>
            <div className="actions">
              {[Grid2X2, List, Map].map((Icon, i) => {
                const label = ["Grid", "List", "Map"][i];
                return (
                  <button
                    key={label}
                    aria-pressed={view === label}
                    className={
                      "btn small " + (view === label ? "solid" : "outline")
                    }
                    onClick={() => show(label)}
                  >
                    <Icon size={16} />
                    {label}
                  </button>
                );
              })}
              <button
                className="btn small outline"
                onClick={() =>
                  navigator.geolocation
                    ? navigator.geolocation.getCurrentPosition(
                        (p) => {
                          locate(p.coords);
                          message("Sorted by approximate distance");
                          go(1);
                        },
                        () =>
                          message(
                            "Location unavailable. Use the district filter.",
                          ),
                        { timeout: 10000 },
                      )
                    : message("Location unavailable")
                }
              >
                <Navigation size={16} />
                Near me
              </button>
            </div>
            <p role="status">{notice}</p>﻿
            {pair.length > 0 && (
              <div className="compare-actions">
                <strong aria-live="polite">
                  {pair.length}/2 · {pair.map((h) => h.name).join(" / ")}
                </strong>
                <button
                  className="btn solid small"
                  disabled={pair.length !== 2}
                  onClick={() => review(true)}
                >
                  {compare}
                </button>
                <button className="login" onClick={() => selectPair([])}>
                  {t("Clear|Siba|Effacer|Futa")}
                </button>
              </div>
            )}
            {reviewing && (
              <Dialog title={compare} close={() => review(false)}>
                <div className="compare-row">
                  {pair.map((h) => (
                    <a
                      key={h.id}
                      className="login"
                      href={"/hospitals/" + h.slug}
                    >
                      {h.name}
                    </a>
                  ))}
                </div>
                {(
                  [
                    ["district", "District|Akarere|District|Wilaya"],
                    ["services", "Specialties|Serivisi|Spécialités|Huduma"],
                    ["hours", "Hours|Amasaha|Horaires|Saa"],
                    [
                      "referral",
                      "Referral requirements|Ibisabwa ku boherejwe|Conditions d’orientation|Masharti ya rufaa",
                    ],
                    ["insurance", "Insurance|Ubwishingizi|Assurance|Bima"],
                    [
                      "accessibility",
                      "Accessibility|Uburyo bwo korohereza abafite ubumuga|Accessibilité|Ufikivu",
                    ],
                    ["phone", "Phone|Telefoni|Téléphone|Simu"],
                  ] as const
                ).map(([key, label]) => (
                  <div className="compare-row" key={key}>
                    <b>{t(label)}</b>
                    {pair.map((h) => (
                      <span key={h.id}>
                        {[h[key]].flat().join(", ") ||
                          t(
                            "Not published|Nta makuru|Non publié|Haijachapishwa",
                          )}
                      </span>
                    ))}
                  </div>
                ))}
              </Dialog>
            )}
          </>
        )}
        {!data && !error ? (
          <div className="skeleton" />
        ) : error ? (
          <p role="alert">
            Directory unavailable.{" "}
            <button onClick={() => location.reload()}>Retry</button>
          </p>
        ) : (
          <>
            {(view === "Map" || selected) && (
              <Suspense fallback={<div className="skeleton" />}>
                <MapView
                  rows={rows}
                  select={selected ? () => {} : setDistrict}
                />
              </Suspense>
            )}
            {!rows.length && (
              <div className="card empty">
                <Hospital />
                <h2>
                  {slug
                    ? "Profile unavailable"
                    : !list.length
                      ? "No verified listings published yet"
                      : "No matching hospitals"}
                </h2>
                <a
                  className="login"
                  href="https://www.moh.gov.rw/affiliates-teaching-hospitals/hospitals"
                >
                  Ministry hospital directory <ArrowRight size={16} />
                </a>
              </div>
            )}
            <div
              className={"cards " + (view === "Grid" && !slug ? "three" : "")}
            >
              {rows.map((h) => (
                <article className="card" id={"facility-" + h.id} key={h.id}>
                  {h.photo && (
                    <img
                      src={"/facilities/" + h.photo + ".webp"}
                      alt={h.name}
                    />
                  )}
                  <span className="kicker">
                    <ShieldCheck size={19} />
                    Verified · {h.category}
                  </span>
                  <h2>{h.name}</h2>
                  <p>
                    {[h.cell, h.sector, h.district, h.province]
                      .filter(Boolean)
                      .join(", ")}{" "}
                    {position && " · " + distance(h).toFixed(1) + " km"}
                  </p>
                  <h3>Surgical specialties</h3>
                  <p>{h.services.join(", ")}</p>
                  <p>{h.availability}</p>
                  {slug && (
                    <>
                      <p>{h.address}</p>
                      <p>{h.hours}</p>
                      <h3>Referral requirements</h3>
                      <p>{h.referral || "Contact the hospital for details."}</p>
                      <h3>Insurance and accessibility</h3>
                      <p>
                        {h.insurance?.join(", ") ||
                          "Insurance information unavailable"}
                      </p>
                      <p>
                        {h.accessibility?.join(", ") ||
                          "Accessibility information unavailable"}
                      </p>
                      <div className="actions">
                        {h.phone && (
                          <a className="btn solid" href={"tel:" + h.phone}>
                            Call {h.phone}
                          </a>
                        )}
                        {h.email && (
                          <a className="btn outline" href={"mailto:" + h.email}>
                            Contact hospital
                          </a>
                        )}
                        {h.website?.startsWith("https://") && (
                          <a className="login" href={h.website}>
                            Hospital website
                          </a>
                        )}
                      </div>
                    </>
                  )}
                  {!slug && (
                    <label className="compare-choice">
                      <input
                        type="checkbox"
                        aria-label={compare + " · " + h.name}
                        checked={pair.includes(h)}
                        disabled={pair.length === 2 && !pair.includes(h)}
                        onChange={(e) =>
                          selectPair(
                            e.target.checked
                              ? [...pair, h]
                              : pair.filter((row) => row.id !== h.id),
                          )
                        }
                      />
                      {compare}
                    </label>
                  )}
                  <small>Verified {h.verified?.slice(0, 10)}</small>
                  <div className="actions">
                    {!slug && (
                      <a
                        href={"/hospitals/" + h.slug}
                        className="btn solid small"
                      >
                        View Hospital
                      </a>
                    )}
                    <a
                      className="btn outline small"
                      href={
                        "https://www.google.com/maps/dir/?api=1&destination=" +
                        h.lat +
                        "," +
                        h.lng
                      }
                    >
                      <MapPin size={16} />
                      Get directions
                    </a>
                  </div>
                </article>
              ))}
            </div>
            {!slug && view !== "Map" && filtered.length > 9 && (
              <div className="actions">
                <button disabled={page === 1} onClick={() => go(page - 1)}>
                  Previous
                </button>
                {page} / {Math.ceil(filtered.length / 9)}
                <button
                  disabled={page * 9 >= filtered.length}
                  onClick={() => go(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
export function Support({ t }: { t: (s: string) => string }) {
  const [status, set] = useState(""),
    [busy, pending] = useState(false);
  return (
    <section id="contact" className="wrap section about-grid">
      <div>
        <h2>
          {t("Contact and support|Ubufasha|Contact et assistance|Msaada")}
        </h2>
        <p>
          {t(
            "For emergencies call 912. Do not wait for a response online.|Mu gihe cy’ubutabazi hamagara 912.|En cas d’urgence appelez le 912 sans attendre une réponse.|Kwa dharura piga 912 bila kusubiri.",
          )}
        </p>
        <p>
          For appointment changes, contact your care team. This local support
          inbox is for testing only. Use fictional information.
        </p>
        <a className="login" href="https://www.moh.gov.rw/contact">
          Ministry contacts <ArrowRight size={16} />
        </a>
      </div>
      <form
        onChange={(e) => (e.currentTarget.dataset.dirty = "true")}
        className="card support"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          pending(true);
          set("");
          try {
            const result = await request<{ reference: string }>(
              "support/",
              undefined,
              "POST",
              Object.fromEntries(new FormData(form)),
            );
            set(
              t(
                "Request recorded|Byakiriwe|Demande enregistrée|Ombi limepokelewa",
              ) +
                " · " +
                result.reference,
            );
            delete form.dataset.dirty;
            form.reset();
            toast("Request recorded");
          } catch (err) {
            set((err as Error).message);
          } finally {
            pending(false);
          }
        }}
      >
        <label>
          {t("Topic|Ingingo|Sujet|Mada")}
          <select name="topic">
            {[
              "access",
              "accessibility",
              "feedback",
              "privacy",
              "complaint",
            ].map((k) => (
              <option key={k} value={k}>
                {t(
                  (
                    {
                      access: "Account access|Kwinjira|Accès au compte|Akaunti",
                      accessibility:
                        "Accessibility|Korohereza bose|Accessibilité|Ufikivu",
                      feedback: "Feedback|Igitekerezo|Avis|Maoni",
                      privacy: "Privacy|Ibanga|Confidentialité|Faragha",
                      complaint: "Complaint|Ikirego|Réclamation|Malalamiko",
                    } as Record<string, string>
                  )[k],
                )}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t(
            "Email (optional)|Imeyili (si ngombwa)|Courriel (facultatif)|Barua pepe (hiari)",
          )}
          <input type="email" name="email" maxLength={254} />
        </label>
        <label>
          {t("Message|Ubutumwa|Message|Ujumbe")}
          <textarea
            required
            name="message"
            rows={4}
            maxLength={1200}
            placeholder={t(
              "Do not include personal health details, passwords or ID numbers.|Ntushyiremo amakuru y’ubuzima, ijambobanga cyangwa indangamuntu.|Aucune donnée de santé, mot de passe ou numéro d’identité.|Usiweke taarifa za afya, nenosiri au nambari ya kitambulisho.",
            )}
          />
        </label>
        <button disabled={busy} className="btn solid">
          {t("Submit request|Ohereza|Envoyer|Tuma")}
        </button>
        <p role="status">{status}</p>
      </form>
    </section>
  );
}
