export const SCHRIFT_DB = "kartenrunde-schrift";
const VERSION = 1;
const SCHRIFT = "schrift";
/** Höchstens so viele Ziffern je Runde (je 785 Byte); ältere fallen heraus. */
export const ZIFFERN_MAX = 3000;
export class SchriftSpeicher {
    db;
    constructor(db) {
        this.db = db;
    }
    static async oeffne(fabrik = indexedDB, name = SCHRIFT_DB) {
        const anfrage = fabrik.open(name, VERSION);
        anfrage.onupgradeneeded = () => {
            const db = anfrage.result;
            if (!db.objectStoreNames.contains(SCHRIFT))
                db.createObjectStore(SCHRIFT, { keyPath: "rundeId" });
        };
        return new SchriftSpeicher(await alsPromise(anfrage));
    }
    schliesse() { this.db.close(); }
    async lade(rundeId) {
        const tx = this.db.transaction(SCHRIFT, "readonly");
        const e = await alsPromise(tx.objectStore(SCHRIFT).get(rundeId));
        return e ? { rundeId: e.rundeId, ziffern: new Uint8Array(e.ziffern), gelernt: e.gelernt, gesammelt: e.gesammelt ?? e.ziffern.byteLength / 785, ...(e.modell ? { modell: e.modell } : {}) } : undefined;
    }
    /**
     * Neue Ziffern anhängen (älteste fallen über ZIFFERN_MAX heraus). Lesen und Schreiben in einer Transaktion. `anzahl`: jetzt
     * gespeichert, `gesammelt`: je gesammelt (daran misst sich, ob neu gelernt wird).
     */
    fuegeHinzu(rundeId, neu) {
        return new Promise((ok, fehler) => {
            const tx = this.db.transaction(SCHRIFT, "readwrite");
            const s = tx.objectStore(SCHRIFT);
            let anzahl = 0, gesammelt = 0;
            const lesen = s.get(rundeId);
            lesen.onsuccess = () => {
                const alt = lesen.result;
                const vorher = alt ? new Uint8Array(alt.ziffern) : new Uint8Array(0);
                let alle = new Uint8Array(vorher.length + neu.length);
                alle.set(vorher);
                alle.set(neu, vorher.length);
                if (alle.length > ZIFFERN_MAX * 785)
                    alle = alle.slice(alle.length - ZIFFERN_MAX * 785);
                anzahl = alle.length / 785;
                gesammelt = (alt ? alt.gesammelt ?? vorher.length / 785 : 0) + neu.length / 785;
                s.put({ rundeId, ziffern: alle.buffer, gelernt: alt?.gelernt ?? 0, gesammelt, ...(alt?.modell ? { modell: alt.modell } : {}) });
            };
            tx.oncomplete = () => ok({ anzahl, gesammelt });
            tx.onerror = () => fehler(tx.error);
            tx.onabort = () => fehler(tx.error);
        });
    }
    /** Neues Modell ablegen, gelernt beim Stand `gelernt` von `gesammelt`. */
    legeModell(rundeId, modell, gelernt) {
        return new Promise((ok, fehler) => {
            const tx = this.db.transaction(SCHRIFT, "readwrite");
            const s = tx.objectStore(SCHRIFT);
            const lesen = s.get(rundeId);
            lesen.onsuccess = () => {
                const alt = lesen.result;
                s.put({ rundeId, ziffern: alt?.ziffern ?? new ArrayBuffer(0), modell, gelernt, gesammelt: alt?.gesammelt ?? (alt ? alt.ziffern.byteLength / 785 : 0) });
            };
            tx.oncomplete = () => ok();
            tx.onerror = () => fehler(tx.error);
            tx.onabort = () => fehler(tx.error);
        });
    }
    async loesche(rundeId) {
        const tx = this.db.transaction(SCHRIFT, "readwrite");
        tx.objectStore(SCHRIFT).delete(rundeId);
        await new Promise((ok, fehler) => { tx.oncomplete = () => ok(); tx.onerror = () => fehler(tx.error); tx.onabort = () => fehler(tx.error); });
    }
}
function alsPromise(anfrage) {
    return new Promise((ok, fehler) => {
        anfrage.onsuccess = () => ok(anfrage.result);
        anfrage.onerror = () => fehler(anfrage.error);
    });
}
//# sourceMappingURL=schrift.js.map