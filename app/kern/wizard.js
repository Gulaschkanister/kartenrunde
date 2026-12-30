// Wizard als Schreiber (Spec 026): Wertung nach der Grundregel, Partie aus Ereignissen, Kennzahlen.
// Quelle der Regeln: Wikipedia „Wizard (Spiel)“, Abschnitte „Spielverlauf“, „Bewertung und Buchführung“, „Spiel-Ende“.
// Spec 052: Sonderkarten Bombe, Wolke und Kartenzahl (AMIGO, Wizard 30-Jahre-Edition, Spielregel 02601, S. 8–10).
// Reiner Kern ohne DOM.
/** 60 Karten im Grundspiel. */
export const WIZARD_KARTEN = 60;
/** Spec 052: mit allen neun Sonderkarten der 30-Jahre-Edition höchstens 69 Karten. */
export const WIZARD_KARTEN_MAX = 69;
export const WIZARD_MIN_SPIELER = 3;
export const WIZARD_MAX_SPIELER = 6;
/** Höchste Zahl an Spielen einer Partie (69 Karten, 3 Spieler). */
export const WIZARD_RUNDEN_MAX = Math.floor(WIZARD_KARTEN_MAX / WIZARD_MIN_SPIELER);
export const OHNE_SONDERKARTEN = Object.freeze({ karten: WIZARD_KARTEN, bombe: false, wolke: false });
/** Rundenzahl einer Partie: Karten ÷ Spieler, abgerundet (60 Karten: 3 → 20, 4 → 15, 5 → 12, 6 → 10; 66 Karten, 6 → 11). */
export function wizardRunden(spielerZahl, karten = WIZARD_KARTEN) {
    return Math.floor(karten / spielerZahl);
}
/** Punkte eines Spielers: richtig 20 + 10 je Stich, sonst −10 je Stich Abweichung. */
export function wizardPunkte(ansage, stiche) {
    return ansage === stiche ? 20 + 10 * stiche : -10 * Math.abs(ansage - stiche);
}
/** Spec 052: Ansagen nach der Wolke (die betroffene Ansage um ±1 geändert). Ohne Wolke unverändert. */
export function ansagenMitWolke(ansagen, wolke) {
    const ergebnis = { ...ansagen };
    if (wolke && Object.hasOwn(ergebnis, wolke.spielerId))
        ergebnis[wolke.spielerId] = ergebnis[wolke.spielerId] + wolke.um;
    return ergebnis;
}
/**
 * Wertung einer Runde nach der Grundregel. Reine Funktion. Mit Wolke (Spec 052) zählt die geänderte Ansage.
 * Spieler ohne Ansage oder ohne Stichzahl bekommen keinen Eintrag.
 */
export function wertungWizard(ansagen, stiche, wolke) {
    const punkte = {};
    for (const [id, ansage] of Object.entries(ansagenMitWolke(ansagen, wolke))) {
        const s = stiche[id];
        if (s !== undefined)
            punkte[id] = wizardPunkte(ansage, s);
    }
    return punkte;
}
/** Wer gibt in Runde `nr`? Der Geber wechselt reihum in Sitzreihenfolge. */
export function wizardGeber(spieler, ersterGeber, nr) {
    return spieler[(ersterGeber + nr - 1) % spieler.length];
}
/**
 * Prüft die Eingabe einer Runde (Spec 026 C). Liefert Hinweise für die Oberfläche, leer heißt gültig.
 * `nurAnsagen`: im ersten Schritt gibt es noch keine Stiche.
 */
