// Zustand und Abläufe der Oberfläche (Spec 001). Die Wahrheit liegt im Speicher; nach jeder Änderung
// werden Ereignisse neu geladen, die Projektion neu berechnet und der aktuelle Bildschirm neu gezeichnet.
import { erzeugeEreignis } from "../kern/erzeugen.js";
import { projiziere, zusammenfuehrungenAus } from "../kern/projektion.js";
import { laufendePartie, partienVon } from "../kern/spiele/index.js";
import { neueUlid } from "../kern/ulid.js";
import { SchriftSpeicher } from "../speicher/schrift.js";
import { h, nachgetragen } from "./dom.js";
export const RUECKGAENGIG_MS = 5000;
const AUSSTEHEND = "kartenrunde.ausstehend";
/** Spec 050: Projektion ohne entfernte Runden. */
function ohneEntfernte(p) {
    if (!Object.values(p).some((r) => r.entfernt))
        return p;
    return Object.fromEntries(Object.entries(p).filter(([, r]) => !r.entfernt));
}
export class App {
    speicher;
    kennung;
    wurzel;
    routen;
    ereignisse = [];
    projektion = {};
    blatt = null;
    ausstehend = null;
    updateBereit = null;
    hinweisHomeBildschirm = false;
    /** Spec 022 B: Behält der Browser die Daten dauerhaft? (`navigator.storage.persist()`, bei jedem Start neu gefragt) */
    persistenz = "dauerhaft";
    /** Spec 017: Android/Chrome bietet das Installieren an (`beforeinstallprompt`); null, wenn nicht oder schon installiert. */
    installAngebot = null;
    /** Spec 017: Läuft Dulle schon als installierte App (vom Startbildschirm)? */
    alsApp = false;
    meldung = null;
    meldungArt = "fehler";
    /** Nur beim allerersten Zeichnen true: Dann springt der Start direkt in einen offenen Abend. */
    ersteAnsicht = true;
    timer;
    /** Spec 050: Hinweis mit Aktion (z. B. „Rückgängig“). Gilt nur auf der Seite, auf der er entstand, und nie über einem Blatt. */
    hinweisAktion = null;
    verwerfeHinweisAktion() {
        clearTimeout(this.hinweisTimer);
        this.hinweisAktion = null;
    }
    hinweisTimer;
    constructor(speicher, 
    /** Spec 028: Geräte-ID je Runde (und die feste aus früheren Fassungen). */
    kennung, wurzel, routen) {
        this.speicher = speicher;
        this.kennung = kennung;
        this.wurzel = wurzel;
        this.routen = routen;
    }
    async start() {
        // Ein beim Schließen noch nicht gespeichertes Spiel wird jetzt gespeichert.
        const rest = leseLokal(AUSSTEHEND);
        if (rest) {
            await this.speicher.fuegeHinzu([rest.ereignis]);
            schreibeLokal(AUSSTEHEND, null);
        }
        await this.ladeNeu();
        addEventListener("hashchange", () => void this.navigiert());
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden")
                void this.festschreiben();
        });
        addEventListener("pagehide", () => void this.festschreiben());
        this.zeichne();
    }
    // ---------- Daten ----------
    async ladeNeu() {
        this.ereignisse = await this.speicher.alle();
        this.projektion = projiziere(this.ereignisse);
    }
    /** Projektion inklusive eines noch nicht gespeicherten Spiels, damit es sofort im Spielblock steht. */
    get sicht() {
        // Spec 050: Entfernte Runden gibt es für die Oberfläche nicht (Startseite, Statistik, Weiterspielen, Üben).
        return ohneEntfernte(this.ausstehend ? projiziere([...this.ereignisse, this.ausstehend.ereignis]) : this.projektion);
    }
    /** Spec 050: entfernte Runden (für Einstellungen › Entfernte Runden), zuletzt entfernte zuerst. */
    entfernteRunden() {
        return Object.values(this.projektion).filter((r) => r.entfernt).sort((a, b) => (b.entferntAm ?? "").localeCompare(a.entferntAm ?? ""));
    }
    /** Spec 050: Runde entfernen oder zurückholen (ein Ereignis, kommt mit Abgleich, Sicherung und Export mit). */
    async setzeEntfernt(rundeId, entfernt) {
        if ((await this.speichere("rundeEntfernt", { entfernt }, { runde: rundeId })) === null)
            return false;
        // Ein Ereignis mit späterer Zeit (Uhr eines anderen Geräts geht vor) gewinnt; dann ehrlich melden statt Erfolg.
        if ((this.projektion[rundeId]?.entfernt ?? false) !== entfernt) {
            this.melde(`Das ging nicht: Ein anderes Gerät hat die Runde später ${entfernt ? "zurückgeholt" : "entfernt"}. Seine Uhr geht vermutlich vor.`);
            return false;
        }
        return true;
    }
    /** Spec 050: alle Ereignisse einer (entfernten) Runde von diesem Gerät löschen. */
    async loescheRundeEndgueltig(rundeId) {
        await this.festschreiben();
        await this.speicher.loescheRunde(rundeId);
        this.kennung.vergiss(rundeId);
        vergissLokaleDerRunde(rundeId);
        await vergissSchrift(rundeId);
        await this.ladeNeu();
        this.zeichne();
    }
    zeigeHinweisAktion(text, knopf, aktion) {
        clearTimeout(this.hinweisTimer);
        this.hinweisAktion = { text, knopf, aktion, ort: location.hash };
        this.hinweisTimer = setTimeout(() => { this.hinweisAktion = null; this.zeichne(); }, RUECKGAENGIG_MS);
        this.zeichne();
    }
    runde(id) {
        return this.sicht[id];
    }
    /** Doppelkopf-Partie mit ihrer Runde. */
    sitzung(id) {
        for (const runde of Object.values(this.sicht)) {
            const partie = runde.partien[id];
            if (partie?.spiel === "doppelkopf")
                return { runde, partie };
        }
        return undefined;
    }
    /** Spec 047: Abend mit seiner Runde. */
    abend(id) {
        for (const runde of Object.values(this.sicht)) {
            const abend = runde.abende[id];
            if (abend)
                return { runde, abend };
        }
        return undefined;
    }
    /** Spec 047: Partie eines beliebigen Spiels mit ihrer Runde. */
    partieIrgendwo(id) {
        for (const runde of Object.values(this.sicht)) {
            const partie = runde.partien[id];
            if (partie)
                return { runde, partie };
        }
        return undefined;
    }
    /**
     * Spec 047: offener Abend (der jüngste). Mit `nurHier` nur einer, dessen laufende Partie dieses Gerät schreibt oder der keine
     * laufende Partie hat. Ohne bestimmte Runde zählt die Übungsrunde nie (Spec 039). Ein nachgetragener Abend (Spec 049: Tag vor
     * dem Tag, an dem er angelegt wurde) ist nie der laufende: Sonst landete die nächste Partie von heute in einem alten Abend.
     */
    offenerAbend(rundeId, nurHier = false, ausserRunde) {
        return Object.values(this.sicht)
            .filter((r) => (rundeId === undefined ? !r.uebung : r.id === rundeId) && r.id !== ausserRunde)
            .flatMap((runde) => Object.values(runde.abende).filter((a) => !a.abgeschlossen && !a.verworfen && !nachgetragen(a)).map((abend) => ({ runde, abend, laufend: laufendePartie(runde, abend) })))
            .filter((x) => !nurHier || !x.laufend || this.istHier(x.laufend.schreibendesGeraet, x.runde.id))
            .sort((a, b) => b.abend.begonnen.localeCompare(a.abend.begonnen) || (a.abend.id < b.abend.id ? 1 : -1))[0];
    }
    /** Spec 028: Kennung dieses Geräts in der Runde (für neue Ereignisse und als Gastgeber). */
    geraetFuer(rundeId) { return this.kennung.fuer(rundeId); }
    /** Spec 028: Schreibt dieses Gerät mit dieser Kennung (Kennung der Runde oder feste aus alten Ereignissen)? */
    istHier(geraet, rundeId) { return this.kennung.istHier(geraet, rundeId); }
    /** Spec 026: Wizard-Partie mit ihrer Runde. */
    partie(id) {
        for (const runde of Object.values(this.sicht)) {
            const partie = runde.partien[id];
            if (partie?.spiel === "wizard")
                return { runde, partie };
        }
        return undefined;
    }
    /** Spec 026: Laufende Wizard-Partie, die dieses Gerät schreibt (die jüngste). */
    offenePartie(rundeId) {
        return Object.values(this.sicht)
            .filter((r) => rundeId === undefined || r.id === rundeId)
            .flatMap((runde) => partienVon(runde, "wizard").filter((p) => !p.beendet && !p.verworfen && this.istHier(p.schreibendesGeraet, runde.id)).map((partie) => ({ runde, partie })))
            .sort((a, b) => (a.partie.id < b.partie.id ? 1 : -1))[0];
    }
    /** Laufende Doppelkopf-Partie; mit nurHier nur eine, die dieses Gerät schreibt (Spec 016: genau ein Gerät schreibt). */
    offeneSitzung(rundeId, nurHier = false, ausserRunde) {
        const kandidaten = Object.values(this.sicht)
            // Ohne bestimmte Runde zählt ein Übungsabend nie als „offener Abend“ (Spec 039: auch nach dem Einspielen einer Sicherung).
            .filter((r) => (rundeId === undefined ? !r.uebung : r.id === rundeId) && r.id !== ausserRunde)
            .flatMap((runde) => partienVon(runde, "doppelkopf").filter((s) => !s.abgeschlossen && !s.verworfen && (!nurHier || this.istHier(s.schreibendesGeraet, runde.id))).map((partie) => ({ runde, partie })));
        return kandidaten.sort((a, b) => (a.partie.id < b.partie.id ? 1 : -1))[0];
    }
    /**
     * Erzeugt und speichert sofort ein Ereignis. Ein noch ausstehendes Spiel wird vorher gespeichert,
     * damit die Reihenfolge (seq) stimmt.
     */
    async speichere(typ, daten, ort) {
        await this.festschreiben();
        const ereignis = this.baue(typ, daten, ort);
        if (!ereignis)
            return null;
        // Spec 028: Eine neu erzeugte Kennung der Runde ist gespeichert, bevor ein Ereignis mit ihr gespeichert wird.
        try {
            await this.kennung.gespeichert();
        }
        catch {
            this.melde("Kartenrunde konnte gerade nichts speichern. Bitte noch einmal versuchen.");
            return null;
        }
        await this.speicher.fuegeHinzu([ereignis]);
        await this.ladeNeu();
        this.zeichne();
        return ereignis;
    }
    /** Baut ein geprüftes Ereignis, ohne es zu speichern. Bei Fehlern erscheint eine Meldung. */
    baue(typ, daten, ort) {
        const runde = this.projektion[ort.runde];
        const partie = ort.partie ? runde?.partien[ort.partie] : undefined;
        const abendId = ort.abend ?? partie?.abend;
        const abend = abendId ? runde?.abende[abendId] : undefined;
        const ergebnis = erzeugeEreignis(typ, daten, {
            rundeId: ort.runde,
            geraet: this.geraetFuer(ort.runde),
            ...(abendId ? { abendId } : {}),
            ...(ort.partie ? { partieId: ort.partie } : {}),
            hoechsteSeq: partie?.hoechsteSeq ?? 0,
            runde,
            abend,
            partie,
            zusammenfuehrungen: zusammenfuehrungenAus(this.ereignisse, ort.runde),
        });
        if (!ergebnis.ok) {
            this.melde(ergebnis.fehler[0] ?? "Das ging nicht.");
            return null;
        }
        return ergebnis.wert;
    }
    /** Merkt ein Spiel 5 Sekunden lang vor (Rückgängig), danach wird es gespeichert. */
    async vormerken(ereignis, text, entwurf) {
        await this.festschreiben();
        this.ausstehend = { ereignis, text, entwurf };
        schreibeLokal(AUSSTEHEND, this.ausstehend);
        this.timer = setTimeout(() => void this.festschreiben(), RUECKGAENGIG_MS);
    }
    async festschreiben() {
        clearTimeout(this.timer);
        const ausstehend = this.ausstehend;
        if (!ausstehend)
            return;
        this.ausstehend = null;
        await this.kennung.gespeichert().catch(() => undefined);
        await this.speicher.fuegeHinzu([ausstehend.ereignis]);
        schreibeLokal(AUSSTEHEND, null);
        await this.ladeNeu();
        this.zeichne();
    }
    /** Rückgängig: Das vorgemerkte Spiel wird verworfen, ohne je gespeichert worden zu sein. */
    rueckgaengig() {
        clearTimeout(this.timer);
        const weg = this.ausstehend;
        this.ausstehend = null;
        schreibeLokal(AUSSTEHEND, null);
        return weg;
    }
    // ---------- Oberfläche ----------
    geheZu(pfad) {
        const ziel = `#${pfad}`;
        if (location.hash === ziel)
            this.zeichne();
        else
            location.hash = ziel;
    }
    async navigiert() {
        this.blatt = null;
        // Spec 018 (Erstnutzer): Wer den Abend verlässt, nimmt „Rückgängig“ nicht mit; das vorgemerkte Spiel gilt dann.
        if (this.ausstehend && !location.hash.startsWith("#/partie/"))
            await this.festschreiben();
        // Seitenwechsel (Spec 006): Filzkopf bleibt, Inhalt blendet per CSS ein. Bewusst keine View Transitions:
        // Sie haben WebKit in den Tests abstürzen lassen (siehe CLAUDE.md, Fallstricke).
        this.seitenwechsel = true;
        this.zeichne();
    }
    seitenwechsel = false;
    blattHuelle = null;
    zeigeBlatt(inhalt) {
        this.blatt = inhalt;
        this.zeichne();
        // Spec 050: Rückfragen mit Gefahrknopf legen den Fokus auf „Abbrechen“ (data-erstfokus).
        if (inhalt)
            (this.wurzel.querySelector(".blatt [data-erstfokus]") ?? this.wurzel.querySelector(".blatt input, .blatt button"))?.focus();
    }
    melde(text, art = "fehler") {
        this.meldung = text;
        this.meldungArt = art;
        this.zeichne();
    }
    zeichne() {
        const fokus = document.activeElement?.dataset["fokus"];
        // Cursor in Textfeldern behalten, damit Live-Vorschauen beim Tippen nicht springen (Spec 020).
        const feld = document.activeElement;
        const auswahl = feld && typeof feld.selectionStart === "number" ? [feld.selectionStart, feld.selectionEnd ?? feld.selectionStart] : null;
        const teile = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
        const ansicht = this.routen(teile)(this, teile);
        const knoten = [ansicht];
        if (this.blatt) {
            // Dieselbe Hülle über das Neuzeichnen hinweg: Sonst startet die Einblend-Animation bei jedem Neuzeichnen neu, und
            // über einem Tisch, der oft neu zeichnet, bleibt das Blatt halb durchsichtig oder unten aus dem Bild (Spec 017).
            if (this.blattHuelle?.inhalt !== this.blatt) {
                this.blattHuelle = {
                    inhalt: this.blatt,
                    el: h("div", { class: "blatt-hintergrund", onclick: (e) => { if (e.target === e.currentTarget)
                            this.zeigeBlatt(null); } }, h("div", { class: "blatt", role: "dialog", "aria-modal": "true" }, this.blatt)),
                };
            }
            knoten.push(this.blattHuelle.el);
        }
        else
            this.blattHuelle = null;
        if (this.ausstehend) {
            knoten.push(h("div", { class: "toast", role: "status" }, h("span", { class: "text" }, this.ausstehend.text), h("button", { "data-fokus": "rueckgaengig", onclick: () => this.rueckgaengigKlick() }, "Rückgängig")));
        }
        else if (this.hinweisAktion && (this.hinweisAktion.ort !== location.hash || this.blatt)) {
            this.verwerfeHinweisAktion();
        }
        else if (this.hinweisAktion) {
            const { text, knopf, aktion } = this.hinweisAktion;
            knoten.push(h("div", { class: "toast", role: "status" }, h("span", { class: "text" }, text), h("button", { "data-fokus": "hinweis-aktion", onclick: () => { clearTimeout(this.hinweisTimer); this.hinweisAktion = null; aktion(); } }, knopf)));
        }
        else if (this.updateBereit && !teile.includes("eintragen")) {
            const neuLaden = this.updateBereit;
            knoten.push(h("div", { class: "toast", role: "status" }, h("span", { class: "text" }, "Neue Version da"), h("button", { onclick: () => neuLaden() }, "Jetzt neu laden")));
        }
        if (this.seitenwechsel && ansicht instanceof HTMLElement)
            ansicht.classList.add("seitenwechsel");
        this.seitenwechsel = false;
        // Spec 018 (Erstnutzer Runde 3): Knoten, die bleiben (die Hülle eines offenen Blatts), nicht aus- und wieder
        // einhängen. Sonst startet ihre Einblend-Animation bei jedem Neuzeichnen neu, und über einem Tisch, der oft neu
        // zeichnet, bleibt z. B. das Blatt „Stand“ unsichtbar oder halb durchsichtig.
        const bleiben = new Set(knoten);
        for (const k of Array.from(this.wurzel.childNodes))
            if (!bleiben.has(k))
                k.remove();
        let stelle = this.wurzel.firstChild;
        for (const k of knoten) {
            if (k === stelle) {
                stelle = stelle.nextSibling;
                continue;
            }
            this.wurzel.insertBefore(k, stelle);
        }
        // Platz für den Hinweis unten, damit er die Hauptaktion nicht verdeckt.
        this.wurzel.classList.toggle("mit-toast", knoten.some((k) => k instanceof HTMLElement && k.classList.contains("toast")));
        this.ersteAnsicht = false;
        if (fokus) {
            const ziel = this.wurzel.querySelector(`[data-fokus="${fokus}"]`);
            ziel?.focus();
            if (ziel && auswahl)
                try {
                    ziel.setSelectionRange(auswahl[0], auswahl[1]);
                }
                catch { /* Felder ohne Cursor */ }
        }
    }
    /** Wird von Bildschirmen gesetzt, die bei „Rückgängig“ ihren Entwurf zurückhaben wollen. */
    beiRueckgaengig = null;
    rueckgaengigKlick() {
        const weg = this.rueckgaengig();
        if (weg && this.beiRueckgaengig)
            this.beiRueckgaengig(weg);
        else
            this.zeichne();
    }
    neueId() {
        return neueUlid();
    }
}
/** Spec 049: Die gelernte Schrift einer Runde (Ziffern, eigenes Modell) gehört zur Runde und geht mit ihr. */
async function vergissSchrift(rundeId) {
    try {
        const s = await SchriftSpeicher.oeffne();
        try {
            await s.loesche(rundeId);
        }
        finally {
            s.schliesse();
        }
    }
    catch { /* keine Schrift-Datenbank auf diesem Gerät */ }
}
// ---------- localStorage (nur Einstellungen und Entwürfe, nie Ereignisse dauerhaft) ----------
/**
 * Spec 050 AK5: Einstellungen je Runde in localStorage (Schlüssel „kartenrunde.….<rundeId>“) und Verweise auf die Runde
 * (Übungsrunde, „Wie spielt ihr?“) beim endgültigen Löschen mit entfernen.
 */
export function vergissLokaleDerRunde(rundeId) {
    try {
        const weg = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k?.startsWith("kartenrunde."))
                continue;
            if (k.endsWith(`.${rundeId}`) || leseLokal(k) === rundeId)
                weg.push(k);
        }
        for (const k of weg)
            localStorage.removeItem(k);
    }
    catch { /* localStorage gesperrt: nichts zu tun */ }
}
export function leseLokal(schluessel) {
    try {
        const text = localStorage.getItem(schluessel);
        return text ? JSON.parse(text) : null;
    }
    catch {
        return null;
    }
}
export function schreibeLokal(schluessel, wert) {
    try {
        if (wert === null)
            localStorage.removeItem(schluessel);
        else
            localStorage.setItem(schluessel, JSON.stringify(wert));
    }
    catch {
        // Kein localStorage (z. B. gesperrt): Entwürfe gehen dann beim Schließen verloren, mehr nicht.
    }
}
//# sourceMappingURL=app.js.map