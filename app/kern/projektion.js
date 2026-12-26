// Projektion (Spec 000): der aus allen Ereignissen berechnete Zustand. Reine Funktion, tolerant:
// Fehlende Bezüge (z. B. ein Spieler aus einem noch nicht abgeglichenen Ereignis) brechen nichts ab.
import { wirdAusgewertet } from "./form.js";
import { ABEND_TYPEN, PARTIE_TYPEN, platzSchluessel } from "./typen.js";
import { projiziereWizardPartie } from "./wizard.js";
const UNBEKANNTER_NAME = "Unbekannt";
export function projiziere(ereignisse) {
    const projektion = {};
    const nachRunde = gruppiere(ereignisse, (e) => e.runde);
    for (const [rundeId, liste] of nachRunde) {
        projektion[rundeId] = projiziereRunde(rundeId, liste);
    }
    return projektion;
}
function projiziereRunde(rundeId, ereignisse) {
    const runde = { id: rundeId, name: UNBEKANNTER_NAME, spieler: {}, abende: {}, partien: {}, profile: {}, unbekannt: 0, uebung: false, entfernt: false };
    const zusammenfuehrungen = new Map();
    const aufgehoben = new Set();
    const rundenEreignisse = ereignisse.filter((e) => !PARTIE_TYPEN.has(e.typ) && !ABEND_TYPEN.has(e.typ)).sort(nachZeit);
    for (const e of rundenEreignisse) {
        if (!wirdAusgewertet(e)) {
            runde.unbekannt++;
            continue;
        }
        const b = e;
        switch (b.typ) {
            case "rundeAngelegt":
                runde.name = b.daten.name;
                if (b.daten.uebung === true)
                    runde.uebung = true;
                break;
            case "rundeUmbenannt":
                runde.name = b.daten.name;
                break;
            case "rundeEntfernt":
                runde.entfernt = b.daten.entfernt;
                if (runde.entfernt)
                    runde.entferntAm = b.zeit;
                else
                    delete runde.entferntAm;
                break;
            case "spielerAngelegt":
            case "spielerUmbenannt": {
                const d = b.daten;
                const vorher = runde.spieler[d.spielerId];
                runde.spieler[d.spielerId] = { id: d.spielerId, name: d.name, ausgeblendet: vorher?.ausgeblendet ?? false };
                break;
            }
            case "spielerAusgeblendet": {
                const d = b.daten;
                const spieler = holeSpieler(runde, d.spielerId);
                spieler.ausgeblendet = d.ausgeblendet;
                break;
            }
            case "profileZusammengefuehrt":
                zusammenfuehrungen.set(b.id, b.daten);
                break;
            case "zusammenfuehrungAufgehoben":
                aufgehoben.add(b.daten.zusammenfuehrung);
                break;
            case "profilGespeichert": {
                const p = b.daten.profil;
                const vorher = runde.profile[p.id];
                if (!vorher || vorher.version <= p.version)
                    runde.profile[p.id] = p;
                break;
            }
            default:
                break;
        }
    }
    // Aktive Zusammenführungen: von → nach. Ketten werden bis zum Ende verfolgt, Zyklen gestoppt.
    const kante = new Map();
    for (const [id, z] of zusammenfuehrungen)
        if (!aufgehoben.has(id))
            kante.set(z.von, z.nach);
    const aufloesen = (spielerId) => {
        let aktuell = spielerId;
        const besucht = new Set([aktuell]);
        for (let naechster = kante.get(aktuell); naechster !== undefined; naechster = kante.get(aktuell)) {
            if (besucht.has(naechster))
                return aktuell;
            besucht.add(naechster);
            aktuell = naechster;
        }
        return aktuell;
    };
    for (const spieler of Object.values(runde.spieler)) {
        const ziel = aufloesen(spieler.id);
        if (ziel !== spieler.id)
            spieler.zusammengefuehrtIn = ziel;
    }
    // Spec 047: Abende (nach Zeit; das spätere gewinnt, bei Gleichstand nach ID).
    for (const e of ereignisse.filter((x) => ABEND_TYPEN.has(x.typ) && x.abend !== undefined).sort(nachZeit)) {
        if (!wirdAusgewertet(e)) {
            runde.unbekannt++;
            continue;
        }
        const abendId = e.abend;
        const b = e;
        if (b.typ === "abendBegonnen") {
            if (!runde.abende[abendId]) {
                runde.abende[abendId] = { id: abendId, datum: b.daten.datum, abgeschlossen: false, verworfen: false, partien: [], begonnen: b.zeit };
            }
            continue;
        }
        const abend = runde.abende[abendId];
        if (!abend)
            continue; // Rest ohne Beginn (noch nicht abgeglichen)
        switch (b.typ) {
            case "abendAbgeschlossen": {
                abend.abgeschlossen = true;
                const cent = b.daten.punktwertCent;
                if (cent !== undefined)
                    abend.punktwertCent = cent;
                else
                    delete abend.punktwertCent;
                break;
            }
            case "abendWiederaufgenommen":
                abend.abgeschlossen = false;
                break;
            case "abendVerworfen":
                abend.verworfen = b.daten.verworfen;
                break;
            default:
                break;
        }
    }
    // Partien: je Kennung, nur mit bekanntem Abend und Beginn. Das Spiel legt `partieBegonnen` fest.
    const nachPartie = gruppiere(ereignisse.filter((e) => PARTIE_TYPEN.has(e.typ) && e.partie !== undefined), (e) => e.partie);
    const beginn = new Map();
    for (const [partieId, liste] of nachPartie) {
        const sortiert = [...liste].sort(nachSeq);
        const start = sortiert.find((e) => e.typ === "partieBegonnen" && wirdAusgewertet(e));
        const abend = start?.abend !== undefined ? runde.abende[start.abend] : undefined;
        if (!start || !abend) {
            runde.unbekannt += sortiert.filter((e) => !wirdAusgewertet(e)).length;
            continue;
        }
        const projizierer = PROJIZIERER[start.daten.spiel];
        if (!projizierer) {
            runde.unbekannt += sortiert.length;
            continue;
        }
        // Nur Ereignisse dieses Abends (Schutz gegen fremde Einträge mit gleicher Partie-Kennung).
        const partie = projizierer(partieId, sortiert.filter((e) => e.abend === abend.id), aufloesen, runde, abend);
        if (!partie)
            continue;
        runde.partien[partieId] = partie;
        beginn.set(partieId, `${start.zeit}|${start.id}`);
    }
    for (const abend of Object.values(runde.abende)) {
        abend.partien = Object.values(runde.partien).filter((p) => p.abend === abend.id).map((p) => p.id)
            .sort((a, b) => beginn.get(a).localeCompare(beginn.get(b)));
    }
    return runde;
}
/** Spec 047: Projektion je Spiel-Modul. */
const PROJIZIERER = {
    doppelkopf: (id, sortiert, aufloesen, runde, abend) => projiziereDoppelkopf(id, sortiert, aufloesen, runde, abend),
    wizard: (id, sortiert, aufloesen, runde, abend) => {
        runde.unbekannt += sortiert.filter((e) => !wirdAusgewertet(e)).length;
        const p = projiziereWizardPartie(id, sortiert.filter(wirdAusgewertet), aufloesen, { id: abend.id, datum: abend.datum, zu: abend.abgeschlossen });
        if (p)
            for (const s of p.spieler)
                holeSpieler(runde, s);
        return p;
    },
};
/**
 * Spec 044: Stiche und Armer eines live gespielten Spiels mit Spieler-Schlüsseln. Stiche nur, wenn alle vollständig sind (vier
 * Karten, ein Gewinner, 10 oder 12 Stiche); beides nur, wenn das Protokoll nicht gestört ist und die Plätze genau die Spieler in
 * `punkte` ergeben (lieber keine Daten als falsche).
 */
