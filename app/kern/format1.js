// Spec 047: Ereignisse aus Dulle (Format 1) einmalig in Format 2 umwandeln. Reine Funktion.
// - Jede Doppelkopf-`sitzung` wird ein Abend mit einer Doppelkopf-Partie, jede Wizard-Partie ein Abend mit einer Wizard-Partie.
// - Neue IDs werden fest aus den alten abgeleitet (gleicher Zeitteil, Zufallsteil aus einem Hash). Ein zweiter Import derselben
//   Daten ergibt dieselben IDs und verdoppelt deshalb nichts. Die alte ID steht zusätzlich in `daten.alt` (für die Homepage).
// - Was sich nicht umwandeln lässt (unbekannter Typ, neuere Version, Partie ohne Beginn), wird übersprungen und gezählt.
import { pruefeForm } from "./form.js";
import { ABEND_TYPEN, PARTIE_TYPEN, SCHEMA_VERSION } from "./typen.js";
const ZEICHEN = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** Fester Hash (FNV-1a, zweimal 32 Bit) → 16 Zeichen Crockford-Base32. */
function zufallsteil(text) {
    let a = 0x811c9dc5;
    let b = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193) >>> 0;
        b = Math.imul(b ^ c ^ (a >>> 7), 0x5bd1e995) >>> 0;
    }
    let ergebnis = "";
    for (let i = 0; i < 16; i++) {
        const quelle = i < 8 ? a : b;
        ergebnis += ZEICHEN[(quelle >>> ((i % 8) * 4)) % 32];
        a = Math.imul(a ^ (a >>> 13), 0x85ebca6b) >>> 0;
        b = Math.imul(b ^ (b >>> 16), 0xc2b2ae35) >>> 0;
    }
    return ergebnis;
}
/** Neue ULID aus einer alten: gleicher Zeitteil (Sortierung bleibt), Zufallsteil fest aus alter ID und Zweck. */
export function abgeleiteteId(alt, zweck) {
    // Zeitteil wie im Original (Sortierung bleibt); Zeichen außerhalb von Crockford-Base32 wie beim Lesen von Crockford
    // abbilden (I, L → 1, O → 0), U und alles andere → 0. Handgeschriebene Test-IDs enthalten so etwas.
    const zeit = alt.slice(0, 10).toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0").replace(/[^0-9A-HJKMNP-TV-Z]/g, "0").padEnd(10, "0");
    return zeit + zufallsteil(`${alt}|${zweck}|kartenrunde`);
}
/** Gleiche Typen in Format 1 und 2 (nur der Umschlag ändert sich). */
const UMBENANNT = {
    sitzungUebernommen: "partieUebernommen",
};
/** `uebungsRunden`: Runden, die Dulle nur lokal als Übung kannte (`dulle.uebenRunde`, vor Spec 039 ohne Ereignis). */
export function ausFormat1(alte, uebungsRunden = []) {
    const { ereignisse: ergebnis, uebersprungen } = umwandeln(alte, uebungsRunden);
    // Nur, was die Formprüfung von Format 2 besteht.
    const gueltig = ergebnis.filter((e) => fehlerFormat2(e).length === 0);
    return { ereignisse: gueltig, uebersprungen: uebersprungen + ergebnis.length - gueltig.length };
}
/** Warum ein umgewandeltes Ereignis nicht übernommen wird (leer: wird übernommen). Für Tests und Fehlersuche. */
export function fehlerFormat2(e) {
    const form = pruefeForm(e);
    if (form.length > 0)
        return form;
    return PARTIE_TYPEN.has(e.typ) || ABEND_TYPEN.has(e.typ) || e.abend === undefined ? [] : ["abend: an einem Runden-Ereignis"];
}
/** Umwandlung ohne die abschließende Formprüfung (für `ausFormat1` und die Fehlersuche). */
export function umwandeln(alte, uebungsRunden = []) {
    const ergebnis = [];
    let uebersprungen = 0;
    const liste = alte.filter((e) => typeof e === "object" && e !== null && e.v === 1 && typeof e.typ === "string"
        // Sicherheit 048: kaputte Einträge (ohne Text-ID, Runde oder Datenobjekt) werden übersprungen und gezählt, nicht geworfen.
        && typeof e.id === "string" && typeof e.runde === "string" && typeof e.zeit === "string"
        && (e.sitzung === undefined || typeof e.sitzung === "string") && (e.seq === undefined || typeof e.seq === "number")
        && typeof e.daten === "object" && e.daten !== null && !Array.isArray(e.daten));
    uebersprungen += alte.length - liste.length;
    // Übungsrunden (rundeGeaendert.uebung) und das Spiel je Runde merken.
    const uebung = new Set([...uebungsRunden, ...liste.filter((e) => e.typ === "rundeGeaendert" && e.daten["uebung"] === true).map((e) => e.runde)]);
    const spiel = new Map();
    for (const e of liste)
        if (e.typ === "rundeAngelegt" && !spiel.has(e.runde))
            spiel.set(e.runde, e.daten["spiel"] === "wizard" ? "wizard" : "doppelkopf");
    const neu = (e, typ, daten, ort, zweck = "e") => ({
        v: SCHEMA_VERSION, id: abgeleiteteId(e.id, zweck), runde: e.runde,
        ...(ort.abend ? { abend: ort.abend } : {}), ...(ort.partie ? { partie: ort.partie, seq: ort.seq ?? 1 } : {}),
        zeit: e.zeit, geraet: e.geraet, typ, daten: { ...daten, alt: e.id },
    });
    // Runden-Ereignisse
    for (const e of liste.filter((x) => x.sitzung === undefined)) {
        if (e.typ === "rundeGeaendert")
            continue; // steckt jetzt in rundeAngelegt
        if (e.typ === "rundeAngelegt") {
            ergebnis.push(neu(e, "rundeAngelegt", { name: e.daten["name"], ...(uebung.has(e.runde) || e.daten["uebung"] === true ? { uebung: true } : {}) }, {}));
            continue;
        }
        ergebnis.push(neu(e, e.typ, e.daten, {}));
    }
    // Sitzungen → Abend + Partie
    const nachSitzung = new Map();
    for (const e of liste)
        if (e.sitzung !== undefined)
            (nachSitzung.get(e.sitzung) ?? nachSitzung.set(e.sitzung, []).get(e.sitzung)).push(e);
    for (const [sitzung, ereignisse] of nachSitzung) {
        const sortiert = [...ereignisse].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || (a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0));
        const beginn = sortiert.find((e) => e.typ === "sitzungBegonnen" || e.typ === "wizardPartieBegonnen");
        if (!beginn) {
            uebersprungen += sortiert.length;
            continue;
        }
        const istWizard = beginn.typ === "wizardPartieBegonnen";
        if (istWizard && !(Array.isArray(beginn.daten["spieler"]) && beginn.daten["spieler"].length > 0)) {
            uebersprungen += sortiert.length;
            continue;
        }
        if ((spiel.get(beginn.runde) ?? "doppelkopf") !== (istWizard ? "wizard" : "doppelkopf")) {
            uebersprungen += sortiert.length;
            continue;
        }
        const abend = abgeleiteteId(sitzung, "abend");
        const partie = abgeleiteteId(sitzung, "partie");
        const d = beginn.daten;
        ergebnis.push(neu(beginn, "abendBegonnen", { datum: d["datum"] }, { abend }, "abend"));
        const plaetze = istWizard
            ? d["spieler"].map((spielerId, i) => ({ platz: i + 1, art: "mensch", spielerId }))
            : d["plaetze"];
        const start = istWizard ? { ersterGeber: d["ersterGeber"] } : { profil: d["profil"], ersteVorhand: d["ersteVorhand"] };
        ergebnis.push(neu(beginn, "partieBegonnen", { spiel: istWizard ? "wizard" : "doppelkopf", modus: istWizard ? "schreiber" : d["modus"], plaetze, start }, { abend, partie, seq: beginn.seq ?? 1 }));
        let zu = false;
        let verworfen = false;
        let letztes = beginn;
        for (const e of sortiert) {
            if (e === beginn)
                continue;
            letztes = e;
            const ort = { abend, partie, seq: e.seq ?? 1 };
            switch (e.typ) {
                case "sitzungBegonnen":
                case "wizardPartieBegonnen":
                    uebersprungen++;
                    break;
                case "sitzungAbgeschlossen":
                    // Doppelkopf: Ende des Abends mit Geld. Wizard: vorzeitig beendete Partie.
                    if (istWizard)
                        ergebnis.push(neu(e, "partieAbgeschlossen", { endstand: e.daten["endstand"] }, ort));
                    else
                        ergebnis.push(neu(e, "abendAbgeschlossen", e.daten, { abend }));
                    zu = true;
                    break;
                case "sitzungWiederaufgenommen":
                    if (istWizard)
                        ergebnis.push(neu(e, "partieWiederaufgenommen", {}, ort));
                    else
                        ergebnis.push(neu(e, "abendWiederaufgenommen", {}, { abend }));
                    zu = false;
                    break;
                case "sitzungVerworfen":
                    // Wizard: Partie verworfen (lässt sich wieder gültig machen); Doppelkopf: der ganze Abend.
                    if (istWizard) {
                        ergebnis.push(neu(e, "partieVerworfen", e.daten, ort));
                        verworfen = e.daten["verworfen"] === true;
                    }
                    else
                        ergebnis.push(neu(e, "abendVerworfen", e.daten, { abend }));
                    break;
                default:
                    ergebnis.push(neu(e, UMBENANNT[e.typ] ?? e.typ, e.daten, ort));
            }
        }
        // Eine Wizard-Partie war in Dulle kein Abend. Ist sie fertig, vorzeitig beendet oder verworfen, wird ihr Abend hier beendet,
        // damit er nicht als laufend gilt (Spiellogik 048). Nur eine offene, unfertige Partie lässt ihren Abend offen.
        if (istWizard) {
            const runden = new Set(sortiert.filter((e) => e.typ === "wizardRunde").map((e) => e.daten["nr"])).size;
            const fertig = runden >= Math.floor(60 / d["spieler"].length);
            if (zu || verworfen || fertig)
                ergebnis.push(neu(letztes, "abendAbgeschlossen", { endstand: {} }, { abend }, "abend-ende"));
        }
    }
    return { ereignisse: ergebnis, uebersprungen };
}
//# sourceMappingURL=format1.js.map