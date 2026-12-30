// Spec 047: Formprüfung von `partieBegonnen` je Spiel. Neue Spiele bekommen hier ihren Eintrag (Teil des Spiel-Moduls).
import { ganzzahl, istObjekt, plaetze, profil } from "../form.js";
import { WIZARD_KARTEN, WIZARD_KARTEN_MAX } from "../wizard.js";
/** Wizard: 3–6 Menschen, Plätze 1…n in Sitzreihenfolge, erster Geber als Index. */
function wizardPlaetze(wert) {
    if (!Array.isArray(wert) || wert.length < 3 || wert.length > 6)
        return ["plaetze: 3 bis 6 Spieler"];
    const fehler = [];
    const ids = new Set();
    wert.forEach((p, i) => {
        if (!istObjekt(p) || p["art"] !== "mensch" || typeof p["spielerId"] !== "string" || p["spielerId"].length === 0) {
            fehler.push(`plaetze[${i}]: nur Menschen mit Spieler-ID`);
            return;
        }
        if (p["platz"] !== i + 1)
            fehler.push(`plaetze[${i}].platz: muss ${i + 1} sein`);
        if (ids.has(p["spielerId"]))
            fehler.push("plaetze: enthält einen Spieler doppelt");
        ids.add(p["spielerId"]);
    });
    return fehler;
}
/** Spec 052: optionale Sonderkarten { karten 60–69, bombe, wolke }. */
function sonderkarten(wert) {
    if (wert === undefined)
        return [];
    if (!istObjekt(wert))
        return ["start.sonderkarten: muss ein Objekt sein"];
    const fehler = ganzzahl(wert, "karten", WIZARD_KARTEN, WIZARD_KARTEN_MAX).map((m) => `start.sonderkarten.${m}`);
    for (const k of ["bombe", "wolke"])
        if (typeof wert[k] !== "boolean")
            fehler.push(`start.sonderkarten.${k}: muss wahr oder falsch sein`);
    if (Object.keys(wert).some((k) => !["karten", "bombe", "wolke"].includes(k)))
        fehler.push("start.sonderkarten: nur karten, bombe und wolke");
    return fehler;
}
const START = {
    doppelkopf: (modus, pl, start) => {
        const fehler = [...plaetze(pl), ...profil(start["profil"]), ...ganzzahl(start, "ersteVorhand", 1, 4).map((m) => `start.${m}`)];
        if (modus === "schreiber" && Array.isArray(pl) && pl.some((p) => istObjekt(p) && p["art"] === "ki"))
            fehler.push("plaetze: im Schreiber sitzen nur Menschen am Tisch");
        return fehler;
    },
    wizard: (modus, pl, start) => {
        const fehler = wizardPlaetze(pl);
        if (modus !== "schreiber")
            fehler.push("modus: Wizard gibt es nur zum Mitschreiben");
        if (Array.isArray(pl))
            fehler.push(...ganzzahl(start, "ersterGeber", 0, Math.max(0, pl.length - 1)).map((m) => `start.${m}`));
        fehler.push(...sonderkarten(start["sonderkarten"]));
        return fehler;
    },
};
/** Ist das die Kennung eines bekannten Spiel-Moduls? */
export function istSpiel(spiel) {
    return typeof spiel === "string" && Object.hasOwn(START, spiel);
}
export function pruefeStart(spiel, modus, pl, start) {
    const p = typeof spiel === "string" && Object.hasOwn(START, spiel) ? START[spiel] : undefined;
    return p ? p(modus, pl, start) : [`spiel: unbekanntes Spiel „${String(spiel)}“`];
}
//# sourceMappingURL=start.js.map