function liveDetails(p, plaetze, d) {
    if (!p || p.gestoert)
        return {};
    const wer = new Map(plaetze.map((pl) => [pl.platz, platzSchluessel(pl)]));
    const schluessel = [...wer.values()].sort();
    const imSpiel = Object.keys(d.punkte).sort();
    if (wer.size !== 4 || schluessel.join("|") !== imSpiel.join("|"))
        return {};
    const armer = p.armer !== undefined ? wer.get(p.armer) : undefined;
    const anzahl = p.karten.size;
    if (anzahl !== 10 && anzahl !== 12)
        return armer ? { armer } : {};
    const stiche = [];
    for (let i = 1; i <= anzahl; i++) {
        const karten = p.karten.get(i);
        const g = p.gewinner.get(i);
        if (!karten || karten.length !== 4 || g === undefined || new Set(karten.map((k) => k.platz)).size !== 4)
            return armer ? { armer } : {};
        stiche.push({ karten: karten.map((k) => ({ wer: wer.get(k.platz), karte: k.karte })), gewinner: wer.get(g) });
    }
    return { stiche, ...(armer ? { armer } : {}) };
}
function projiziereDoppelkopf(partieId, ereignisse, aufloesen, runde, abend) {
    const sortiert = [...ereignisse].sort(nachSeq);
    let sitzung;
    const spiele = new Map();
    let letzteHandlung;
    // Stellvertretungen durch die KI: von Spiel bis Spiel (beide einschließlich), offen bis zum Ende des Abends.
    const kiAb = new Map();
    const kiSpanne = [];
    // Spec 044: Protokoll eines live gespielten Spiels, je Spielnummer; ausgewertet erst bei `spielBeendet`.
    const protokoll = new Map();
    const protokollVon = (nr) => {
        let p = protokoll.get(nr);
        if (!p)
            protokoll.set(nr, (p = { karten: new Map(), gewinner: new Map() }));
        return p;
    };
    for (const e of sortiert) {
        if (!wirdAusgewertet(e)) {
            runde.unbekannt++;
            continue;
        }
        const b = e;
        if (b.typ === "partieBegonnen") {
            if (sitzung)
                continue; // ein zweites Beginnen ändert nichts
            const d = b.daten;
            const start = d.start;
            const plaetze = d.plaetze;
            sitzung = {
                spiel: "doppelkopf", abend: abend.id,
                id: partieId, datum: abend.datum, modus: d.modus, profil: start.profil, plaetze,
                abgeschlossen: false, partieZu: false, verworfen: false, schreibendesGeraet: b.geraet, hoechsteSeq: 0,
                spiele: [], neuGegeben: [], summen: {}, praemien: {}, naechsteNr: 1, naechsteVorhand: start.ersteVorhand,
                widerspruechlich: false, konflikte: [], kiPlatz: plaetze.some((p) => p.art === "ki"), mitKi: [], staerkeWechsel: [],
            };
            continue;
        }
        if (!sitzung)
            continue; // Rest ohne Beginn (noch nicht abgeglichen): wartet, bis der Beginn da ist
        switch (b.typ) {
            case "plaetzeGeaendert":
                sitzung.plaetze = b.daten.plaetze;
                // Spec 044: Gilt der Wechsel schon für ein Spiel mit gespielten Karten, passen die Plätze dort nicht mehr zu allen Karten.
                for (const [nr, p] of protokoll)
                    if (nr >= b.daten.abSpiel && p.karten.size > 0)
                        p.gestoert = true;
                if (sitzung.plaetze.some((p) => p.art === "ki"))
                    sitzung.kiPlatz = true;
                break;
            case "kiUebernimmt": {
                const d = b.daten;
                if (!kiAb.has(d.platz))
                    kiAb.set(d.platz, d.spielNr);
                break;
            }
            case "kiStaerkeGeaendert": {
                const d = b.daten;
                sitzung.staerkeWechsel.push({ platz: d.platz, staerke: d.staerke, abSpiel: d.abSpiel });
                break;
            }
            case "kiGibtAb": {
                const d = b.daten;
                const ab = kiAb.get(d.platz);
                if (ab !== undefined)
                    kiSpanne.push([ab, d.spielNr]);
                kiAb.delete(d.platz);
                break;
            }
            case "profilGeaendert":
                sitzung.profil = b.daten.profil;
                break;
            case "partieUebernommen":
                sitzung.schreibendesGeraet = b.geraet;
                break;
            // Spec 016: Nach einem Gastgeber-Wechsel schreibt das neue Gerät den Abend weiter.
            case "gastgeberGewechselt":
                sitzung.schreibendesGeraet = b.daten.nach;
                break;
            case "partieAbgeschlossen":
                sitzung.partieZu = true;
                break;
            case "partieWiederaufgenommen":
                sitzung.partieZu = false;
                break;
            case "partieVerworfen":
                sitzung.verworfen = b.daten.verworfen;
                break;
            case "kartenGegeben":
                // Neu gegeben: Was vorher zu dieser Nummer gespielt wurde, gilt nicht mehr.
                protokoll.delete(b.daten.spielNr);
                break;
            case "karteGespielt": {
                const d = b.daten;
                const k = protokollVon(d.spielNr).karten;
                const stich = k.get(d.stich);
                if (stich)
                    stich.push({ platz: d.platz, karte: d.karte });
                else
                    k.set(d.stich, [{ platz: d.platz, karte: d.karte }]);
                break;
            }
            case "platzUebernommen": {
                // Ein Ersatz nach der ersten Karte: Die Karten davor spielte jemand anderes. Lieber keine Stiche als falsch zugeordnete.
                // Vor der ersten Karte (z. B. in der Vorbehaltsrunde) spielt der Ersatz alle Karten; die Stiche bleiben (Prüfer 044).
                const p = protokoll.get(b.daten.spielNr);
                if (p && p.karten.size > 0)
                    p.gestoert = true;
                break;
            }
            case "stichGewonnen": {
                const d = b.daten;
                protokollVon(d.spielNr).gewinner.set(d.stich, d.platz);
                break;
            }
            case "armutGetauscht":
                protokollVon(b.daten.spielNr).armer = b.daten.armer;
                break;
            case "spielEingetragen":
            case "spielBeendet":
            case "spielKorrigiert": {
                const d = b.daten;
                const vorher = spiele.get(d.nr);
                const neu = { nr: d.nr, daten: d, korrigiert: b.typ === "spielKorrigiert" || (vorher?.korrigiert ?? false), verworfen: vorher?.verworfen ?? false };
                // Spec 044: Stiche nur am live beendeten Spiel; eine Korrektur passt nicht mehr zu ihnen und lässt sie weg.
                if (b.typ === "spielBeendet" && d.eingabe === "direkt")
                    Object.assign(neu, liveDetails(protokoll.get(d.nr), sitzung.plaetze, d));
                spiele.set(d.nr, neu);
                if (b.typ !== "spielKorrigiert")
                    letzteHandlung = { art: "spiel", nr: d.nr, vorhand: d.vorhand };
                break;
            }
            case "spielVerworfen": {
                const d = b.daten;
                const spiel = spiele.get(d.nr);
                if (spiel)
                    spiel.verworfen = d.verworfen;
                break;
            }
            case "spielNeuGegeben": {
                const d = b.daten;
                sitzung.neuGegeben.push({ nr: d.nr, grund: d.grund });
                letzteHandlung = { art: "neuGegeben", nr: d.nr };
                break;
            }
            default:
                break;
        }
    }
    if (!sitzung)
        return undefined;
    sitzung.abgeschlossen = sitzung.partieZu || abend.abgeschlossen;
    if (abend.abgeschlossen && abend.punktwertCent !== undefined)
        sitzung.punktwertCent = abend.punktwertCent;
    if (abend.verworfen)
        sitzung.verworfen = true;
    sitzung.hoechsteSeq = Math.max(0, ...ereignisse.map((e) => e.seq ?? 0));
    sitzung.spiele = [...spiele.values()].sort((a, b) => a.nr - b.nr);
    for (const ab of kiAb.values())
        kiSpanne.push([ab, Number.POSITIVE_INFINITY]);
    sitzung.mitKi = sitzung.spiele.map((s) => s.nr).filter((nr) => sitzung.kiPlatz || kiSpanne.some(([ab, bis]) => nr >= ab && nr <= bis));
    sitzung.naechsteNr = Math.max(0, ...sitzung.spiele.map((s) => s.nr)) + 1;
    if (letzteHandlung?.art === "spiel" && letzteHandlung.vorhand !== undefined) {
        sitzung.naechsteVorhand = ((letzteHandlung.vorhand % 4) + 1);
    }
    else if (letzteHandlung?.art === "neuGegeben") {
        // Nach einem Schmeißen bleibt die Vorhand gleich: die des letzten echten Spiels + 1, sonst die erste.
        const letztesSpiel = sitzung.spiele.filter((s) => s.nr < letzteHandlung.nr).at(-1);
        if (letztesSpiel)
            sitzung.naechsteVorhand = ((letztesSpiel.daten.vorhand % 4) + 1);
    }
    for (const spiel of sitzung.spiele) {
        if (spiel.verworfen)
            continue;
        for (const [spielerId, punkte] of Object.entries(spiel.daten.punkte)) {
            const ziel = aufloesen(spielerId);
            sitzung.summen[ziel] = (sitzung.summen[ziel] ?? 0) + punkte;
        }
        for (const [spielerId, punkte] of Object.entries(spiel.daten.praemie ?? {})) {
            const ziel = aufloesen(spielerId);
            sitzung.summen[ziel] = (sitzung.summen[ziel] ?? 0) + punkte;
            sitzung.praemien[ziel] = (sitzung.praemien[ziel] ?? 0) + punkte;
        }
    }
    // Konflikte: mehrere Ereignisse mit gleicher seq (zwei Geräte haben dieselbe Partie beschrieben).
    for (const [seq, gleiche] of gruppiere(ereignisse.filter((e) => e.seq !== undefined), (e) => String(e.seq))) {
        if (gleiche.length < 2)
            continue;
        const spielNummern = [...new Set(gleiche.map((e) => e.daten.nr).filter((nr) => typeof nr === "number"))].sort((a, b) => a - b);
        sitzung.konflikte.push({ seq: Number(seq), ereignisse: gleiche.map((e) => e.id).sort(), spielNummern });
    }
    sitzung.konflikte.sort((a, b) => a.seq - b.seq);
    sitzung.widerspruechlich = sitzung.konflikte.length > 0;
    // Spieler, die in Plätzen oder Punkten vorkommen, aber (noch) nicht angelegt sind: tolerant anlegen.
    const ids = new Set([
        ...sitzung.plaetze.map(platzSchluessel).filter((s) => !s.startsWith("ki-")),
        ...sitzung.spiele.flatMap((s) => Object.keys(s.daten.punkte)).filter((s) => !s.startsWith("ki-")),
    ]);
    for (const spielerId of ids)
        holeSpieler(runde, spielerId);
    return sitzung;
}
/** Alle Zusammenführungen einer Runde mit Status, für die Bezugsprüfung beim Erzeugen. */
export function zusammenfuehrungenAus(ereignisse, rundeId) {
    const ergebnis = new Map();
    const eigene = ereignisse.filter((e) => e.runde === rundeId && wirdAusgewertet(e)).sort(nachZeit);
    for (const e of eigene) {
        if (e.typ === "profileZusammengefuehrt") {
            const d = e.daten;
            ergebnis.set(e.id, { von: d.von, nach: d.nach, aufgehoben: false });
        }
        else if (e.typ === "zusammenfuehrungAufgehoben") {
            const z = ergebnis.get(e.daten.zusammenfuehrung);
            if (z)
                z.aufgehoben = true;
        }
    }
    return ergebnis;
}
function holeSpieler(runde, spielerId) {
    let spieler = runde.spieler[spielerId];
    if (!spieler) {
        spieler = { id: spielerId, name: `${UNBEKANNTER_NAME} (…${spielerId.slice(-4)})`, ausgeblendet: false };
        runde.spieler[spielerId] = spieler;
    }
    return spieler;
}
function gruppiere(liste, schluessel) {
    const gruppen = new Map();
    for (const x of liste) {
        const k = schluessel(x);
        const gruppe = gruppen.get(k);
        if (gruppe)
            gruppe.push(x);
        else
            gruppen.set(k, [x]);
    }
    return gruppen;
}
/** Runden-Ereignisse: nach Zeit, bei gleicher Zeit nach ID. */
export function nachZeit(a, b) {
    return a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
/** Ereignisse einer Partie: nach seq, dann Zeit, dann ID. */
export function nachSeq(a, b) {
    const s = (a.seq ?? 0) - (b.seq ?? 0);
    return s !== 0 ? s : nachZeit(a, b);
}
/** Spec 039: Stärke eines KI-Platzes in Spiel `nr` (alte Abende ohne Angabe: „normal“); null, wenn dort ein Mensch sitzt. */
export function staerkeImSpiel(s, platz, nr) {
    const p = s.plaetze.find((x) => x.platz === platz);
    if (!p || p.art !== "ki")
        return null;
    let staerke = p.staerke ?? "normal";
    for (const w of s.staerkeWechsel)
        if (w.platz === platz && w.abSpiel <= nr)
            staerke = w.staerke;
    return staerke;
}
//# sourceMappingURL=projektion.js.map