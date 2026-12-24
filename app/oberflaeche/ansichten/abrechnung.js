// Abrechnung (Spec 003, Mockup „Schreiber · Abrechnung des Abends“). Spec 047: Die Abrechnung des Abends summiert Endstand und
// Geld aller Partien eines Spiels mit Geld (Doppelkopf); andere Partien (Wizard) stehen mit Platzierung darüber. Die Abrechnung
// einer Partie (`#/partie/<id>/abrechnung`) zeigt nur diese; hat der Abend nur diese eine Partie, ist sie die des Abends.
import { betraegeInCent, endstand, euro, teilenText, zahlungen } from "../../kern/abrechnung.js";
import { punktwertCent } from "../../kern/profile.js";
import { abendRechnung, laufendePartie, spielModul } from "../../kern/spiele/index.js";
import { nachAbschluss } from "../export.js";
import { leseLokal, schreibeLokal } from "../app.js";
import { filzkopf, kopf, meldung, spielerName } from "../bausteine.js";
import { datumKurz, h, punkteText } from "../dom.js";
import { erinnerung, nachAbschlussFragen } from "../sicherung.js";
import { ANSICHTEN } from "../spiele.js";
const ZULETZT = (rundeId) => `kartenrunde.punktwert.${rundeId}`;
const STUFEN = [0, 1, 2, 5, 10];
/** Gewählter Punktwert je Abend, solange der Bildschirm offen ist (0 = ohne Geld). */
const auswahl = new Map();
let eigenerOffen = false;
/** `#/abend/<id>/abrechnung` */
export function abendAbrechnung(app, teile) {
    const gefunden = app.abend(teile[1] ?? "");
    if (!gefunden)
        return h("div", { class: "seite" }, kopf("Abend nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    return rechnung(app, gefunden.runde, gefunden.abend);
}
/** `#/partie/<id>/abrechnung` (Spiele mit Geld) */
export function partieAbrechnung(app, teile) {
    const gefunden = app.partieIrgendwo(teile[1] ?? "");
    const abend = gefunden ? gefunden.runde.abende[gefunden.partie.abend] : undefined;
    if (!gefunden || !abend)
        return h("div", { class: "seite" }, kopf("Partie nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    return rechnung(app, gefunden.runde, abend, gefunden.partie);
}
function profilVon(p) {
    return p && "profil" in p ? p.profil : undefined;
}
function rechnung(app, r, abend, nur) {
    // Ein noch vorgemerktes Spiel gehört in die Abrechnung.
    if (app.ausstehend)
        queueMicrotask(() => void app.festschreiben());
    const gesamt = abendRechnung(r, abend);
    // Mit nur einer Partie am Abend ist die Abrechnung der Partie die des Abends (mit Punktwert und Abschließen).
    const nurPartie = nur && gesamt.partien.length > 1 ? nur : undefined;
    const teil = nurPartie ? gesamt.partien.filter((x) => x.partie.id === nurPartie.id) : gesamt.partien;
    const geldTeil = teil.filter((x) => x.modul.geld);
    const punkte = {};
    const geld = {};
    for (const x of geldTeil) {
        for (const [id, p] of Object.entries(x.ergebnis.punkte))
            punkte[id] = (punkte[id] ?? 0) + p;
        for (const [id, p] of Object.entries(x.ergebnis.geldPunkte ?? {}))
            geld[id] = (geld[id] ?? 0) + p;
    }
    const mitGeld = geldTeil.filter((x) => x.ergebnis.geldPunkte).length;
    const ohneGeld = geldTeil.length - mitGeld;
    const andere = teil.filter((x) => !x.modul.geld);
    const name = (id) => spielerName(r, id);
    const abgeschlossen = abend.abgeschlossen;
    // Spec 013: Mit KI-Platz (zu dritt) gibt es nur Punkte, kein Geld.
    const cent = mitGeld === 0 ? 0 : abgeschlossen
        ? abend.punktwertCent ?? 0
        : auswahl.get(abend.id) ?? (profilVon(geldTeil.at(-1)?.partie) ? punktwertCent(profilVon(geldTeil.at(-1)?.partie)) : null) ?? leseLokal(ZULETZT(r.id)) ?? 0;
    const waehle = (wert) => {
        auswahl.set(abend.id, wert);
        schreibeLokal(ZULETZT(r.id), wert);
        app.zeichne();
    };
    const liste = endstand(punkte, (a, b) => name(a).localeCompare(name(b), "de"));
    // Prämien (Spec 007) zählen im Endstand, aber nicht beim Geld. Nur Partien mit Geld zählen beim Geld.
    const betraege = betraegeInCent(Object.fromEntries(Object.keys(punkte).map((id) => [id, geld[id] ?? 0])), cent);
    const praemien = {};
    for (const x of geldTeil)
        if (x.ergebnis.geldPunkte)
            for (const [id, p] of Object.entries(x.ergebnis.punkte)) {
                const d = p - (x.ergebnis.geldPunkte[id] ?? 0);
                if (d !== 0)
                    praemien[id] = (praemien[id] ?? 0) + d;
            }
    const praemienText = Object.entries(praemien).filter(([, p]) => p > 0).map(([id, p]) => `${name(id)} ${p}`).join(", ");
    const datum = datumKurz(abend.datum);
    const laufend = laufendePartie(r, abend);
    // Abschließen kann, wer die laufende Partie schreibt (oder jeder, wenn keine läuft).
    const darfAbschliessen = !laufend || app.istHier(laufend.schreibendesGeraet, r.id);
    const teilen = async () => {
        // Geld nur aus den Partien mit Geld: Unterschied zwischen Punkten und Geld-Punkten wie Prämien behandeln.
        const unterschied = Object.fromEntries(Object.keys(punkte).map((id) => [id, (punkte[id] ?? 0) - (geld[id] ?? 0)]));
        const zeilen = andere.map((x) => `${x.modul.name}: ${endstand(x.ergebnis.punkte).map((p) => `${name(p.id)} ${punkteText(p.punkte, true)}`).join(", ")}`);
        const text = [
            ...(liste.length > 0 ? [teilenText(r.name, datum, liste, name, cent || null, unterschied)] : [`${r.name}, ${datum}`]),
            ...zeilen,
            ...(ohneGeld > 0 ? ["Mit KI am Tisch, deshalb ohne Geld."] : []),
        ].join("\n");
        try {
            if (typeof navigator.share === "function") {
                await navigator.share({ text });
                return;
            }
            await navigator.clipboard.writeText(text);
            app.melde("Ergebnis kopiert. Jetzt in die Gruppe einfügen.", "info");
        }
        catch (fehler) {
            if (fehler.name === "AbortError")
                return;
            // Kein Teilen und keine Zwischenablage: Text zum Markieren zeigen.
            app.zeigeBlatt(h("div", { class: "gruppe" }, h("h2", {}, "Ergebnis teilen"), h("textarea", { readonly: true, rows: 6, "aria-label": "Ergebnis", style: "width: 100%; font: inherit" }, text), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen")));
        }
    };
    const abschliessen = async () => {
        await app.festschreiben();
        const aktuell = app.abend(abend.id);
        const summe = aktuell ? abendRechnung(aktuell.runde, aktuell.abend).punkte : punkte;
        if (!await app.speichere("abendAbgeschlossen", { endstand: { ...summe }, ...(cent > 0 ? { punktwertCent: cent } : {}) }, { runde: r.id, abend: abend.id }))
            return;
        // Spec 005: an die eigene Seite, wenn eingerichtet. Fehler stören nie.
        void nachAbschluss(app);
        // Spec 022 A: einmal fragen, ob die Runde jetzt als Datei gesichert wird.
        nachAbschlussFragen(app, r.id);
    };
    const zahlungsListe = cent > 0 ? zahlungen(betraege) : [];
    const inZahlen = teil.length === 1 ? ANSICHTEN[teil[0].partie.spiel].inZahlen?.(teil[0].partie, praemienText) ?? null : null;
    const zurueck = nurPartie || (nur && gesamt.partien.length === 1)
        ? h("a", { class: "knopf", href: `#/partie/${(nur ?? nurPartie).id}` }, "Spielblock")
        : h("a", { class: "knopf", href: `#/abend/${abend.id}`, "data-fokus": "zum-abend" }, "Abend");
    return h("div", { class: "seite" }, filzkopf("Abrechnung", `${r.name} · ${datum}${nurPartie ? ` · ${teil[0].modul.name}` : ""}${abgeschlossen ? " · abgeschlossen" : ""}`, { rechts: zurueck }), meldung(app), 
    // Spec 047: Mit mehreren Partien steht jede kurz darüber, Spiele ohne Geld mit Platzierung.
    teil.length > 1 || andere.length > 0
        ? h("section", { class: "gruppe", "aria-labelledby": "partien-titel" }, h("h2", { id: "partien-titel" }, "Partien"), h("div", { class: "liste", "data-partien": "" }, teil.map((x) => h("a", { href: `#/partie/${x.partie.id}` }, h("span", { class: "eintrag-text" }, h("span", { class: "eintrag-titel" }, `${x.modul.name} · ${x.ergebnis.kurz}`), h("span", { class: "leise" }, endstand(x.ergebnis.punkte, (a, b) => name(a).localeCompare(name(b), "de"))
            .map((p) => `${p.platz}. ${name(p.id)} ${punkteText(p.punkte, true)}`).join(" · ") || "noch keine Spiele"))))), andere.length > 0 && geldTeil.length > 0
            ? h("p", { class: "leise", style: "margin: 0" }, `${[...new Set(andere.map((x) => x.modul.name))].join(" und ")} zählt nicht beim Geld.`) : null)
        : null, geldTeil.length > 0
        ? h("section", { class: "karte", "aria-labelledby": "endstand-titel" }, h("h2", { id: "endstand-titel" }, geldTeil.length < teil.length ? `Endstand ${[...new Set(geldTeil.map((x) => x.modul.name))].join(", ")}` : "Endstand"), h("div", { class: "endstand", role: "list" }, liste.map((p) => h("div", { class: "endstand-zeile", role: "listitem" }, h("span", { class: "platz" }, `${p.platz}.`), h("span", { class: "name kuerzen" }, name(p.id)), h("span", { class: `punkte ${p.punkte > 0 ? "plus" : p.punkte < 0 ? "minus" : ""}` }, punkteText(p.punkte, true)), cent > 0 ? h("span", { class: "betrag", "data-betrag": name(p.id) }, euro(betraege[p.id] ?? 0)) : null))))
        : null, geldTeil.length === 0 ? null
        : mitGeld === 0
            ? h("p", { class: "leise", style: "margin: 0", "data-ohne-geld": "ki" }, "Mit KI am Tisch: nur Punkte, kein Geld.")
            : abgeschlossen || nurPartie
                ? h("p", { class: "leise", style: "margin: 0" }, [
                    abgeschlossen ? (cent > 0 ? `Punktwert ${cent} ct` : "Ohne Geld abgerechnet") : `Vorschau mit ${cent} ct je Punkt. Den Punktwert legt die Abrechnung des Abends fest.`,
                    ohneGeld > 0 ? " Partien mit KI am Tisch zählen nicht beim Geld." : ""
                ].join(""))
                : h("div", { class: "gruppe" }, h("div", { id: "punktwert-titel", style: "font-size: 14px; font-weight: 600" }, "Punktwert"), h("div", { class: "chips", role: "group", "aria-labelledby": "punktwert-titel" }, STUFEN.map((w) => h("button", { class: "wahl", "aria-pressed": String(!eigenerOffen && cent === w), "data-fokus": `pw-${w}`, onclick: () => { eigenerOffen = false; waehle(w); } }, w === 0 ? "ohne Geld" : `${w} ct`)), h("button", { class: "wahl", "aria-pressed": String(eigenerOffen || !STUFEN.includes(cent)), "data-fokus": "pw-eigen", onclick: () => { eigenerOffen = true; app.zeichne(); } }, "eigener")), eigenerOffen || !STUFEN.includes(cent)
                    ? h("div", { class: "zeile" }, h("label", { for: "eigener-punktwert" }, "Cent je Punkt"), h("input", {
                        id: "eigener-punktwert", type: "text", inputmode: "numeric", pattern: "[0-9]*", value: cent || "", "data-fokus": "pw-feld",
                        style: "width: 88px; flex: none",
                        onchange: (e) => {
                            const z = Number.parseInt(e.target.value, 10);
                            waehle(Number.isFinite(z) && z >= 0 ? Math.min(z, 1000) : 0);
                        },
                    }))
                    : null, ohneGeld > 0 ? h("p", { class: "leise", style: "margin: 0" }, "Partien mit KI am Tisch zählen nicht beim Geld.") : null), cent > 0
        ? h("section", { class: "gruppe", "aria-labelledby": "zahlen-titel" }, h("h2", { id: "zahlen-titel" }, "Wer zahlt wem"), zahlungsListe.length === 0
            ? h("p", { class: "leise" }, "Alles ausgeglichen.")
            : h("div", { class: "liste", "data-zahlungen": "" }, zahlungsListe.map((z) => h("div", {}, h("span", { style: "flex-grow: 1" }, `${name(z.von)} → ${name(z.an)}`), h("span", { class: "betrag" }, euro(z.cent))))))
        : null, inZahlen, inZahlen && praemienText && cent > 0 ? h("p", { class: "leise", style: "margin: 0" }, "Prämien zählen im Endstand, aber nicht beim Geld.") : null, h("div", { class: "dehnen" }), abgeschlossen ? erinnerung(app, r) : null, h("button", { class: "knopf", "data-fokus": "teilen", onclick: () => void teilen() }, "Ergebnis teilen"), abgeschlossen
        ? h("a", { class: "knopf haupt", href: `#/runde/${r.id}`, "data-fokus": "zur-runde" }, "Zur Runde")
        : nurPartie
            ? h("a", { class: "knopf", href: `#/abend/${abend.id}/abrechnung`, "data-fokus": "abend-abrechnung" }, "Abrechnung des Abends")
            // Spec 016: Abschließen kann nur das Gerät, das die laufende Partie schreibt (sonst über den Spielblock übernehmen).
            : darfAbschliessen
                ? [h("p", { class: "leise", style: "margin: 0", "data-abschliessen-hinweis": "" }, `Abschließen hält den Endstand fest.${laufend ? ` Die ${spielModul(laufend.spiel).name}-Partie endet damit.` : ""} Danach kommen keine Spiele mehr dazu (wieder aufnehmen geht auf der Seite des Abends).`),
                    h("button", { class: "knopf haupt", "data-fokus": "abschliessen", onclick: () => void abschliessen() }, "Abend abschließen")]
                : [h("p", { class: "leise", style: "margin: 0" }, "Abschließen kann das Gerät, das den Abend schreibt."),
                    h("a", { class: "knopf", href: `#/partie/${laufend.id}`, "data-fokus": "zum-spielblock" }, "Spielblock ansehen")], h("a", { class: "knopf text", href: "#/", "data-fokus": "startseite" }, "Zur Startseite"));
}
//# sourceMappingURL=abrechnung.js.map