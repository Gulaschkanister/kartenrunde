// Wizard als Schreiber (Spec 026): Partie beginnen, Spielblock mit Endstand, Spiel eintragen in zwei Schritten
// (erst die Ansagen, nach dem Spiel die Stiche). Rechnen tut der Kern (`src/kern/wizard.ts`), hier wird nur angezeigt.
import { ansagenMitWolke, bombeImSpiel, OHNE_SONDERKARTEN, pruefeWizardRunde, WIZARD_KARTEN, WIZARD_KARTEN_MAX, WIZARD_MAX_SPIELER, WIZARD_MIN_SPIELER, wizardGeber, wizardPunkte, wizardRangfolge, wizardRunden, } from "../../kern/wizard.js";
import { filzkopf, homeHinweis, kopf, kurzNamen, meldung, spielerAnlegenBlatt, spielerName } from "../bausteine.js";
import { datumKurz, h, heute, punkteText } from "../dom.js";
import { spielerWahl, vorhandWahl } from "../sitzwahl.js";
import { letzteWizardSonderkarten } from "../../kern/spiele/index.js";
import { beginnePartie, darfNeuePartie, kannWiederaufnehmen, platzVorschlag, spielWahlBlatt, wiederaufnehmen } from "./abend.js";
import { fotoKnopf, starteNachtrag } from "./blockFoto.js";
// ---------- Partie beginnen: #/runde/<id>/partie-beginnen ----------
let wahl = { reihe: [], vorhand: 0 };
let wahlFuer = "";
let vorschlagFuer = "";
/** Spec 052: Sonderkarten der neuen Partie, vorbelegt mit denen der letzten Wizard-Partie der Runde. */
let sonder = { ...OHNE_SONDERKARTEN };
/** Spec 052: Nur vom Grundspiel abweichende Sonderkarten stehen im Ereignis; alte Partien sehen genauso aus wie bisher. */
function sonderStart(s) {
    return s.karten === WIZARD_KARTEN && !s.bombe && !s.wolke ? {} : { sonderkarten: { ...s } };
}
/** Spec 049, Entscheidung 1: Tag des nachgetragenen Blocks (bis zum Verlassen der Seite gemerkt). */
let nachtragDatum = "";
/** `#/runde/<id>/nachtragen`: Spieler wie beim Beginnen, dazu der Tag; dann gleich das Foto. */
export function blockNachtragen(app, teile) {
    return partieBeginnen(app, teile, true);
}
export function partieBeginnen(app, teile, nachtrag = false) {
    const rundeId = teile[1] ?? "";
    const r = app.runde(rundeId);
    if (!r)
        return h("div", { class: "seite" }, kopf("Runde nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    if (wahlFuer !== rundeId) {
        wahl = { reihe: [], vorhand: 0 };
        wahlFuer = rundeId;
        sonder = letzteWizardSonderkarten(r);
    }
    // Spec 048 AK2: In einem laufenden Abend sitzen dieselben Leute wie in der letzten Partie schon da.
    const vorschlag = platzVorschlag(app, rundeId, "wizard");
    // Ein Nachtrag kommt nie in den laufenden Abend: kein Vorschlag aus dessen letzter Partie.
    if (!nachtrag && vorschlag.schluessel && vorschlag.schluessel !== vorschlagFuer) {
        vorschlagFuer = vorschlag.schluessel;
        if (wahl.reihe.length === 0 && vorschlag.reihe.length > 0)
            wahl = { reihe: vorschlag.reihe.slice(0, WIZARD_MAX_SPIELER), vorhand: 0 };
    }
    const aendern = (z) => { wahl = z; app.zeichne(); };
    const n = wahl.reihe.length;
    const genug = n >= WIZARD_MIN_SPIELER;
    const aktive = Object.values(r.spieler).filter((s) => !s.ausgeblendet && !s.zusammengefuehrtIn).length;
    const kurz = kurzNamen(r, wahl.reihe);
    const offenerAbend = app.offenerAbend(r.id, true);
    const beginnen = async () => {
        const id = await beginnePartie(app, r.id, "wizard", wahl.reihe.map((spielerId, i) => ({ platz: i + 1, art: "mensch", spielerId })), { ersterGeber: wahl.vorhand, ...sonderStart(sonder) });
        if (id) {
            wahl = { reihe: [], vorhand: 0 };
            app.geheZu(`/partie/${id}`);
        }
    };
    const plaetze = () => wahl.reihe.map((spielerId, i) => ({ platz: i + 1, art: "mensch", spielerId }));
    const datumOk = /^\d{4}-\d{2}-\d{2}$/.test(nachtragDatum) && nachtragDatum <= heute();
    const nachtragFoto = () => {
        const eingabe = h("input", {
            type: "file", accept: "image/*", capture: "environment", class: "unsichtbar", "data-foto-eingabe": "", tabindex: "-1", "aria-hidden": "true",
            onchange: () => {
                const datei = eingabe.files?.[0];
                eingabe.value = "";
                if (!datei)
                    return;
                const start = { ersterGeber: wahl.vorhand, ...sonderStart(sonder) }, reihe = plaetze(), datum = nachtragDatum;
                wahl = { reihe: [], vorhand: 0 };
                nachtragDatum = "";
                void starteNachtrag(app, r.id, datum, reihe, start, datei);
            },
        });
        return h("span", { class: "foto-knopf" }, eingabe, h("button", { class: "knopf haupt", disabled: !genug || !datumOk, "data-fokus": "nachtrag-foto", onclick: () => eingabe.click() }, !genug ? `Erst ${WIZARD_MIN_SPIELER} Spieler wählen` : datumOk ? "Block fotografieren" : "Erst den Tag wählen"));
    };
    return h("div", { class: "seite" }, filzkopf(nachtrag ? "Block nachtragen" : "Wizard", nachtrag ? `${r.name} · alter Wizard-Block` : `${r.name} · ${offenerAbend ? "neue Partie" : "neuer Abend"}`, {
        rechts: h("a", { class: "knopf", href: nachtrag || !offenerAbend ? `#/runde/${r.id}` : `#/abend/${offenerAbend.abend.id}`, onclick: () => { nachtragDatum = ""; } }, "Abbrechen"),
    }), meldung(app), nachtrag ? h("div", { class: "gruppe" }, h("label", { for: "nachtrag-datum" }, "An welchem Tag wurde gespielt?"), h("input", { id: "nachtrag-datum", type: "date", value: nachtragDatum, max: heute(), "data-fokus": "nachtrag-datum",
        // Manche Browser melden die Auswahl nur über „input“: dort schon merken, gezeichnet wird beim „change“.
        oninput: (ev) => { nachtragDatum = ev.target.value; },
        onchange: (ev) => { nachtragDatum = ev.target.value; app.zeichne(); } }), h("p", { class: "leise", style: "margin: 0" }, "Der Block wird ein eigener Abend an diesem Tag. Nach dem Prüfen ist er abgeschlossen."), h("p", { class: "leise", style: "margin: 0" }, "Gelesen wird blaue Schrift. Liest das Gerät eure Zahlen oft falsch, hilft eine Schreibprobe."), h("a", { class: "knopf text", href: `#/runde/${r.id}/schrift`, "data-fokus": "eure-schrift", style: "align-self: flex-start" }, "Eure Schrift …")) : null, h("div", { class: "gruppe" }, h("div", { class: "feld-titel" }, nachtrag ? `Spieler wie auf dem Block, von links (${WIZARD_MIN_SPIELER} bis ${WIZARD_MAX_SPIELER})` : `Spieler im Uhrzeigersinn antippen (${WIZARD_MIN_SPIELER} bis ${WIZARD_MAX_SPIELER})`), spielerWahl(r, wahl, aendern, () => app.zeigeBlatt(spielerAnlegenBlatt(app, r, (id) => {
        if (wahl.reihe.length < WIZARD_MAX_SPIELER)
            wahl = { ...wahl, reihe: [...wahl.reihe, id] };
        app.zeichne();
    })), WIZARD_MAX_SPIELER, nachtrag ? "Spieler wie auf dem Block" : undefined), h("p", { class: "leise", style: "margin: 0", "aria-live": "polite", "data-partie-umfang": "" }, n === 0 ? `Mit 3 Spielern sind es ${wizardRunden(3, sonder.karten)} Spiele, mit 4 sind es ${wizardRunden(4, sonder.karten)}, mit 5 sind es ${wizardRunden(5, sonder.karten)}, mit 6 sind es ${wizardRunden(6, sonder.karten)}.`
        : genug ? `${n} Spieler: ${wizardRunden(n, sonder.karten)} Spiele, im letzten hat jeder ${wizardRunden(n, sonder.karten)} Karten.`
            : `Noch ${WIZARD_MIN_SPIELER - n} Spieler antippen.`), aktive < WIZARD_MIN_SPIELER ? h("p", { class: "leise", style: "margin: 0" }, `Für Wizard braucht es mindestens drei Spieler. Leg die fehlenden mit „+ Spieler anlegen“ an.`) : null), genug ? vorhandWahl(r, wahl, aendern, "Wer gibt im ersten Spiel?") : null, genug ? h("p", { class: "leise", style: "margin: 0" }, `Danach gibt reihum der Nächste im Uhrzeigersinn. ${kurz[wahl.reihe[(wahl.vorhand + 1) % n] ?? ""] ?? ""} sagt im ersten Spiel zuerst an.`) : null, genug ? sonderkartenWahl(app, n) : null, 
    // Spec 049, Entscheidung 6: Blau ist Pflicht, also vor dem ersten Strich sagen.
    !nachtrag && genug ? h("p", { class: "leise", style: "margin: 0", "data-blau-hinweis": "" }, "Schreibt ihr auf Papier mit? Mit blauem Kuli lässt sich der Block später fotografieren.") : null, h("div", { class: "dehnen" }), nachtrag ? nachtragFoto() : h("button", { class: "knopf haupt", disabled: !genug, "data-fokus": "partie-los", onclick: () => void beginnen() }, genug ? (offenerAbend ? "Partie beginnen" : "Abend beginnen") : `Erst ${WIZARD_MIN_SPIELER} Spieler wählen`));
}
/** Spec 052: Bombe, Wolke und Kartenzahl für die ganze Partie. */
function sonderkartenWahl(app, n) {
    const setze = (s) => { sonder = { ...sonder, ...s }; app.zeichne(); };
    const k = sonder.karten;
    const mit = [sonder.bombe ? "Bombe" : "", sonder.wolke ? "Wolke" : ""].filter(Boolean).join(" und ");
    return h("section", { class: "gruppe", "aria-labelledby": "sonder-titel", "data-sonderkarten": "" }, h("h2", { id: "sonder-titel", style: "font-size: 14px; font-weight: 600; margin: 0; color: var(--ink)" }, "Sonderkarten"), h("div", { class: "chips", role: "group", "aria-label": "Sonderkarten im Spiel" }, h("button", { class: "wahl", "aria-pressed": String(sonder.bombe), "data-fokus": "sonder-bombe", onclick: () => setze({ bombe: !sonder.bombe }) }, "Bombe"), h("button", { class: "wahl", "aria-pressed": String(sonder.wolke), "data-fokus": "sonder-wolke", onclick: () => setze({ wolke: !sonder.wolke }) }, "Wolke")), h("div", { class: "zeile" }, h("span", { id: "karten-titel", style: "flex-grow: 1" }, "Karten im Stapel"), h("div", { class: "stepper wizard-stepper", role: "group", "aria-labelledby": "karten-titel" }, h("button", { class: "knopf", "aria-label": "Weniger Karten", "data-fokus": "karten-minus", disabled: k <= WIZARD_KARTEN, onclick: () => setze({ karten: k - 1 }) }, "−"), h("output", { class: "wert", "aria-live": "polite", "aria-label": "Karten im Stapel", "data-wert": "karten" }, String(k)), h("button", { class: "knopf", "aria-label": "Mehr Karten", "data-fokus": "karten-plus", disabled: k >= WIZARD_KARTEN_MAX, onclick: () => setze({ karten: k + 1 }) }, "+"))), sonderSatz(mit, n, k) ? h("p", { class: "leise", style: "margin: 0", "aria-live": "polite", "data-sonder-satz": "" }, sonderSatz(mit, n, k)) : null);
}
/** Spec 052: nur mit Sonderkarten ein Satz; die Zahl der Spiele steht schon oben. */
function sonderSatz(mit, n, k) {
    if (!mit && k === WIZARD_KARTEN)
        return "";
    const rest = k - n * wizardRunden(n, k);
    const verteilt = k === WIZARD_KARTEN ? "Nach der Anleitung zählen auch mit Sonderkarten 60 Karten."
        : rest === 0 ? "Es werden alle Karten verteilt." : `${rest} ${rest === 1 ? "Karte bleibt" : "Karten bleiben"} übrig.`;
    return `${mit ? `Mit ${mit}, ` : ""}${k} Karten im Stapel. ${verteilt}`;
}
// ---------- Spielblock: #/partie/<id> ----------
function klasse(n) {
    return n > 0 ? "plus" : n < 0 ? "minus" : "null";
}
/** Spieler ab dem Platz links vom Geber: In dieser Reihenfolge wird angesagt und ausgespielt. */
function abGeber(p, nr) {
    const g = p.spieler.indexOf(wizardGeber(p.spieler, p.ersterGeber, nr));
    return p.spieler.map((_, i) => p.spieler[(g + 1 + i) % p.spieler.length]);
}
export function partieBlock(app, teile) {
    const gefunden = app.partie(teile[1] ?? "");
    if (!gefunden)
        return h("div", { class: "seite" }, kopf("Partie nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    const { runde: r, partie: p } = gefunden;
    const ids = p.spieler;
    const kurz = kurzNamen(r, ids);
    const hier = app.istHier(p.schreibendesGeraet, r.id);
    const laufend = {};
    const zeilen = p.runden.map((rd) => {
        for (const [id, pk] of Object.entries(rd.punkte))
            laufend[id] = (laufend[id] ?? 0) + pk;
        return h("button", {
            class: `block-zeile wizard${rd.nr === p.runden.at(-1)?.nr ? " zuletzt" : ""}`, style: `--spalten: ${ids.length}`, "data-fokus": `wizard-spiel-${rd.nr}`,
            "aria-label": `Spiel ${rd.nr}, ${spielerName(r, rd.geber)} gab${rd.korrigiert ? ", korrigiert" : ""}: ${ids.map((id) => `${spielerName(r, id)} ${ansageText(rd.ansagen[id] ?? 0, rd.wolke?.spielerId === id ? rd.wolke : undefined)}, ${rd.stiche[id]} gemacht, Stand ${laufend[id] ?? 0}`).join("; ")}`,
            onclick: () => app.zeigeBlatt(spielBlatt(app, r, p, rd.nr)),
        }, h("span", {}, rd.nr, rd.korrigiert ? h("small", { class: "wizard-korrigiert" }, " K") : null), ids.map((id) => {
            const stand = laufend[id] ?? 0;
            const wolke = rd.wolke?.spielerId === id ? rd.wolke : undefined;
            const getroffen = ansagenMitWolke(rd.ansagen, rd.wolke)[id] === rd.stiche[id];
            return h("span", { class: `${klasse(stand)}${getroffen ? " getroffen" : ""}` }, punkteText(stand), h("small", { class: "wizard-ansage" }, `${rd.geber === id ? "● " : ""}${rd.ansagen[id]}${wolke ? `→${(rd.ansagen[id] ?? 0) + wolke.um}` : ""}/${rd.stiche[id]}`));
        }), h("span", {}));
    });
    // Angesagt, aber noch nicht gespielt: die Ansagen stehen schon im Block.
    const offen = p.angesagt;
    const offeneZeile = offen ? h("div", { class: "block-zeile wizard offen", style: `--spalten: ${ids.length}`, role: "row", "data-angesagt": "" }, h("span", {}, offen.nr), ids.map((id) => h("span", { class: "null" }, "", h("small", { class: "wizard-ansage" }, `${wizardGeber(ids, p.ersterGeber, offen.nr) === id ? "● " : ""}${offen.ansagen[id] ?? "–"}/–`))), h("span", {})) : null;
    const naechste = p.naechsteNr;
    const geber = p.beendet ? "" : spielerName(r, wizardGeber(ids, p.ersterGeber, naechste));
    const rang = p.beendet ? wizardRangfolge(p) : [];
    return h("div", { class: "seite" }, filzkopf("Wizard", `${datumKurz(p.datum)} · ${p.beendet ? "beendet" : `Spiel ${Math.min(naechste, p.rundenZahl)} von ${p.rundenZahl}`}`, {
        motiv: true, mitBlock: !p.beendet,
        aktionen: [h("button", { class: "knopf", "data-fokus": "menue", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(menue(app, r, p)) }, "Menü")],
    }), homeHinweis(app), meldung(app), p.widerspruechlich ? h("div", { class: "hinweis fehler", role: "alert" }, "Zwei Geräte haben diese Partie gleichzeitig beschrieben. Prüfe die Spiele und korrigiere das falsche.") : null, p.verworfen ? h("div", { class: "hinweis fehler", role: "status", "data-verworfen": "" }, "Diese Partie ist verworfen und zählt nicht. Wieder gültig machen geht im Menü.") : null, p.beendet ? h("section", { class: "karte", "aria-labelledby": "endstand-titel", "data-endstand": "" }, h("h2", { id: "endstand-titel" }, "Endstand"), h("p", { style: "margin: 0; font-weight: 600" }, p.vorzeitig ? `Nach Spiel ${p.runden.at(-1)?.nr ?? 0} beendet: ${gewinnerText(r, rang, true)}` : gewinnerText(r, rang)), p.vorzeitig ? h("p", { class: "leise", style: "margin: 0" }, "Vorzeitig beendet, zählt nicht für Siege und Durchschnitt.") : null, h("div", { class: "endstand", role: "list" }, rang.map((x) => h("div", { class: "endstand-zeile", role: "listitem" }, h("span", { class: "platz" }, `${x.rang}.`), h("span", { class: "name kuerzen" }, spielerName(r, x.spielerId)), h("span", { class: `punkte ${klasse(x.punkte)}` }, punkteText(x.punkte, true)))))) : null, h("div", { class: "block-huelle" }, h("div", { class: "block", role: "table", "aria-label": "Spielblock" }, zeilen.length > 0 || offeneZeile ? h("div", { class: "block-legende", role: "caption" }, `Groß: Stand nach dem Spiel · klein: angesagt/gemacht${offen ? " (– noch offen)" : ""} · ● gab${p.runden.some((x) => x.wolke) ? " · 2→3 Wolke" : ""}${p.runden.some((x) => x.korrigiert) ? " · K korrigiert" : ""} · Zeile antippen zum Korrigieren`) : null, h("div", { class: "block-zeile kopfzeile wizard-kopf", style: `--spalten: ${ids.length}`, role: "row" }, h("span", {}, "Nr"), ids.map((id) => h("span", { title: spielerName(r, id) }, kurz[id])), h("span", {})), zeilen.length === 0 && !offeneZeile ? h("p", { class: "leer", style: "padding: 16px 16px 16px 56px; margin: 0" }, "Noch kein Spiel. Unten auf „Ansagen eintragen“ tippen, sobald alle angesagt haben.") : zeilen, offeneZeile, zeilen.length > 0
        ? h("div", { class: "block-zeile summe wizard-summe", style: `--spalten: ${ids.length}` }, h("span", {}, "Σ"), ids.map((id) => h("span", { "data-summe": id, class: klasse(laufend[id] ?? 0) }, punkteText(laufend[id] ?? 0))), h("span", {}))
        : null)), h("div", { class: "dehnen" }), h("div", { class: "fussleiste" }, p.beendet || p.verworfen
        ? [
            p.vorzeitig && hier && !p.verworfen && kannWiederaufnehmen(r, p) ? h("button", {
                class: "knopf", "data-fokus": "wiederaufnehmen",
                onclick: () => void wiederaufnehmen(app, r, p),
            }, "Partie wieder aufnehmen") : null,
            h("a", { class: "knopf haupt", href: `#/abend/${p.abend}`, "data-fokus": "zum-abend" }, "Zum Abend"),
        ]
        : hier
            ? [
                h("div", { class: "zeile" }, h("strong", { style: "font: 600 20px var(--family-display)" }, `Spiel ${naechste}`), h("span", { class: "leise" }, `${naechste} ${naechste === 1 ? "Karte" : "Karten"} · ${geber} gibt`)),
                p.runden.length === 0 && fotoKnopf(app, r, p) ? h("p", { class: "leise", style: "margin: 0", "data-blau-hinweis": "" }, "Auf Papier mit blauem Kuli schreiben, dann lässt sich der Block fotografieren.") : null,
                h("div", { class: "fussleiste-knoepfe" }, 
                // Spec 049: Wer auf Papier mitschreibt, fotografiert den Block.
                fotoKnopf(app, r, p), h("a", { class: "knopf haupt", href: `#/partie/${p.id}/eintragen`, "data-fokus": "wizard-eintragen" }, offen ? "Stiche eintragen" : "Ansagen eintragen")),
            ]
            : [
                h("p", { class: "leise", style: "margin: 0" }, "Diese Partie schreibt ein anderes Gerät. Hier siehst du den Stand."),
                h("a", { class: "knopf", href: `#/abend/${p.abend}`, "data-fokus": "zum-abend" }, "Zum Abend"),
            ]));
}
/** Spec 052: „2 angesagt“ oder „2 angesagt, mit Wolke 3“. */
function ansageText(ansage, wolke) {
    return wolke ? `${ansage} angesagt, mit Wolke ${ansage + wolke.um}` : `${ansage} angesagt`;
}
function gewinnerText(r, rang, vorne = false) {
    const erste = rang.filter((x) => x.rang === 1).map((x) => spielerName(r, x.spielerId));
    if (erste.length > 2 && erste.length === rang.length)
        return vorne ? "Alle lagen gleichauf." : "Gleichstand: Alle gewinnen.";
    const liste = erste.length === 1 ? erste[0] : `${erste.slice(0, -1).join(", ")} und ${erste.at(-1)}`;
    if (vorne)
        return erste.length === 1 ? `${liste} lag vorn.` : `${liste} lagen gleichauf vorn.`;
    return erste.length === 1 ? `${liste} gewinnt.` : `Gleichstand: ${liste} gewinnen.`;
}
function spielBlatt(app, r, p, nr) {
    const rd = p.runden.find((x) => x.nr === nr);
    const kurz = kurzNamen(r, p.spieler);
    return h("div", { class: "gruppe" }, h("h2", {}, `Spiel ${nr} · ${nr} ${nr === 1 ? "Karte" : "Karten"}${rd.korrigiert ? " · korrigiert" : ""}`), h("p", { class: "leise", style: "margin: 0" }, `${spielerName(r, rd.geber)} gab.`), h("div", { class: "verteilung wizard-verteilung" }, p.spieler.map((id) => h("div", {}, h("span", { class: "name", title: spielerName(r, id) }, kurz[id]), h("span", { class: "wert" }, punkteText(rd.punkte[id] ?? 0, true)), h("span", { class: "leise", style: "font-size: 13px" }, `${ansageText(rd.ansagen[id] ?? 0, rd.wolke?.spielerId === id ? rd.wolke : undefined)}, ${rd.stiche[id]} gemacht`)))), bombeImSpiel(p.spieler, nr, rd.stiche, p.sonderkarten) ? h("p", { class: "leise", style: "margin: 0" }, "1 Stich ging an niemanden (Bombe).") : null, app.istHier(p.schreibendesGeraet, r.id)
        ? h("a", { class: "knopf haupt", href: `#/partie/${p.id}/eintragen/${nr}`, "data-fokus": "wizard-korrigieren", onclick: () => app.zeigeBlatt(null) }, "Korrigieren") : null, h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"));
}
function menue(app, r, p) {
    const hier = app.istHier(p.schreibendesGeraet, r.id);
    return h("div", { class: "gruppe" }, h("h2", {}, "Menü"), !hier && !p.beendet ? [
        h("p", { class: "leise", style: "margin: 0" }, "Schreibt das andere Gerät nicht mehr, zum Beispiel nach einer Sicherung auf ein neues Handy?"),
        h("button", {
            class: "knopf", "data-fokus": "hier-weiterschreiben",
            onclick: async () => {
                app.zeigeBlatt(null);
                if (await app.speichere("partieUebernommen", { vonGeraet: p.schreibendesGeraet }, { runde: r.id, partie: p.id }))
                    app.melde("Du schreibst diese Partie jetzt hier weiter.", "info");
            },
        }, "Hier weiterschreiben"),
    ] : null, hier && !p.beendet && !p.verworfen && p.runden.length > 0 ? h("button", { class: "knopf", "data-fokus": "partie-beenden", onclick: () => app.zeigeBlatt(beendenBlatt(app, r, p)) }, "Partie vorzeitig beenden …") : null, hier ? h("button", {
        class: `knopf${p.verworfen ? "" : " gefahr"}`, "data-fokus": "partie-verwerfen",
        onclick: () => (p.verworfen ? void verwerfen(app, r, p, false) : app.zeigeBlatt(verwerfenBlatt(app, r, p))),
    }, p.verworfen ? "Wieder gültig machen" : "Partie verwerfen …") : null, 
    // Spec 048: andere Partie am selben Abend, Weg eine Ebene hoch zum Abend.
    !p.verworfen && darfNeuePartie(app, r, p.abend) ? h("button", { class: "knopf", "data-fokus": "andere-partie", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(spielWahlBlatt(app, r.id)) }, "Andere Partie beginnen …") : null, hier && !r.abende[p.abend]?.abgeschlossen && !r.abende[p.abend]?.verworfen ? h("a", { class: "knopf", href: `#/abend/${p.abend}/abrechnung`, "data-fokus": "abend-beenden", onclick: () => app.zeigeBlatt(null) }, "Abend beenden …") : null, h("a", { class: "knopf", href: `#/abend/${p.abend}`, "data-fokus": "zum-abend", onclick: () => app.zeigeBlatt(null) }, "Zum Abend"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"));
}
function beendenBlatt(app, r, p) {
    const gespielt = p.runden.length;
    return h("div", { class: "gruppe" }, h("h2", {}, "Partie vorzeitig beenden?"), h("p", { style: "margin: 0" }, `${gespielt} von ${p.rundenZahl} Spielen sind eingetragen. Der Stand bleibt als Endstand stehen, zählt aber nicht für Siege und Durchschnitt. Ihr könnt sie später wieder aufnehmen.`), h("button", {
        class: "knopf haupt", "data-fokus": "beenden-ja",
        onclick: async () => {
            app.zeigeBlatt(null);
            await app.speichere("partieAbgeschlossen", { endstand: { ...p.summen } }, { runde: r.id, partie: p.id });
        },
    }, "Partie beenden"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
async function verwerfen(app, r, p, ja) {
    app.zeigeBlatt(null);
    if (await app.speichere("partieVerworfen", { verworfen: ja, ...(ja ? { grund: "Partie verworfen" } : {}) }, { runde: r.id, partie: p.id })) {
        if (ja)
            app.melde("Partie verworfen. Sie steht beim Abend unter „verworfen“; im Menü der Partie lässt sie sich wieder gültig machen.", "info");
    }
}
function verwerfenBlatt(app, r, p) {
    return h("div", { class: "gruppe" }, h("h2", {}, "Partie verwerfen?"), h("p", { style: "margin: 0" }, "Zum Beispiel, wenn die Sitzreihenfolge falsch war. Die Partie zählt dann nicht und verschwindet aus der Runde. Danach könnt ihr eine neue beginnen."), h("button", { class: "knopf gefahr", "data-fokus": "verwerfen-ja", onclick: () => void verwerfen(app, r, p, true) }, "Partie verwerfen"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
let entwurf = null;
export function wizardEintragen(app, teile) {
    const gefunden = app.partie(teile[1] ?? "");
    if (!gefunden)
        return h("div", { class: "seite" }, kopf("Partie nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    const { runde: r, partie: p } = gefunden;
    const korrektur = teile[3] !== undefined ? Number.parseInt(teile[3], 10) : undefined;
    const vorhanden = korrektur !== undefined ? p.runden.find((x) => x.nr === korrektur) : undefined;
    const zurueck = `#/partie/${p.id}`;
    if (!app.istHier(p.schreibendesGeraet, r.id) || p.verworfen) {
        return h("div", { class: "seite" }, kopf(p.verworfen ? "Partie verworfen" : "Hier nicht eintragen", null), h("p", { class: "leise" }, p.verworfen ? "Eine verworfene Partie lässt sich nicht weiterschreiben." : "Diese Partie schreibt ein anderes Gerät. Weiterschreiben geht im Menü des Spielblocks."), h("a", { class: "knopf", href: zurueck }, "Spielblock ansehen"));
    }
    if ((korrektur !== undefined && !vorhanden) || (korrektur === undefined && p.beendet)) {
        return h("div", { class: "seite" }, kopf(p.beendet ? "Partie beendet" : "Spiel nicht gefunden", null), h("a", { class: "knopf", href: zurueck }, "Spielblock ansehen"));
    }
    const nr = vorhanden?.nr ?? p.naechsteNr;
    const schluessel = `${p.id}/${korrektur ?? "neu"}/${nr}`;
    if (entwurf?.schluessel !== schluessel) {
        const null0 = Object.fromEntries(p.spieler.map((id) => [id, 0]));
        const ansagen = vorhanden?.ansagen ?? (p.angesagt?.nr === nr ? p.angesagt.ansagen : null0);
        entwurf = {
            schluessel, schritt: !vorhanden && p.angesagt?.nr === nr ? "stiche" : "ansagen",
            ansagen: { ...ansagen }, stiche: { ...(vorhanden?.stiche ?? ansagen) }, ...(vorhanden?.wolke ? { wolke: { ...vorhanden.wolke } } : {}),
            ...(vorhanden && bombeImSpiel(p.spieler, nr, vorhanden.stiche, p.sonderkarten) ? { bombe: true } : {}),
        };
    }
    const e = entwurf;
    const reihe = abGeber(p, nr);
    const geber = wizardGeber(p.spieler, p.ersterGeber, nr);
    const kurz = kurzNamen(r, p.spieler);
    const setze = (feld, id, wert) => { e[feld] = { ...e[feld], [id]: Math.max(0, Math.min(nr, wert)) }; app.zeichne(); };
    const fertig = () => { entwurf = null; app.geheZu(`/partie/${p.id}`); };
    const ort = { runde: r.id, partie: p.id };
    const weiter = async () => {
        // Korrektur: Die Ansagen werden erst mit den Stichen gespeichert. Sonst steht der erste Schritt sofort im Block.
        if (!vorhanden && !(await app.speichere("wizardAngesagt", { nr, ansagen: { ...e.ansagen } }, ort)))
            return;
        if (!vorhanden)
            e.stiche = { ...e.ansagen };
        e.schritt = "stiche";
        app.melde(null);
        app.zeichne();
    };
    const speichern = async () => {
        const daten = { nr, geber, ansagen: { ...e.ansagen }, stiche: { ...e.stiche }, ...(e.wolke && p.sonderkarten.wolke ? { wolke: { ...e.wolke } } : {}) };
        if (await app.speichere(vorhanden ? "wizardRundeKorrigiert" : "wizardRunde", daten, ort))
            fertig();
    };
    const summeAnsagen = p.spieler.reduce((s, id) => s + (e.ansagen[id] ?? 0), 0);
    const summeStiche = p.spieler.reduce((s, id) => s + (e.stiche[id] ?? 0), 0);
    const sk = p.sonderkarten;
    const wolke = sk.wolke ? e.wolke : undefined;
    // Spec 052: Eins zu wenig gilt erst nach „Bombe in diesem Spiel“; sonst bleibt der vergessene Stich ein Fehler.
    const skHier = { ...sk, bombe: sk.bombe && e.bombe === true };
    const fehler = e.schritt === "stiche" ? pruefeWizardRunde(p.spieler, nr, e.ansagen, e.stiche, skHier, wolke) : [];
    if (sk.bombe && !e.bombe && fehler[0] === "Es fehlt 1 Stich.")
        fehler[0] = "Es fehlt 1 Stich. Lag die Bombe in diesem Spiel? Dann „Bombe in diesem Spiel“ antippen.";
    const mitWolke = ansagenMitWolke(e.ansagen, wolke);
    const bombe = e.schritt === "stiche" && fehler.length === 0 && bombeImSpiel(p.spieler, nr, e.stiche, skHier);
    const zaehler = (feld, id) => {
        const name = spielerName(r, id);
        const wert = e[feld][id] ?? 0;
        const was = feld === "ansagen" ? "Ansage" : "Stiche";
        return h("div", { class: "stepper wizard-stepper" }, h("button", { class: "knopf", "aria-label": `${was} von ${name} verringern`, "data-fokus": `${feld}-${id}-minus`, disabled: wert <= 0, onclick: () => setze(feld, id, wert - 1) }, "−"), h("output", { class: "wert", "aria-live": "polite", "aria-label": `${was} von ${name}`, "data-wert": `${feld}-${id}` }, String(wert)), h("button", { class: "knopf", "aria-label": `${was} von ${name} erhöhen`, "data-fokus": `${feld}-${id}-plus`, disabled: wert >= nr, onclick: () => setze(feld, id, wert + 1) }, "+"));
    };
    const zeilen = reihe.map((id) => {
        const a = e.ansagen[id] ?? 0;
        const s = e.stiche[id] ?? 0;
        const pk = wizardPunkte(mitWolke[id] ?? a, s);
        return h("div", { class: "wizard-zeile", "data-spieler": id }, h("span", { class: "wizard-name" }, h("span", { class: "kuerzen", title: spielerName(r, id) }, kurz[id]), h("span", { class: "leise", "data-sagte": id }, e.schritt === "stiche" ? (wolke?.spielerId === id ? `sagte ${a} → ${mitWolke[id]}` : `sagte ${a}`) : id === geber ? "gibt" : "")), zaehler(e.schritt, id), 
        // Die Punktespalte hält auch im ersten Schritt ihren Platz, damit die Zähler nicht springen.
        e.schritt === "stiche" ? h("span", { class: `wizard-punkte ${klasse(pk)}`, "data-punkte": id }, punkteText(pk, true)) : h("span", { class: "wizard-punkte", "aria-hidden": "true" }));
    });
    const differenz = summeAnsagen - nr;
    return h("div", { class: "seite" }, filzkopf(vorhanden ? `Spiel ${nr} korrigieren` : `Spiel ${nr}`, `${nr} ${nr === 1 ? "Karte" : "Karten"} · ${spielerName(r, geber)} gibt`, {
        rechts: h("a", { class: "knopf", href: zurueck, onclick: () => { entwurf = null; } }, "Abbrechen"),
    }), meldung(app), h("div", { class: "segment schritte", role: "group", "aria-label": "Schritte" }, h("button", { "aria-pressed": String(e.schritt === "ansagen"), "data-fokus": "schritt-ansagen", onclick: () => { e.schritt = "ansagen"; app.zeichne(); } }, "1 · Ansagen"), h("button", { "aria-pressed": String(e.schritt === "stiche"), disabled: e.schritt === "ansagen", "data-fokus": "schritt-stiche" }, "2 · Stiche")), h("p", { class: "leise", style: "margin: 0" }, e.schritt === "ansagen"
        ? "Wie viele Stiche sagt jeder an? Reihenfolge wie am Tisch, links vom Geber zuerst."
        : `Wie viele Stiche hat jeder gemacht? Vorbelegt mit der Ansage, ändere nur, wer daneben lag.${sk.bombe ? " Den Stich mit der Bombe bekommt niemand." : ""}`), h("div", { class: "wizard-liste", role: "group", "aria-label": e.schritt === "ansagen" ? "Ansagen" : "Stiche" }, zeilen), e.schritt === "ansagen"
        ? h("p", { class: "leise", style: "margin: 0", "aria-live": "polite", "data-ansage-summe": "" }, `Zusammen ${summeAnsagen} angesagt bei ${nr} ${nr === 1 ? "Stich" : "Stichen"}${differenz === 0 ? "." : differenz > 0 ? `: ${differenz} zu viel, es wird gekämpft.` : `: ${-differenz} zu wenig.`}`)
        : h("p", { class: `leise${fehler.length > 0 ? " wizard-fehlt" : ""}`, style: "margin: 0", "aria-live": "polite", "data-stich-summe": "" }, fehler[0] ?? (bombe ? `Zusammen ${summeStiche} ${summeStiche === 1 ? "Stich" : "Stiche"}, 1 ging an niemanden (Bombe).` : `Zusammen ${summeStiche} ${summeStiche === 1 ? "Stich" : "Stiche"}, passt.${e.bombe ? " Alle Stiche sind verteilt, die Bombe zählt hier nicht." : ""}`)), e.schritt === "stiche" && sk.bombe ? h("div", { class: "chips" }, h("button", { class: "wahl", "aria-pressed": String(e.bombe === true), "data-fokus": "bombe", onclick: () => { e.bombe = !e.bombe; app.zeichne(); } }, "Bombe in diesem Spiel")) : null, e.schritt === "stiche" && sk.wolke ? h("div", { class: "zeile", "data-wolke-zeile": "" }, h("span", { class: "leise", style: "flex-grow: 1" }, wolke ? `Wolke: ${kurz[wolke.spielerId]} sagt ${mitWolke[wolke.spielerId]} statt ${e.ansagen[wolke.spielerId]}.` : "Wolke in diesem Spiel? Wer den Stich mit ihr gewann, ändert die Ansage um 1."), h("button", { class: "knopf", style: "white-space: nowrap", "aria-haspopup": "dialog", "data-fokus": "wolke", onclick: () => app.zeigeBlatt(wolkeBlatt(app, r, p, nr, e)) }, wolke ? "Wolke ändern" : "Wolke eintragen")) : null, h("div", { class: "dehnen" }), h("div", { class: "fussleiste" }, e.schritt === "ansagen"
        ? h("button", { class: "knopf haupt", "data-fokus": "wizard-weiter", onclick: () => void weiter() }, "Weiter zu den Stichen")
        : h("button", { class: "knopf haupt", disabled: fehler.length > 0, "data-fokus": "wizard-speichern", onclick: () => void speichern() }, fehler.length > 0 ? sticheKnopf(summeStiche > nr ? summeStiche - nr : summeStiche - (sk.bombe && e.bombe ? nr - 1 : nr), fehler[0]) : vorhanden ? "Korrektur speichern" : "Spiel speichern")));
}
/** Spec 052: Wer hat den Stich mit der Wolke gewonnen? Je Spieler −1 und +1; die Ansage bleibt zwischen 0 und der Kartenzahl. */
function wolkeBlatt(app, r, p, nr, e) {
    const kurz = kurzNamen(r, p.spieler);
    const setze = (w) => {
        if (w)
            e.wolke = w;
        else
            delete e.wolke;
        app.zeigeBlatt(null);
        app.zeichne();
    };
    return h("div", { class: "gruppe", "data-wolke-blatt": "" }, h("h2", {}, "Wer hat den Stich mit der Wolke gewonnen?"), h("p", { class: "leise", style: "margin: 0" }, `Seine Ansage ändert sich um 1, nach oben oder unten.${p.sonderkarten.bombe ? " Lag auch die Bombe im Stich, „Keine Wolke in diesem Spiel“ antippen." : ""}`), h("div", { class: "wizard-liste", role: "group", "aria-label": "Wolke", style: "gap: var(--s2)" }, abGeber(p, nr).map((id) => {
        const a = e.ansagen[id] ?? 0;
        const name = spielerName(r, id);
        const knopf = (um) => h("button", {
            class: "wahl", "aria-pressed": String(e.wolke?.spielerId === id && e.wolke.um === um), "data-fokus": `wolke-${id}-${um > 0 ? "plus" : "minus"}`,
            "aria-label": `${name}: Ansage ${um > 0 ? "erhöhen" : "senken"} auf ${String(a + um).replace("-", "−")}`, disabled: a + um < 0 || a + um > nr,
            onclick: () => setze({ spielerId: id, um }),
        }, um > 0 ? "+1" : "−1");
        return h("div", { class: "zeile", "data-spieler": id }, h("span", { class: "kuerzen", style: "flex-grow: 1", title: name }, kurz[id]), h("span", { class: "leise" }, `sagte ${a}`), h("div", { class: "chips" }, knopf(-1), knopf(1)));
    })), h("button", { class: "knopf", "data-fokus": "wolke-keine", onclick: () => setze(undefined) }, "Keine Wolke in diesem Spiel"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"));
}
/** Spec 026 (Nachtrag): Der gesperrte Knopf sagt, was zu tun ist; der Grund steht sonst bei sechs Spielern unter der Fußleiste. */
function sticheKnopf(differenz, grund) {
    if (differenz > 0)
        return differenz === 1 ? "1 Stich zu viel" : `${differenz} Stiche zu viel`;
    if (differenz < 0)
        return differenz === -1 ? "Noch 1 Stich verteilen" : `Noch ${-differenz} Stiche verteilen`;
    // Spec 052: Die Summe passt, aber die Wolke nicht (z. B. Ansage danach geändert).
    return grund?.includes("Wolke") ? "Erst die Wolke prüfen" : "Erst die Stiche verteilen";
}
//# sourceMappingURL=wizard.js.map