export function pruefeWizardRunde(spieler, karten, ansagen, stiche, sonder = OHNE_SONDERKARTEN, wolke) {
    const fehler = [];
    const zahl = (w) => typeof w === "number" && Number.isInteger(w) && w >= 0 && w <= karten;
    if (spieler.some((id) => !zahl(ansagen[id])))
        fehler.push(`Jede Ansage liegt zwischen 0 und ${karten}.`);
    if (Object.keys(ansagen).some((id) => !spieler.includes(id)))
        fehler.push("Eine Ansage gehört zu keinem Spieler der Partie.");
    if (stiche) {
        if (spieler.some((id) => !zahl(stiche[id])))
            fehler.push(`Jede Stichzahl liegt zwischen 0 und ${karten}.`);
        else if (Object.keys(stiche).some((id) => !spieler.includes(id)))
            fehler.push("Eine Stichzahl gehört zu keinem Spieler der Partie.");
        else {
            const summe = spieler.reduce((s, id) => s + stiche[id], 0);
            // Spec 052: Mit der Bombe gehört ein Stich niemandem.
            const mindestens = sonder.bombe ? Math.max(0, karten - 1) : karten;
            if (summe < mindestens)
                fehler.push(mindestens - summe === 1 ? "Es fehlt 1 Stich." : `Es fehlen ${mindestens - summe} Stiche.`);
            if (summe > karten)
                fehler.push(`${summe - karten} ${summe - karten === 1 ? "Stich" : "Stiche"} zu viel: Spiel ${karten} hat ${karten} ${karten === 1 ? "Stich" : "Stiche"}.`);
        }
    }
    if (wolke !== undefined)
        fehler.push(...pruefeWolke(spieler, karten, ansagen, sonder, wolke, stiche));
    return fehler;
}
/** Spec 052: Wolke nur, wenn die Partie sie hat, für einen Spieler der Partie, um ±1, geänderte Ansage 0…Kartenzahl. */
function pruefeWolke(spieler, karten, ansagen, sonder, wolke, stiche) {
    if (!sonder.wolke)
        return ["In dieser Partie spielt ihr ohne Wolke."];
    const w = wolke;
    if (typeof w !== "object" || w === null || typeof w.spielerId !== "string" || !spieler.includes(w.spielerId))
        return ["Die Wolke gehört zu keinem Spieler der Partie."];
    if (w.um !== 1 && w.um !== -1)
        return ["Die Wolke ändert eine Ansage um +1 oder −1."];
    const neu = (ansagen[w.spielerId] ?? 0) + w.um;
    if (neu < 0 || neu > karten)
        return [`Mit der Wolke liegt die Ansage zwischen 0 und ${karten}. Wolke ändern oder Ansage anpassen.`];
    // Nicht geprüft: ob der Gewinner der Wolke einen Stich hat. Nach der Anleitung hat er ihn, ein echter Block der Runde (Spike 045,
    // Block 3 Spiel 3) zeigt aber eine Wolke ohne Stich; das bleibt eine Frage an die Runde (Spec 052, Prüfprotokoll).
    return [];
}
/** Spec 052: Ist die Wolke einer eingelesenen Runde gültig? (Die Projektion prüft selbst, Sicherung und Abgleich prüfen keinen Bezug.) */
export function wolkeGueltig(spieler, karten, ansagen, stiche, sonder, wolke) {
    return wolke !== undefined && pruefeWolke(spieler, karten, ansagen, sonder, wolke, stiche).length === 0;
}
/** Spec 052: Stimmt die Stichsumme nur mit der Bombe (ein Stich weniger)? Für den Hinweis beim Eintragen. */
export function bombeImSpiel(spieler, karten, stiche, sonder) {
    return sonder.bombe && karten > 0 && spieler.reduce((s, id) => s + (stiche[id] ?? 0), 0) === karten - 1;
}
/** Spec 052: Sonderkarten aus `partieBegonnen.start` lesen; fehlt das Feld, gilt das Grundspiel. */
export function sonderkartenAus(start) {
    const s = start?.sonderkarten;
    if (typeof s !== "object" || s === null)
        return { ...OHNE_SONDERKARTEN };
    const karten = typeof s.karten === "number" && Number.isInteger(s.karten) && s.karten >= WIZARD_KARTEN && s.karten <= WIZARD_KARTEN_MAX ? s.karten : WIZARD_KARTEN;
    return { karten, bombe: s.bombe === true, wolke: s.wolke === true };
}
/** Nur die Spieler der Partie: Fremde Schlüssel aus eingelesenen Ereignissen zählen nicht. */
function nurPartie(spieler, werte) {
    const ergebnis = {};
    for (const id of spieler)
        if (Object.hasOwn(werte, id))
            ergebnis[id] = werte[id];
    return ergebnis;
}
/**
 * Baut eine Partie aus ihren (nach seq sortierten, ausgewerteten) Ereignissen. Ohne Beginn: undefined. `abend` liefert Kennung und
 * Tag des Abends; `abendZu`: Der Abend ist beendet, dann ist es die Partie auch (Spec 047).
 */
