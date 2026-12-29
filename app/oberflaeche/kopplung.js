// Spec 051: Homepage per QR-Code koppeln – Weg `#/homepage-koppeln?…`, Rückfrage, Speichern, Empfang prüfen.
import { h } from "./dom.js";
import { einstellungen, setzeExportMeldung } from "./ansichten/einstellungen.js";
import { exportEinstellung, ladeExport, speichereExport, verbindungPruefen } from "./export.js";
import { KOPPELN_UNGUELTIG, kopplungAus } from "../netz/kopplung.js";
/** Den Schlüssel sofort aus Adresszeile und Verlauf nehmen: Der aktuelle Eintrag wird durch die Einstellungen ersetzt. */
function ankerErsetzen() {
    history.replaceState(history.state, "", `${location.pathname}${location.search}#/einstellungen`);
}
/** Einen Kopplungs-Anker auswerten (aus der Adresszeile oder aus dem Scanner): Rückfrage oder Meldung. */
export async function oeffneKopplung(app, anker, ausScan = false) {
    const k = kopplungAus(anker);
    if (!k.ok) {
        app.melde(KOPPELN_UNGUELTIG);
        return;
    }
    // Beim Kaltstart (Kamera öffnet den Link) ist die Einrichtung noch nicht geladen; die Rückfrage muss eine bisherige Homepage nennen.
    if (exportEinstellung() === undefined)
        await ladeExport(app).catch(() => undefined);
    if (exportEinstellung() === undefined) {
        app.melde("Koppeln geht gerade nicht: Kartenrunde kann die Einstellungen nicht lesen. Die App neu öffnen und den QR-Code noch einmal öffnen.");
        return;
    }
    app.zeigeBlatt(koppelnBlatt(app, k, ausScan));
}
/** Aus dem Scanner: zu den Einstellungen (pushState, kein hashchange, der das Blatt schließen würde), dann die Rückfrage. */
export function kopplungNachScan(app, anker) {
    app.zeigeBlatt(null);
    history.pushState(history.state, "", `${location.pathname}${location.search}#/einstellungen`);
    app.zeichne();
    void oeffneKopplung(app, anker, true);
}
/** Weg `#/homepage-koppeln?…`: Werte lesen, Adresse sofort ersetzen, Einstellungen zeigen, Rückfrage darüber. */
export const kopplungAnsicht = (app) => {
    const anker = location.hash;
    ankerErsetzen();
    queueMicrotask(() => void oeffneKopplung(app, anker));
    return einstellungen(app, ["einstellungen"]);
};
function hostVon(adresse) {
    try {
        return new URL(adresse).host;
    }
    catch {
        return adresse;
    }
}
function koppelnBlatt(app, k, ausScan) {
    const vorher = exportEinstellung();
    const ersetzt = vorher && vorher.adresse.trim() && hostVon(vorher.adresse) !== k.host ? hostVon(vorher.adresse) : null;
    return h("div", { class: "gruppe", "data-koppeln": "" }, h("h2", {}, "Homepage koppeln?"), h("p", { style: "margin: 0" }, "Kartenrunde sendet eure Spiele (auch die bisherigen) an ", h("strong", { "data-koppeln-host": "", style: "overflow-wrap: anywhere" }, k.host), " und holt von dort Profilbilder.", ersetzt ? ` Die bisherige Homepage ${ersetzt} wird ersetzt.` : ""), h("button", { class: "knopf haupt", "data-fokus": "koppeln-ja", onclick: () => void koppeln(app, k) }, "Koppeln"), 
    // Aus dem Scanner zurück zur Startseite, von wo gescannt wurde.
    h("button", { class: "knopf text", "data-erstfokus": "", onclick: () => { app.zeigeBlatt(null); if (ausScan)
            history.back(); } }, "Abbrechen"));
}
async function koppeln(app, k) {
    app.zeigeBlatt(null);
    try {
        await speichereExport(app, { adresse: k.adresse, schluessel: k.schluessel, auto: exportEinstellung()?.auto ?? true });
    }
    catch {
        app.melde("Koppeln hat nicht geklappt: Kartenrunde konnte nichts speichern. Den QR-Code noch einmal öffnen.");
        return;
    }
    setzeExportMeldung("Gekoppelt. Kartenrunde prüft den Empfang …", false);
    app.zeichne();
    zeigeExport();
    const fehler = await verbindungPruefen(app);
    setzeExportMeldung(fehler ? `Gekoppelt mit ${k.host}. ${fehler}` : `Gekoppelt mit ${k.host}. Empfang klappt.`, !!fehler);
    app.zeichne();
    zeigeExport();
}
/** Ergebnis sichtbar machen: Der Abschnitt „Export an die Homepage“ steht weit unten in den Einstellungen. */
function zeigeExport() {
    document.querySelector("[data-export]")?.scrollIntoView({ block: "start" });
}
//# sourceMappingURL=kopplung.js.map