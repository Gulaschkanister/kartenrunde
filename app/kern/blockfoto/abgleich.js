// Spec 049: Aus Ansagen und Punkteständen des Blocks die Stiche ableiten, Zeilen gegen die Regeln prüfen und die gelesenen
// Spiele mit der Partie abgleichen. Mit den Sonderkarten der Partie (Spec 052): Mit der Bombe gehört ein Stich niemandem, mit
// der Wolke zählt eine Ansage um 1 verschoben. Ein Spiel, das ohne Sonderkarten aufgeht, gilt als ohne (der Block sagt nichts
// über Bombe oder Wolke); nur wo es allein mit Bombe oder Wolke aufgeht, fragt die Prüfansicht nach. Reiner Kern ohne DOM.
import { wizardGeber, wizardPunkte } from "../wizard.js";
/**
 * Schutzgrenze gegen Ausreißer; sie greift nie. Vollständig aufgezählt sind es höchstens 64 (Bombe) + 12 Wolken × (64 + 64), also
 * gut 1600; die Rückfrage fragt stufenweise (Bombe, Wolke, Stiche), damit die richtige Lesart nie abgeschnitten wird.
 */
const LOESUNGEN_MAX = 5000;
/** Mögliche Stichzahlen eines Spielers in Spiel `nr`: getroffen, oder so viele daneben, wie die Punkte sagen. */
export function sticheMoeglich(ansage, diff, nr) {
    if (!Number.isInteger(ansage) || !Number.isInteger(diff) || ansage < 0 || ansage > nr)
        return [];
    if (diff === 20 + 10 * ansage)
        return [ansage];
    if (diff >= 0 || diff % 10 !== 0)
        return [];
    const k = -diff / 10;
    return [ansage - k, ansage + k].filter((s) => s >= 0 && s <= nr);
}
/**
 * Alle Lesarten einer Zeile. Lesarten ohne Sonderkarten kommen zuerst; gibt es welche, bleiben nur
 * sie. Sonst die mit Bombe oder Wolke, soweit die Partie sie hat (eine Wolke je Spiel, wie im Spielblock von Spec 052).
 */
export function zeileLoesungen(nr, ansagen, diffs, sonder = { bombe: false, wolke: false }) {
    const ergebnis = [];
    const verteile = (moeglich, summe, bombe, wolke) => {
        const suche = (p, rest, bisher) => {
            if (ergebnis.length >= LOESUNGEN_MAX)
                return;
            if (p === moeglich.length) {
                if (rest === 0)
                    ergebnis.push({ stiche: bisher, bombe, ...(wolke ? { wolke } : {}) });
                return;
            }
            for (const s of moeglich[p])
                if (s <= rest)
                    suche(p + 1, rest - s, [...bisher, s]);
        };
        if (summe >= 0)
            suche(0, summe, []);
    };
    const ohne = ansagen.map((a, p) => sticheMoeglich(a, diffs[p], nr));
    verteile(ohne, nr, false);
    if (ergebnis.length)
        return ergebnis;
    if (sonder.bombe)
        verteile(ohne, nr - 1, true);
    if (sonder.wolke) {
        for (let q = 0; q < ansagen.length; q++)
            for (const um of [1, -1]) {
                // Die Wolke verschiebt eine gültige Ansage (0…nr) um 1; eine regelwidrige Ansage rettet sie nicht.
                const a = ansagen[q];
                if (!Number.isInteger(a) || a < 0 || a > nr)
                    continue;
                const neu = a + um;
                if (neu < 0 || neu > nr)
                    continue;
                const mit = ohne.slice();
                mit[q] = sticheMoeglich(neu, diffs[q], nr);
                verteile(mit, nr, false, { spieler: q, um });
                if (sonder.bombe)
                    verteile(mit, nr - 1, true, { spieler: q, um });
            }
    }
    return ergebnis;
}
/** Alle Zeilen prüfen. Die Stände laufen weiter; der Stand vor Spiel 1 ist 0. */
export function pruefeZeilen(spiele, sonder = { bombe: false, wolke: false }) {
    let vor = spiele[0]?.staende.map(() => 0) ?? [];
    return spiele.map((s, i) => {
        const nr = i + 1;
        const diffs = s.staende.map((st, p) => st - vor[p]);
        vor = s.staende;
        const loesungen = zeileLoesungen(nr, s.ansagen, diffs, sonder);
        const sonderkarte = loesungen.some((l) => l.bombe || l.wolke);
        return { nr, diffs, loesungen, regelwidrig: loesungen.length === 0, mehrdeutig: loesungen.length > 1, sonderkarte };
    });
}
/** Die Spieler, deren Stiche sich zwischen den Lesarten unterscheiden (für die Rückfrage). */
export function strittigeSpieler(loesungen) {
    const erste = loesungen[0];
    if (!erste)
        return [];
    return erste.stiche.map((_, p) => p).filter((p) => loesungen.some((l) => l.stiche[p] !== erste.stiche[p]));
}
export const wolkeSchluessel = (l) => (l.wolke ? `${l.wolke.spieler}:${l.wolke.um}` : "keine");
export const lesartSchluessel = (l) => JSON.stringify([l.stiche, l.bombe, l.wolke ?? null]);
/**
 * Die Fragen einer Zeile bis zur ersten offenen, und die Lesart, wenn alle beantwortet sind. Bombe und Wolke werden auch dann
 * gefragt, wenn es nur eine Möglichkeit gibt (Entscheidung 5: Sonderkarten bestätigen lassen).
 */
