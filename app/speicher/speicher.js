// Ereignisspeicher auf IndexedDB (Spec 000). Es wird nur angehängt, nie geändert. Gelöscht wird nur auf ausdrücklichen Wunsch eine
// ganze entfernte Runde („Endgültig löschen“, Spec 050).
import { ohneZweitesAnlegen, pruefeDatei, vereinige, zaehleKonflikte } from "../kern/austausch.js";
import { ausFormat1 } from "../kern/format1.js";
import { pruefeForm } from "../kern/form.js";
import { neueUlid } from "../kern/ulid.js";
import { GERAET_JE_RUNDE } from "./geraeteKennung.js";
export const DB_NAME = "kartenrunde";
/** Spec 047: Datenbank von Dulle (gleiche Herkunft), nur zum Übernehmen. */
export const DULLE_DB = "doppelkopf";
const DB_VERSION = 1;
const EREIGNISSE = "ereignisse";
const EINSTELLUNGEN = "einstellungen";
export class EreignisSpeicher {
    db;
    constructor(db) {
        this.db = db;
    }
    static async oeffne(fabrik = indexedDB, name = DB_NAME) {
        const anfrage = fabrik.open(name, DB_VERSION);
        anfrage.onupgradeneeded = () => {
            const db = anfrage.result;
            // Spätere Versionen ändern nur Stores und Indizes, nie gespeicherte Ereignisse.
            if (!db.objectStoreNames.contains(EREIGNISSE)) {
                const store = db.createObjectStore(EREIGNISSE, { keyPath: "id" });
                store.createIndex("runde", "runde");
                store.createIndex("partieSeq", ["partie", "seq"]);
            }
            if (!db.objectStoreNames.contains(EINSTELLUNGEN))
                db.createObjectStore(EINSTELLUNGEN, { keyPath: "name" });
        };
        return new EreignisSpeicher(await alsPromise(anfrage));
    }
    schliesse() {
        this.db.close();
    }
    async alle() {
        const tx = this.db.transaction(EREIGNISSE, "readonly");
        return alsPromise(tx.objectStore(EREIGNISSE).getAll());
    }
    async fuerRunde(rundeId) {
        const tx = this.db.transaction(EREIGNISSE, "readonly");
        return alsPromise(tx.objectStore(EREIGNISSE).index("runde").getAll(rundeId));
    }
    /**
     * Hängt Ereignisse an, alle in einer Transaktion. Bekannte IDs werden übersprungen.
     * Ein Ereignis mit Formfehler bricht alles ab, bevor geschrieben wird.
     * Spec 022 C: ohne den ganzen Bestand zu lesen (einzeln mit `add`; eine vorhandene ID wird übersprungen). Mit `einstellung`
     * (z. B. der gemerkte Tisch nach einem Zug) steht sie in derselben Transaktion: beides oder nichts.
     */
    async fuegeHinzu(ereignisse, einstellung) {
        for (const e of ereignisse) {
            const fehler = pruefeForm(e);
            if (fehler.length > 0)
                throw new Error(`Ereignis ${e.id} ist fehlerhaft: ${fehler.join("; ")}`);
        }
        return this.haengeAn(ereignisse, einstellung);
    }
    /**
     * Schreibt einzeln mit `add`. Eine schon vorhandene ID (ConstraintError) wird übersprungen, ohne die Transaktion abzubrechen.
     * Nur für ein neues `rundeAngelegt` liest es die Ereignisse dieser einen Runde (Index), nie den ganzen Bestand.
     * Alles läuft in Callbacks derselben Transaktion (Fallstrick IndexedDB: kein `await` dazwischen).
     */
    async haengeAn(eingehend, einstellung) {
        const tx = this.db.transaction(einstellung ? [EREIGNISSE, EINSTELLUNGEN] : [EREIGNISSE], "readwrite");
        const store = tx.objectStore(EREIGNISSE);
        let neu = 0;
        let vorhanden = 0;
        const gesehen = new Set();
        const eindeutig = eingehend.filter((e) => {
            if (gesehen.has(e.id)) {
                vorhanden++;
                return false;
            }
            gesehen.add(e.id);
            return true;
        });
        // Wirft etwas mitten im Schreiben (z. B. ein nicht klonbarer Tisch), wird die ganze Transaktion verworfen: Sonst blieben
        // die schon angehängten Ereignisse ohne den Tisch stehen.
        let fehler = null;
        const schreibe = (liste) => {
            try {
                schreibeAlle(liste);
            }
            catch (e) {
                fehler = e;
                tx.abort();
            }
        };
        const schreibeAlle = (liste) => {
            for (const e of liste) {
                const anfrage = store.add(e);
                anfrage.onsuccess = () => { neu++; };
                anfrage.onerror = (ereignis) => {
                    if (anfrage.error?.name !== "ConstraintError")
                        return; // anderer Fehler: Transaktion bricht ab, nichts bleibt
                    ereignis.preventDefault();
                    ereignis.stopPropagation();
                    vorhanden++;
                };
            }
            if (einstellung)
                tx.objectStore(EINSTELLUNGEN).put({ name: einstellung.name, wert: einstellung.wert });
        };
        // Spec 026 (Nachtrag): kein zweites Anlegen einer Runde, die es hier schon gibt – nur dann wird die Runde gelesen.
        const runden = [...new Set(eindeutig.filter((e) => e.typ === "rundeAngelegt").map((e) => e.runde))];
        if (runden.length === 0)
            schreibe(eindeutig);
        else {
            const vorher = [];
            let offen = runden.length;
            for (const runde of runden) {
                const lesen = store.index("runde").getAll(runde);
                lesen.onsuccess = () => {
                    vorher.push(...lesen.result.filter((e) => e.typ === "rundeAngelegt"));
                    if (--offen === 0) {
                        schreibe(ohneZweitesAnlegen(vorher, eindeutig).behalten); // abgelehnte zählen nicht (wie beim Import)
                    }
                };
            }
        }
        try {
            await fertig(tx);
        }
        catch (e) {
            throw fehler ?? e;
        }
        if (fehler)
            throw fehler;
        return { neu, vorhanden };
    }
    /** Import einer Exportdatei als eine Transaktion: alles oder nichts. */
    async importiere(eingabe) {
        const pruefung = pruefeDatei(eingabe);
        if (!pruefung.ok)
            return pruefung;
        const { neu, vorhanden, unbekannteTypen, vorher } = await this.schreibeNeue(pruefung.datei.ereignisse);
        const konflikte = zaehleKonflikte([...vorher, ...neu]) - zaehleKonflikte(vorher);
        return { ok: true, neu: neu.length, vorhanden, unbekannteTypen, konflikte, ...(pruefung.uebersprungen ? { uebersprungen: pruefung.uebersprungen } : {}) };
    }
    /**
     * Spec 047: Runden aus Dulle übernehmen. Dulle lag unter derselben Herkunft und speicherte in der IndexedDB `doppelkopf`. Sie
     * wird nur gelesen. Ohne alte Datenbank: `null`. Dieselben Daten ein zweites Mal ergeben dieselben IDs (nichts doppelt).
     */
    async ausDulle(fabrik = indexedDB, alteDb = DULLE_DB, uebungsRunden = []) {
        const alte = await leseDulle(fabrik, alteDb);
        if (alte === null || alte.length === 0)
            return null;
        const u = ausFormat1(alte, uebungsRunden);
        const { neu, vorhanden, unbekannteTypen, vorher } = await this.schreibeNeue(u.ereignisse);
        const konflikte = zaehleKonflikte([...vorher, ...neu]) - zaehleKonflikte(vorher);
        const runden = new Set(u.ereignisse.filter((e) => e.typ === "rundeAngelegt").map((e) => e.runde)).size;
        return { neu: neu.length, vorhanden, unbekannteTypen, konflikte, runden, ...(u.uebersprungen ? { uebersprungen: u.uebersprungen } : {}) };
    }
    /** Spec 047: Gibt es eine alte Datenbank von Dulle mit Ereignissen? (nur lesen) */
    static async dulleDa(fabrik = indexedDB, alteDb = DULLE_DB) {
        const alte = await leseDulle(fabrik, alteDb);
        return alte !== null && alte.length > 0;
    }
    /**
     * Import: liest den Bestand (für Konflikte und Meldung) und schreibt die neuen Ereignisse in derselben Transaktion. Gelesen und
     * geschrieben wird im selben Callback, damit die Transaktion dazwischen nicht schließt.
     */
    async schreibeNeue(eingehend) {
        const tx = this.db.transaction(EREIGNISSE, "readwrite");
        const store = tx.objectStore(EREIGNISSE);
        let ergebnis;
        const lesen = store.getAll();
        lesen.onsuccess = () => {
            const vorher = lesen.result;
            // Spec 026 (Nachtrag): kein zweites Anlegen einer Runde, die es hier schon gibt.
            const v = vereinige(new Set(vorher.map((e) => e.id)), ohneZweitesAnlegen(vorher, eingehend).behalten);
            for (const e of v.neu)
                store.add(e);
            ergebnis = { ...v, vorher };
        };
        await fertig(tx);
        if (!ergebnis)
            throw new Error("Speichern fehlgeschlagen");
        return ergebnis;
    }
    /**
     * Spec 050: alle Ereignisse einer Runde von diesem Gerät löschen, dazu ihre Geräte-ID (Spec 028), in einer Transaktion.
     * Gibt die Zahl der gelöschten Ereignisse zurück. Alles in Callbacks derselben Transaktion (Fallstrick: kein `await`).
     */
    async loescheRunde(rundeId) {
        const tx = this.db.transaction([EREIGNISSE, EINSTELLUNGEN], "readwrite");
        let geloescht = 0;
        const lauf = tx.objectStore(EREIGNISSE).index("runde").openCursor(rundeId);
        lauf.onsuccess = () => {
            const c = lauf.result;
            if (!c)
                return;
            c.delete();
            geloescht++;
            c.continue();
        };
        const einst = tx.objectStore(EINSTELLUNGEN);
        const kennung = einst.get(GERAET_JE_RUNDE);
        kennung.onsuccess = () => {
            const wert = kennung.result?.wert;
            if (wert && typeof wert === "object" && Object.hasOwn(wert, rundeId)) {
                const rest = { ...wert };
                delete rest[rundeId];
                einst.put({ name: GERAET_JE_RUNDE, wert: rest });
            }
        };
        await fertig(tx);
        return geloescht;
    }
    async einstellung(name) {
        const tx = this.db.transaction(EINSTELLUNGEN, "readonly");
        const eintrag = await alsPromise(tx.objectStore(EINSTELLUNGEN).get(name));
        return eintrag?.wert;
    }
    async setzeEinstellung(name, wert) {
        const tx = this.db.transaction(EINSTELLUNGEN, "readwrite");
        tx.objectStore(EINSTELLUNGEN).put({ name, wert });
        await fertig(tx);
    }
    /** Zufällige Geräte-ID, einmal pro Installation erzeugt. */
    async geraetId() {
        const vorhanden = await this.einstellung("geraetId");
        if (vorhanden)
            return vorhanden;
        const neu = `g-${neueUlid()}`;
        await this.setzeEinstellung("geraetId", neu);
        return neu;
    }
}
function alsPromise(anfrage) {
    return new Promise((aufloesen, ablehnen) => {
        anfrage.onsuccess = () => aufloesen(anfrage.result);
        anfrage.onerror = () => ablehnen(anfrage.error);
    });
}
function fertig(tx) {
    return new Promise((aufloesen, ablehnen) => {
        tx.oncomplete = () => aufloesen();
        tx.onerror = () => ablehnen(tx.error);
        tx.onabort = () => ablehnen(tx.error ?? new Error("Transaktion abgebrochen"));
    });
}
/**
 * Spec 047: liest alle Ereignisse der alten Datenbank, ohne sie anzulegen oder zu ändern. Gibt es sie nicht, bricht das Öffnen im
 * `onupgradeneeded` ab (dann entsteht keine leere Datenbank) und liefert `null`.
 */
function leseDulle(fabrik, name) {
    return new Promise((fertig) => {
        let neuAngelegt = false;
        let anfrage;
        try {
            anfrage = fabrik.open(name);
        }
        catch {
            fertig(null);
            return;
        }
        anfrage.onupgradeneeded = () => { neuAngelegt = true; anfrage.transaction?.abort(); };
        anfrage.onerror = () => {
            if (neuAngelegt) {
                try {
                    fabrik.deleteDatabase(name);
                }
                catch { /* nichts */ }
            }
            fertig(null);
        };
        anfrage.onblocked = () => fertig(null);
        anfrage.onsuccess = () => {
            const db = anfrage.result;
            if (!db.objectStoreNames.contains(EREIGNISSE)) {
                db.close();
                fertig(null);
                return;
            }
            const lesen = db.transaction(EREIGNISSE, "readonly").objectStore(EREIGNISSE).getAll();
            lesen.onsuccess = () => { db.close(); fertig(lesen.result); };
            lesen.onerror = () => { db.close(); fertig(null); };
        };
    });
}
//# sourceMappingURL=speicher.js.map