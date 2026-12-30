// Spec 047: Spiele als Module. Runde, Abend, Abgleich, Sicherung und Export fragen diese Liste statt „ist das Wizard?“.
// Ein neues Spiel bekommt hier seinen Eintrag, in `start.ts` seine Startprüfung und in der Projektion seinen Projizierer.
import { OHNE_SONDERKARTEN, wizardRangfolge } from "../wizard.js";
function vorn(summen) {
    const werte = Object.values(summen);
    if (werte.length === 0)
        return [];
    const max = Math.max(...werte);
    return Object.entries(summen).filter(([, w]) => w === max).map(([id]) => id);
}
const DOPPELKOPF = {
    id: "doppelkopf",
    name: "Doppelkopf",
    plaetze: { min: 4, max: 4, ki: true },
    live: true,
    beschreibung: "Einer trägt die Spiele ein",
    beschreibungLive: "Karten in der App, jeder am eigenen Handy",
    geld: true,
    ergebnis(p) {
        const d = p;
        const gueltig = d.spiele.filter((s) => !s.verworfen).length;
        const geld = {};
        for (const [id, w] of Object.entries(d.summen))
            geld[id] = w - (d.praemien[id] ?? 0);
        return {
            punkte: d.summen, ...(d.kiPlatz ? {} : { geldPunkte: geld }), fertig: d.abgeschlossen,
            kurz: gueltig === 1 ? "1 Spiel" : `${gueltig} Spiele`, vorn: gueltig > 0 ? vorn(d.summen) : [],
        };
    },
    konflikte: (p) => p.konflikte.length,
    spieler: (p) => p.plaetze.flatMap((x) => (x.art === "mensch" ? [x.spielerId] : [])),
};
const WIZARD = {
    id: "wizard",
    name: "Wizard",
    plaetze: { min: 3, max: 6, ki: false },
    live: false,
    beschreibung: "3 bis 6 Spieler, einer trägt ein",
    geld: false,
    ergebnis(p) {
        const w = p;
        const gespielt = w.runden.length;
        const kurz = w.beendet && !w.vorzeitig ? `${w.rundenZahl} Spiele` : w.beendet ? `vorzeitig beendet nach ${gespielt} von ${w.rundenZahl}` : `Spiel ${w.naechsteNr} von ${w.rundenZahl}`;
        const erste = gespielt > 0 ? wizardRangfolge(w).filter((x) => x.rang === 1).map((x) => x.spielerId) : [];
        return { punkte: w.summen, fertig: w.beendet, kurz, vorn: erste };
    },
    konflikte: (p) => (p.widerspruechlich ? 1 : 0),
    spieler: (p) => [...p.spieler],
};
/** Alle Spiele in der Reihenfolge der Spielwahl. */
export const SPIELE = [DOPPELKOPF, WIZARD];
export function spielModul(id) {
    return SPIELE.find((m) => m.id === id) ?? DOPPELKOPF;
}
/** Partien eines Abends in der Reihenfolge ihres Beginns (ohne verworfene). */
export function partienDesAbends(runde, abend) {
    return abend.partien.map((id) => runde.partien[id]).filter((p) => p !== undefined && !p.verworfen);
}
/** Die laufende Partie eines Abends (höchstens eine): die zuletzt begonnene, solange sie nicht beendet ist. */
export function laufendePartie(runde, abend) {
    if (abend.abgeschlossen || abend.verworfen)
        return undefined;
    const letzte = partienDesAbends(runde, abend).at(-1);
    return letzte && !spielModul(letzte.spiel).ergebnis(letzte).fertig ? letzte : undefined;
}
/**
 * Spec 047: Wie die laufende Partie endet, wenn eine neue beginnt. Eine Wizard-Partie ohne eingetragenes Spiel lässt sich nicht
 * abschließen (Bezugsprüfung); sie wird verworfen und lässt sich im Menü wieder gültig machen (Spiellogik 048).
 */
export function partieEnde(p) {
    if (p.spiel === "wizard" && p.runden.length === 0)
        return { typ: "partieVerworfen", daten: { verworfen: true, grund: "Ohne Spiel beendet" } };
    return { typ: "partieAbgeschlossen", daten: { endstand: { ...spielModul(p.spiel).ergebnis(p).punkte } } };
}
/** Spec 047: Partien eines Spiels in einer Runde (für Statistik und Kennzahlen). */
export function partienVon(runde, spiel) {
    return Object.values(runde.partien).filter((p) => p.spiel === spiel);
}
/** Spec 052: Sonderkarten der zuletzt begonnenen Wizard-Partie der Runde (auch beendet, nicht verworfen); sonst Grundspiel. */
export function letzteWizardSonderkarten(runde) {
    const abende = Object.values(runde.abende).sort((a, b) => a.begonnen.localeCompare(b.begonnen));
    const reihe = abende.flatMap((a) => a.partien);
    const letzte = partienVon(runde, "wizard").filter((p) => !p.verworfen).sort((a, b) => reihe.indexOf(a.id) - reihe.indexOf(b.id)).at(-1);
    return { ...(letzte?.sonderkarten ?? OHNE_SONDERKARTEN) };
}
/** Spiele, die eine Runde schon gespielt hat (nicht verworfene Partien), in der Reihenfolge von `SPIELE`. */
export function gespielteSpiele(runde) {
    const da = new Set(Object.values(runde.partien).filter((p) => !p.verworfen).map((p) => p.spiel));
    return SPIELE.filter((m) => da.has(m.id));
}
/** Spec 047: Abrechnung des Abends. Endstand und Geld summieren die Partien der Spiele mit Geld. */
export function abendRechnung(runde, abend) {
    const partien = partienDesAbends(runde, abend).map((partie) => {
        const modul = spielModul(partie.spiel);
        return { partie, modul, ergebnis: modul.ergebnis(partie) };
    });
    const punkte = {};
    const geldPunkte = {};
    let ohneGeld = 0, mitGeld = 0;
    for (const { modul, ergebnis } of partien) {
        if (!modul.geld)
            continue;
        for (const [id, p] of Object.entries(ergebnis.punkte))
            punkte[id] = (punkte[id] ?? 0) + p;
        if (!ergebnis.geldPunkte) {
            ohneGeld++;
            continue;
        }
        mitGeld++;
        for (const [id, p] of Object.entries(ergebnis.geldPunkte))
            geldPunkte[id] = (geldPunkte[id] ?? 0) + p;
    }
    return { partien, punkte, geldPunkte, ohneGeld, mitGeld };
}
//# sourceMappingURL=index.js.map