export function lesartFragen(loesungen, wahl = {}) {
    const fragen = [];
    let rest = [...loesungen];
    if (!rest.length)
        return { fragen };
    if (rest.some((l) => l.bombe)) {
        const optionen = [...new Set(rest.map((l) => l.bombe))].sort((a, b) => Number(a) - Number(b));
        const gewaehlt = wahl.bombe !== undefined && optionen.includes(wahl.bombe) ? wahl.bombe : undefined;
        fragen.push({ art: "bombe", optionen, ...(gewaehlt !== undefined ? { gewaehlt } : {}) });
        if (gewaehlt === undefined)
            return { fragen };
        rest = rest.filter((l) => l.bombe === gewaehlt);
    }
    if (rest.some((l) => l.wolke)) {
        const optionen = [...new Set(rest.map(wolkeSchluessel))].sort((a, b) => (a === "keine" ? -1 : b === "keine" ? 1 : a.localeCompare(b)));
        const gewaehlt = wahl.wolke !== undefined && optionen.includes(wahl.wolke) ? wahl.wolke : undefined;
        fragen.push({ art: "wolke", optionen, ...(gewaehlt !== undefined ? { gewaehlt } : {}) });
        if (gewaehlt === undefined)
            return { fragen };
        rest = rest.filter((l) => wolkeSchluessel(l) === gewaehlt);
    }
    if (rest.length > 1) {
        const gewaehlt = rest.find((l) => lesartSchluessel(l) === wahl.stiche);
        fragen.push({ art: "stiche", optionen: rest, strittig: strittigeSpieler(rest), ...(gewaehlt ? { gewaehlt: wahl.stiche } : {}) });
        return gewaehlt ? { fragen, loesung: gewaehlt } : { fragen };
    }
    return { fragen, loesung: rest[0] };
}
// ---------- Abgleich mit der Partie ----------
/**
 * Ist ein Spiel schon eingetragen, und wenn ja, gleich? Verglichen wird je Spiel (nicht am laufenden Stand): gleiche Ansagen und
 * gleiche Punkte in diesem Spiel heißt gleich (AK6), auch wenn die Stiche bei gleichen Punkten anders verteilt sein könnten –
 * dann gilt das Eingetragene, das jemand mit Wissen getippt hat.
 */
export function vergleicheSpiel(bisher, spieler, ansagen, diffs) {
    if (!bisher)
        return "neu";
    return spieler.every((id, q) => bisher.ansagen[id] === ansagen[q] && bisher.punkte[id] === diffs[q]) ? "gleich" : "abweichend";
}
/** Das Ereignis eines Spiels vom Foto: `spieler` in der Reihenfolge der Spalten, Wolke über die Spalte der Lesart. */
export function rundeDatenAus(partie, spieler, nr, ansagen, l) {
    const ansagenJe = {}, sticheJe = {};
    spieler.forEach((id, p) => { ansagenJe[id] = ansagen[p]; sticheJe[id] = l.stiche[p]; });
    const wolkeId = l.wolke ? spieler[l.wolke.spieler] : undefined;
    return {
        nr, geber: wizardGeber(partie.spieler, partie.ersterGeber, nr), ansagen: ansagenJe, stiche: sticheJe, herkunft: "foto",
        ...(l.wolke && wolkeId ? { wolke: { spielerId: wolkeId, um: l.wolke.um } } : {}),
    };
}
/** Punkte, die die Projektion aus Ansage, Stichen und Wolke rechnet: muss zur Differenz auf dem Block passen. */
export function punkteAus(ansagen, l) {
    return ansagen.map((a, p) => wizardPunkte(a + (l.wolke?.spieler === p ? l.wolke.um : 0), l.stiche[p]));
}
//# sourceMappingURL=abgleich.js.map