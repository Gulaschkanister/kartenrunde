// Bezugsprüfung (Spec 000, Stufe 2): gegen die Projektion. Gilt nur beim Erzeugen auf dem eigenen
// Gerät, nicht beim Import – dort dürfen Bezüge später nachkommen.
import { laufendePartie } from "./spiele/index.js";
import { platzSchluessel } from "./typen.js";
import { pruefeWizardRunde, wizardGeber } from "./wizard.js";
export function pruefeBezug(typ, daten, k) {
    const d = daten;
    if (typ === "rundeAngelegt")
        return [];
    const runde = k.runde;
    if (!runde)
        return ["Die Runde gibt es auf diesem Gerät nicht."];
    const spielerDa = (id) => typeof id === "string" && runde.spieler[id] !== undefined;
    switch (typ) {
        case "rundeUmbenannt":
        case "rundeEntfernt":
        case "spielerAngelegt":
        case "profilGespeichert":
            return [];
        case "spielerUmbenannt":
        case "spielerAusgeblendet":
            return spielerDa(d["spielerId"]) ? [] : ["Diesen Spieler gibt es in der Runde nicht."];
        case "profileZusammengefuehrt": {
            const von = d["von"];
            const nach = d["nach"];
            if (!spielerDa(von) || !spielerDa(nach))
                return ["Beide Profile müssen zur Runde gehören."];
            // Zyklus: Führt der Weg von „nach“ über aktive Zusammenführungen zurück zu „von“?
            const kante = new Map();
            for (const z of k.zusammenfuehrungen?.values() ?? [])
                if (!z.aufgehoben)
                    kante.set(z.von, z.nach);
            if (kante.has(von))
                return [`${runde.spieler[von]?.name ?? von} ist bereits mit einem anderen Profil zusammengeführt.`];
            const besucht = new Set();
            for (let x = nach; x !== undefined && !besucht.has(x); x = kante.get(x)) {
                if (x === von)
                    return ["Das würde einen Kreis ergeben: Die Profile sind schon in umgekehrter Richtung zusammengeführt."];
                besucht.add(x);
            }
            return [];
        }
        case "zusammenfuehrungAufgehoben": {
            const z = k.zusammenfuehrungen?.get(d["zusammenfuehrung"]);
            if (!z)
                return ["Diese Zusammenführung gibt es nicht."];
            return z.aufgehoben ? ["Diese Zusammenführung ist schon aufgehoben."] : [];
        }
        default:
            break;
    }
    // Spec 047: Abend und Partie.
    if (typ === "abendBegonnen")
        return k.abend ? ["Diesen Abend gibt es schon."] : [];
    const abend = k.abend;
    if (!abend)
        return ["Diesen Abend gibt es auf diesem Gerät nicht."];
    switch (typ) {
        case "abendAbgeschlossen":
            return abend.abgeschlossen ? ["Der Abend ist schon beendet."] : [];
        case "abendWiederaufgenommen":
            return abend.abgeschlossen ? [] : ["Der Abend ist noch offen."];
        case "abendVerworfen":
            return [];
        case "partieBegonnen": {
            if (abend.abgeschlossen)
                return ["Der Abend ist beendet. Nimm ihn erst wieder auf."];
            const fehler = laufendePartie(runde, abend) ? ["Es läuft noch eine Partie. Beende sie zuerst."] : [];
            return [...fehler, ...menschenDa(d["plaetze"], spielerDa)];
        }
        default:
            break;
    }
    const partie = k.partie;
    if (!partie || partie.abend !== abend.id)
        return ["Diese Partie gibt es auf diesem Gerät nicht."];
    if (typ === "partieUebernommen" || typ === "partieVerworfen")
        return [];
    if (abend.abgeschlossen)
        return ["Der Abend ist beendet. Nimm ihn erst wieder auf, um etwas einzutragen."];
    return BEZUG[partie.spiel](typ, d, partie, spielerDa);
}
/** Spec 047: Bezugsprüfung je Spiel-Modul. */
const BEZUG = {
    doppelkopf: (typ, d, p, spielerDa) => doppelkopfBezug(typ, d, p, spielerDa),
    wizard: (typ, d, p) => {
        const w = p;
        switch (typ) {
            case "partieAbgeschlossen":
                if (w.beendet)
                    return ["Die Partie ist schon zu Ende."];
                return w.runden.length === 0 ? ["Noch kein Spiel eingetragen. Verwirf die Partie stattdessen."] : [];
            case "partieWiederaufgenommen":
                return w.vorzeitig ? [] : ["Nur eine vorzeitig beendete Partie lässt sich wieder aufnehmen."];
            case "wizardAngesagt":
            case "wizardRunde":
            case "wizardRundeKorrigiert":
                return wizardBezug(typ, d, w);
            default:
                return ["Dieses Ereignis gehört nicht zu Wizard."];
        }
    },
};
function doppelkopfBezug(typ, d, sitzung, spielerDa) {
    const offen = () => (sitzung.abgeschlossen ? ["Die Partie ist beendet. Nimm sie erst wieder auf, um etwas einzutragen."] : []);
    const nr = d["nr"];
    const spielDa = sitzung.spiele.some((s) => s.nr === nr);
    switch (typ) {
        case "plaetzeGeaendert": {
            const plaetze = d["plaetze"];
            const ki = sitzung.modus === "schreiber" && plaetze.some((p) => p.art === "ki") ? ["Im Schreiber sitzen nur Menschen am Tisch."] : [];
            return [...offen(), ...menschenDa(plaetze, spielerDa), ...ki];
        }
        case "profilGeaendert":
            return offen();
        case "partieAbgeschlossen":
            return sitzung.partieZu ? ["Die Partie ist schon beendet."] : [];
        case "partieWiederaufgenommen":
            return sitzung.partieZu ? [] : ["Die Partie ist noch offen."];
        case "spielEingetragen": {
            const fehler = [...offen()];
            if (nr !== sitzung.naechsteNr)
                fehler.push(`Als Nächstes ist Spiel ${sitzung.naechsteNr} dran, nicht ${nr}.`);
            fehler.push(...punkteZumTisch(d["punkte"], sitzung.plaetze));
            return fehler;
        }
        case "spielKorrigiert":
            return spielDa ? punkteZumTisch(d["punkte"], sitzung.plaetze) : [`Spiel ${nr} gibt es nicht.`];
        case "spielVerworfen":
            return spielDa ? [] : [`Spiel ${nr} gibt es nicht.`];
        case "spielNeuGegeben":
            return [...offen(), ...(nr === sitzung.naechsteNr ? [] : [`Neu gegeben werden kann nur Spiel ${sitzung.naechsteNr}.`])];
        default:
            return [];
    }
}
function wizardBezug(typ, d, p) {
    if (!p)
        return ["Diese Partie gibt es auf diesem Gerät nicht."];
    if (p.verworfen)
        return ["Die Partie ist verworfen. Mach sie erst wieder gültig."];
    const nr = d["nr"];
    const da = p.runden.some((r) => r.nr === nr);
    const fehler = [];
    if (typ === "wizardRundeKorrigiert") {
        if (!da)
            fehler.push(`Spiel ${nr} gibt es noch nicht.`);
    }
    else if (p.beendet) {
        fehler.push("Die Partie ist schon zu Ende.");
    }
    else if (nr !== p.naechsteNr) {
        fehler.push(`Als Nächstes ist Spiel ${p.naechsteNr} dran, nicht ${nr}.`);
    }
    if (typ !== "wizardAngesagt" && d["geber"] !== wizardGeber(p.spieler, p.ersterGeber, nr))
        fehler.push("Der Geber passt nicht zur Sitzreihenfolge.");
    const stiche = typ === "wizardAngesagt" ? undefined : d["stiche"];
    fehler.push(...pruefeWizardRunde(p.spieler, nr, d["ansagen"], stiche, p.sonderkarten, typ === "wizardAngesagt" ? undefined : d["wolke"]));
    return fehler;
}
function menschenDa(plaetze, spielerDa) {
    return plaetze.every((p) => p.art === "ki" || spielerDa(p.spielerId)) ? [] : ["Am Tisch sitzt ein Spieler, den es in der Runde nicht gibt."];
}
function punkteZumTisch(punkte, plaetze) {
    const amTisch = plaetze.map(platzSchluessel).sort();
    const inPunkten = Object.keys(punkte).sort();
    return amTisch.join() === inPunkten.join() ? [] : ["Die Punkte passen nicht zu den Spielern, die gerade am Tisch sitzen."];
}
//# sourceMappingURL=bezug.js.map