export function projiziereWizardPartie(id, sortiert, aufloesen = (x) => x, abend = { id: "", datum: "", zu: false }) {
    let partie;
    let abgeschlossen = false;
    const runden = new Map();
    for (const e of sortiert) {
        if (e.typ === "partieBegonnen") {
            if (partie)
                continue;
            const d = e.daten;
            const spieler = d.plaetze.map((p) => p.spielerId ?? "");
            const sonderkarten = sonderkartenAus(d.start);
            partie = {
                spiel: "wizard", abend: abend.id,
                id, datum: abend.datum, spieler, ersterGeber: d.start.ersterGeber, sonderkarten, rundenZahl: wizardRunden(spieler.length, sonderkarten.karten),
                runden: [], summen: {}, naechsteNr: 1, beendet: false, vorzeitig: false, verworfen: false,
                schreibendesGeraet: e.geraet, hoechsteSeq: 0, widerspruechlich: false,
            };
            continue;
        }
        if (!partie)
            continue;
        if (e.typ === "wizardAngesagt") {
            const d = e.daten;
            if (!runden.has(d.nr))
                partie.angesagt = { nr: d.nr, ansagen: nurPartie(partie.spieler, d.ansagen) };
        }
        else if (e.typ === "wizardRunde" || e.typ === "wizardRundeKorrigiert") {
            const d = e.daten;
            if (d.nr < 1 || d.nr > partie.rundenZahl)
                continue;
            const vorher = runden.get(d.nr);
            if (e.typ === "wizardRundeKorrigiert" && !vorher)
                continue;
            const ansagen = nurPartie(partie.spieler, d.ansagen);
            const stiche = nurPartie(partie.spieler, d.stiche);
            // Spec 052: Sicherung und Abgleich prüfen keinen Bezug. Eine Summe, die nicht zur Partie passt (eins zu wenig ohne Bombe),
            // zählt deshalb hier nicht; eine Wolke nur in einer Partie mit Wolke, für einen ihrer Spieler, mit Ansage 0…nr.
            // Wie die Formprüfung vor Spec 052: Summe über alle Einträge des Ereignisses; eins weniger nur mit Bombe.
            const summe = Object.values(d.stiche).reduce((s, x) => s + x, 0);
            if (summe === d.nr - 1 && !partie.sonderkarten.bombe)
                continue;
            const wolke = wolkeGueltig(partie.spieler, d.nr, ansagen, stiche, partie.sonderkarten, d.wolke)
                ? { spielerId: d.wolke.spielerId, um: d.wolke.um } : undefined;
            runden.set(d.nr, {
                nr: d.nr, karten: d.nr, geber: wizardGeber(partie.spieler, partie.ersterGeber, d.nr), ansagen, stiche, ...(wolke ? { wolke } : {}),
                punkte: wertungWizard(ansagen, stiche, wolke), korrigiert: e.typ === "wizardRundeKorrigiert" || (vorher?.korrigiert ?? false),
            });
            if (partie.angesagt?.nr === d.nr)
                delete partie.angesagt;
        }
        else if (e.typ === "partieUebernommen") {
            partie.schreibendesGeraet = e.geraet;
        }
        else if (e.typ === "partieAbgeschlossen") {
            abgeschlossen = true;
        }
        else if (e.typ === "partieWiederaufgenommen") {
            abgeschlossen = false;
        }
        else if (e.typ === "partieVerworfen") {
            partie.verworfen = e.daten.verworfen;
        }
    }
    if (!partie)
        return undefined;
    const seqs = sortiert.map((e) => e.seq ?? 0);
    partie.hoechsteSeq = seqs.reduce((a, b) => Math.max(a, b), 0);
    partie.widerspruechlich = new Set(seqs).size !== seqs.length;
    partie.runden = [...runden.values()].sort((a, b) => a.nr - b.nr);
    // Lücken sind nach einem Abgleich möglich; das nächste Spiel ist das erste fehlende.
    let naechste = 1;
    while (runden.has(naechste))
        naechste++;
    partie.naechsteNr = naechste;
    const alle = naechste > partie.rundenZahl;
    const zu = abgeschlossen || abend.zu;
    partie.beendet = alle || zu;
    partie.vorzeitig = !alle && zu;
    if (partie.beendet)
        delete partie.angesagt;
    for (const r of partie.runden) {
        for (const [sid, p] of Object.entries(r.punkte)) {
            const ziel = aufloesen(sid);
            partie.summen[ziel] = (partie.summen[ziel] ?? 0) + p;
        }
    }
    for (const sid of partie.spieler) {
        const ziel = aufloesen(sid);
        partie.summen[ziel] ??= 0;
    }
    return partie;
}
/** Rangfolge nach Summe; Gleichstand teilt sich den Rang. */
export function wizardRangfolge(partie) {
    const liste = Object.entries(partie.summen).map(([spielerId, punkte]) => ({ spielerId, punkte })).sort((a, b) => b.punkte - a.punkte);
    return liste.map((x) => ({ ...x, rang: 1 + liste.filter((y) => y.punkte > x.punkte).length }));
}
/** Zählt die Partie für Siege, Durchschnitt und Höchstwert? Nur ganz gespielte, nicht verworfene. */
export function wizardGewertet(p) {
    return p.beendet && !p.vorzeitig && !p.verworfen;
}
export function wizardKennzahlen(partien, spielerId, aufloesen = (x) => x) {
    const k = { spielerId, partien: 0, siege: 0, schnitt: null, hoechste: null, runden: 0, getroffen: 0, trefferquote: null, siegeJeSpielerzahl: {} };
    const summen = [];
    for (const p of partien) {
        if (p.verworfen)
            continue;
        const eigene = p.spieler.filter((s) => aufloesen(s) === spielerId);
        if (eigene.length === 0)
            continue;
        for (const r of p.runden) {
            const ansagen = ansagenMitWolke(r.ansagen, r.wolke);
            for (const s of eigene) {
                if (ansagen[s] === undefined || r.stiche[s] === undefined)
                    continue;
                k.runden++;
                if (ansagen[s] === r.stiche[s])
                    k.getroffen++;
            }
        }
        if (!wizardGewertet(p))
            continue;
        k.partien++;
        const summe = p.summen[spielerId] ?? 0;
        summen.push(summe);
        const sieg = wizardRangfolge(p).some((x) => x.spielerId === spielerId && x.rang === 1);
        if (sieg)
            k.siege++;
        const je = (k.siegeJeSpielerzahl[p.spieler.length] ??= { partien: 0, siege: 0 });
        je.partien++;
        if (sieg)
            je.siege++;
    }
    if (summen.length > 0) {
        k.schnitt = summen.reduce((a, b) => a + b, 0) / summen.length;
        k.hoechste = summen.reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);
    }
    if (k.runden > 0)
        k.trefferquote = k.getroffen / k.runden;
    return k;
}
//# sourceMappingURL=wizard.js.map