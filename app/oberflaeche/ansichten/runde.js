// Runde (Spec 048, Mockup 3): Hauptaktion „Abend beginnen“ oben, darunter die Abende mit ihren Partien, die Spieler und die
// Sicherung. Spec 047: Eine Runde hat kein festes Spiel; gespielt wird, was die Spielwahl anbietet.
import { leseLokal, schreibeLokal } from "../app.js";
import { filzkopf, gleichaufText, homeHinweis, kopf, meldung, spielerAnlegenBlatt, spielerBlatt, spielerName } from "../bausteine.js";
import { datumKurz, h, punkteText } from "../dom.js";
import { avatar } from "../profilbilder.js";
import { sicherungsBereich } from "../sicherung.js";
import { euro } from "../../kern/abrechnung.js";
import { abendRechnung, laufendePartie } from "../../kern/spiele/index.js";
import { spielWahlBlatt } from "./abend.js";
let ausgeblendeteZeigen = false;
/** Spec 018: Nach „Runde anlegen“ öffnet die Runde einmal die Spielwahl. */
export const WIE_SPIELT_IHR = "kartenrunde.wieSpieltIhr";
export function runde(app, teile) {
    const rundeId = teile[1] ?? "";
    const r = app.runde(rundeId);
    if (!r)
        return h("div", { class: "seite" }, kopf("Runde nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    if (leseLokal(WIE_SPIELT_IHR) === r.id) {
        schreibeLokal(WIE_SPIELT_IHR, null);
        queueMicrotask(() => app.zeigeBlatt(spielWahlBlatt(app, r.id)));
    }
    const spieler = Object.values(r.spieler).filter((s) => !s.zusammengefuehrtIn).sort((a, b) => a.name.localeCompare(b.name, "de"));
    const sichtbar = spieler.filter((s) => !s.ausgeblendet || ausgeblendeteZeigen);
    const anzahlAusgeblendet = spieler.filter((s) => s.ausgeblendet).length;
    const aktive = spieler.filter((s) => !s.ausgeblendet).length;
    const abende = Object.values(r.abende).filter((a) => !a.verworfen).sort((a, b) => b.begonnen.localeCompare(a.begonnen) || (a.id < b.id ? 1 : -1));
    // Ein offener Abend wird fortgesetzt, auch wenn ein anderes Gerät dessen Partie schreibt (dann zum Ansehen).
    const offen = app.offenerAbend(r.id, true) ?? app.offenerAbend(r.id);
    return h("div", { class: "seite" }, filzkopf(r.name, `Runde · ${aktive} Spieler`, { motiv: true, aktionen: [h("a", { class: "knopf", href: "#/", "data-fokus": "startseite" }, "Startseite"), h("a", { class: "knopf", href: `#/runde/${r.id}/statistik`, "data-fokus": "statistik" }, "Statistik")] }), homeHinweis(app), meldung(app), 
    // Spec 048 AK1: Läuft hier eine Partie, ist „Weiterspielen“ ein Tipp – wie auf der Startseite.
    offen?.laufend && app.istHier(offen.laufend.schreibendesGeraet, r.id)
        ? h("a", { class: "knopf haupt", href: `#/partie/${offen.laufend.id}`, "data-fokus": "weiterspielen" }, "Weiterspielen")
        : offen
            ? h("a", { class: "knopf haupt", href: `#/abend/${offen.abend.id}`, "data-fokus": "abend" }, "Abend fortsetzen")
            : h("button", { class: "knopf haupt", "data-fokus": "abend", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(spielWahlBlatt(app, r.id)) }, "Abend beginnen"), h("section", { class: "gruppe", "aria-labelledby": "abende-titel" }, h("h2", { id: "abende-titel" }, "Abende"), abende.length === 0
        ? h("p", { class: "leise" }, "Noch keine Abende.")
        : h("div", { class: "liste", "data-abende": "" }, abende.map((a) => abendZeile(r, a)))), h("section", { class: "gruppe", "aria-labelledby": "spieler-titel" }, h("h2", { id: "spieler-titel" }, "Spieler"), h("div", { class: "chips" }, sichtbar.map((s) => h("button", {
        class: `chip${s.ausgeblendet ? " ausgeblendet" : ""}${avatar(s.id) ? " mit-avatar" : ""}`, "data-fokus": `spieler-${s.id}`, "aria-haspopup": "dialog",
        onclick: () => app.zeigeBlatt(spielerBlatt(app, r, s.id, true)),
    }, avatar(s.id, "klein"), s.name)), h("button", { class: "chip neu", "data-fokus": "spieler-anlegen", onclick: () => app.zeigeBlatt(spielerAnlegenBlatt(app, r)) }, "+ Spieler anlegen")), h("div", { class: "leise" }, spieler.length > 0 ? "Antippen zum Umbenennen, für Statistik oder Ausblenden" : "Lege die Spieler eurer Runde an, für Doppelkopf mindestens vier, für Wizard drei.", anzahlAusgeblendet > 0
        ? [" · ", h("button", { class: "knopf text leise", style: "min-height: 0", onclick: () => { ausgeblendeteZeigen = !ausgeblendeteZeigen; app.zeichne(); } }, ausgeblendeteZeigen ? "ausgeblendete verbergen" : `${anzahlAusgeblendet} ausgeblendet`)]
        : null)), sicherungsBereich(app, r));
}
/** Ein Abend in der Liste: Datum, Partien kurz, rechts das Geld des Besten (sonst seine Punkte oder der Sieger). */
function abendZeile(r, a) {
    const rechnung = abendRechnung(r, a);
    const partien = rechnung.partien.map((x) => (x.modul.geld ? `${x.modul.name} ${x.ergebnis.kurz}` : x.modul.name)).join(" · ") || "noch keine Partie";
    const laeuft = !a.abgeschlossen;
    const cent = a.abgeschlossen ? a.punktwertCent ?? 0 : 0;
    const bester = (werte) => Object.entries(werte).sort((x, y) => y[1] - x[1])[0];
    // Wie auf der Seite des Abends: Liegen mehrere vorn gleichauf, steht kein einzelner Name da.
    const gleichauf = (werte) => { const w = Object.values(werte).sort((x, y) => y - x); return w.length > 1 && w[0] === w[1] && w.some((x) => x !== 0); };
    const geld = cent > 0 && !gleichauf(rechnung.geldPunkte) ? bester(rechnung.geldPunkte) : undefined;
    const punkte = !geld && !(cent > 0) && !gleichauf(rechnung.punkte) ? bester(rechnung.punkte) : undefined;
    const vornGleich = !geld && !punkte && (cent > 0 ? gleichauf(rechnung.geldPunkte) : gleichauf(rechnung.punkte));
    const letzte = rechnung.partien.at(-1)?.ergebnis.vorn;
    const sieger = !geld && !punkte && letzte?.length === 1 ? letzte[0] : undefined;
    return h("a", { href: `#/abend/${a.id}`, "data-abend": a.id }, h("span", { class: "eintrag-text" }, h("span", { class: "eintrag-titel" }, datumKurz(a.datum)), h("span", { class: "leise" }, `${partien}${laeuft ? (laufendePartie(r, a) ? " · läuft" : " · offen") : ""}`)), geld ? [h("span", { class: "leise" }, spielerName(r, geld[0])), h("span", { class: "zahl", style: "min-width: 56px; text-align: right; font-weight: 600" }, euro(geld[1] * cent))]
        : punkte ? [h("span", { class: "leise" }, spielerName(r, punkte[0])), h("span", { class: "zahl stand" }, punkteText(punkte[1], true))]
            : vornGleich ? h("span", { class: "leise" }, gleichaufText(cent > 0 ? rechnung.geldPunkte : rechnung.punkte))
                : sieger ? h("span", { class: "leise" }, spielerName(r, sieger))
                    : null);
}
//# sourceMappingURL=runde.js.map