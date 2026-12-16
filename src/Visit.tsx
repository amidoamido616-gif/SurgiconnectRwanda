import { useState } from "react";
import {
  Download,
  Languages,
  ClipboardCheck,
  MessagesSquare,
} from "lucide-react";
import { languages } from "./Shared";
import "./visit.css";

const tasks = [
  "Confirm the date, time and meeting point.|Emeza itariki, isaha n’aho muzahurira.|Confirmer la date, l’heure et le lieu de rendez-vous.|Thibitisha tarehe, saa na mahali pa kukutana.",
  "Check which documents to bring.|Menya impapuro ugomba kujyana.|Vérifier les documents à apporter.|Uliza ni nyaraka gani za kuleta.",
  "Plan transport to and from the hospital.|Tegura uko uzajya ku bitaro n’uko uzataha.|Organiser le trajet aller-retour.|Panga usafiri wa kwenda na kurudi hospitalini.",
  "Save the hospital’s contact number.|Bika nimero ya telefoni y’ibitaro.|Enregistrer le numéro de l’hôpital.|Hifadhi namba ya simu ya hospitali.",
];
const questions = [
  "Could I have an interpreter?|Nshobora kubona umusemuzi?|Puis-je avoir un interprète ?|Naweza kupata mkalimani?",
  "Where should I go when I arrive?|Ningera hano nzajya he?|Où dois-je aller à mon arrivée ?|Niende wapi nikifika?",
  "Could you write down the next steps?|Mwanyandikira ibyo ngomba gukora nyuma y’aha?|Pouvez-vous écrire les prochaines étapes ?|Unaweza kuniandikia hatua zinazofuata?",
  "Who can I contact if my plans change?|Nahamagara nde gahunda yanjye ihindutse?|Qui contacter si mes plans changent ?|Niwasiliane na nani ikiwa mipango yangu itabadilika?",
];
export function Visit({ lang }: { lang: number }) {
  const t = (s: string) => s.split("|")[lang];
  const [done, set] = useState<number[]>([]);
  const [phrases, change] = useState(false);
  const [target, choose] = useState(0);
  const codes = Object.keys(languages);
  const other = target === lang ? (lang === 0 ? 1 : 0) : target;
  const heading = t(
    "Plan your visit|Tegura urugendo rwawe|Préparez votre visite|Panga ziara yako",
  );
  const ask = t("Question cards|Ibibazo|Questions|Maswali");
  function save() {
    const body = [
      "SurgiConnect Rwanda",
      heading,
      "",
      ...tasks.map((s, i) => (done.includes(i) ? "[✓] " : "[ ] ") + t(s)),
      "",
      ask,
      ...questions.map((s) => "\n" + t(s) + "\n" + s.split("|")[other]),
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", body], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.download = "SurgiConnect-visit.txt";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return (
    <section className="wrap visit" id="visit" aria-labelledby="visit-title">
      <div className="visit-cover">
        <svg viewBox="0 0 480 145" aria-hidden="true">
          <circle cx="366" cy="65" r="38" fill="#ffdb84" />
          <path fill="#4296a7" d="M0 80 Q90 12 222 72 T480 39V145H0Z" />
          <path fill="#16ada2" d="M0 105 Q100 147 277 72 T480 108V145H0Z" />
          <path fill="#086875" d="M0 56 Q107 47 229 106 T480 75V145H0Z" />
          <path
            fill="none"
            stroke="#ccfbf1"
            strokeWidth="3"
            strokeDasharray="6 6"
            d="M0 95Q70 60 195 117T415 81"
          />
        </svg>
        <h2 id="visit-title">{heading}</h2>
        <p>
          {t(
            "Prepare for your hospital visit and take questions with you in two languages.|Itegure kujya ku bitaro kandi ujyane ibibazo mu ndimi ebyiri.|Préparez votre visite à l’hôpital avec des questions en deux langues.|Jiandae kwenda hospitalini ukiwa na maswali kwa lugha mbili.",
          )}
        </p>
        <button onClick={save}>
          <Download size={17} />
          {t(
            "Save offline copy|Bika kopi|Enregistrer une copie|Hifadhi nakala",
          )}
        </button>
        <small>
          {t(
            "Your checklist resets on reload.|Urutonde rusubira ku ntangiriro iyo wongeye gufungura urupapuro.|La liste est réinitialisée au rechargement.|Orodha huanza upya ukipakia ukurasa tena.",
          )}
        </small>
      </div>
      <div className="visit-body">
        <div className="visit-switch">
          {[t("Checklist|Urutonde|Liste|Orodha"), ask].map((label, i) => (
            <button
              key={i}
              aria-pressed={phrases === !!i}
              onClick={() => change(!!i)}
            >
              {i ? <MessagesSquare size={18} /> : <ClipboardCheck size={18} />}
              {label}
            </button>
          ))}
        </div>
        {phrases ? (
          <>
            <label className="translation">
              <Languages size={18} />
              {t(
                "Show alongside|Ururimi rwa kabiri|Deuxième langue|Lugha ya pili",
              )}
              <select
                value={other}
                onChange={(e) => choose(Number(e.target.value))}
              >
                {Object.values(languages).map(
                  (v, i) =>
                    i !== lang && (
                      <option key={i} value={i}>
                        {v}
                      </option>
                    ),
                )}
              </select>
            </label>
            {questions.map((s, i) => (
              <div className="phrase" key={i}>
                <b lang={codes[lang]}>{t(s)}</b>
                <span lang={codes[other]}>{s.split("|")[other]}</span>
              </div>
            ))}
          </>
        ) : (
          <>
            <div className="visit-progress">
              <progress
                max={tasks.length}
                value={done.length}
                aria-label={heading}
              />
              <b aria-live="polite">
                {done.length} / {tasks.length}
              </b>
            </div>
            {tasks.map((s, i) => (
              <label className="task" key={i}>
                <input
                  type="checkbox"
                  checked={done.includes(i)}
                  onChange={(e) =>
                    set(
                      e.target.checked
                        ? [...done, i]
                        : done.filter((n) => n !== i),
                    )
                  }
                />
                {t(s)}
              </label>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
