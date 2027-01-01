// Spec 049: Foto des Wizard-Blocks lesen, verteilt auf mehrere Worker (`src/blockfoto-worker.ts`). Das Foto wird nur im
// Speicher dekodiert und verkleinert, nie gespeichert; nach dem Lesen bleiben nur die Zahlen und das entzerrte Bild für die
// Prüfansicht, bis sie geschlossen wird.
/** Längere Seite des Fotos beim Lesen (wie im Spike: genug für die Ziffern, klein genug für das Handy). */
const LANGE_SEITE = 2400;
/** Antwortet ein Worker so lange nicht, gilt er als hängend. */
const HAENGT_MS = 60_000;
/** Ein Worker mit Auftragsliste. */
class Helfer {
    w = new Worker(new URL("../blockfoto-worker.js", import.meta.url), { type: "module" });
    naechste = 1;
    offen = new Map();
    constructor() {
        this.w.onmessage = (e) => {
            const a = this.offen.get(e.data.id);
            if (!a)
                return;
            if (e.data.fortschritt !== undefined) {
                a.fortschritt?.(e.data.fortschritt);
                return;
            }
            this.offen.delete(e.data.id);
            if (e.data.fehler !== undefined)
                a.fehler(new Error(e.data.fehler));
            else
                a.ok(e.data.ok);
        };
        this.w.onerror = () => this.beende("Der Leser ist ausgefallen.");
    }
    auftrag(a, transfer = [], fortschritt) {
        const id = this.naechste++;
        return new Promise((ok, fehler) => {
            // Die Uhr läuft ab der letzten Nachricht: Ein langes Nachtrainieren meldet Fortschritt und gilt dann nicht als hängend.
            let uhr = setTimeout(() => this.beende("Der Leser antwortet nicht."), HAENGT_MS);
            this.offen.set(id, {
                ok: (x) => { clearTimeout(uhr); ok(x); },
                fehler: (f) => { clearTimeout(uhr); fehler(f); },
                fortschritt: (anteil) => {
                    clearTimeout(uhr);
                    uhr = setTimeout(() => this.beende("Der Leser antwortet nicht."), HAENGT_MS);
                    fortschritt?.(anteil);
                },
            });
            this.w.postMessage({ ...a, id }, transfer);
        });
    }
    beende(grund = "beendet") {
        this.w.terminate();
        for (const a of this.offen.values())
            a.fehler(new Error(grund));
        this.offen.clear();
    }
}
/** So viele Worker lesen gleichzeitig (Handys haben meist 6–8 Kerne; einer bleibt für die Oberfläche). */
export function helferZahl() {
    const kerne = typeof navigator !== "undefined" && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
    return Math.max(1, Math.min(4, kerne - 1));
}
/** Foto dekodieren (Ausrichtung aus dem Foto) und auf LANGE_SEITE verkleinern. */
async function pixel(datei) {
    const bitmap = await createImageBitmap(datei);
    try {
        const s = Math.min(1, LANGE_SEITE / Math.max(bitmap.width, bitmap.height));
        const w = Math.max(1, Math.round(bitmap.width * s)), h = Math.max(1, Math.round(bitmap.height * s));
        const leinwand = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
        const ctx = leinwand.getContext("2d");
        if (!ctx)
            throw new Error("Kein Zeichenbereich");
        ctx.drawImage(bitmap, 0, 0, w, h);
        return { w, h, rgba: ctx.getImageData(0, 0, w, h).data };
    }
    finally {
        bitmap.close();
    }
}
/** Foto lesen. Wirft nur bei technischen Fehlern; „nichts gefunden“ kommt als `{ fehler }`. */
export async function liesFoto(a) {
    const { w, h, rgba } = await pixel(a.datei);
    const helfer = Array.from({ length: helferZahl() }, () => new Helfer());
    try {
        const erster = helfer[0];
        const v = await erster.auftrag({ typ: "vorbereiten", w, h, rgba, spieler: a.spieler, spiele: a.spiele }, [rgba.buffer]);
        if ("fehler" in v)
            return v;
        // Felder reihum verteilen (Zeile für Zeile), damit jeder Worker ähnlich viel Schrift bekommt.
        const pakete = helfer.map(() => []);
        let n = 0;
        v.felder.forEach((zeile, i) => zeile.forEach((bild, spalte) => { if (bild.d.some((x) => x > 0.2))
            pakete[n++ % helfer.length].push({ bild, spalte, zeile: i }); }));
        const leer = { art: "punkte", text: "", bestwert: 0, werte: new Float32Array(0) };
        const tabellen = v.felder.map((zeile) => zeile.map((_, spalte) => ({ ...leer, art: spalte % 2 ? "ansage" : "punkte" })));
        await Promise.all(pakete.map(async (paket, k) => {
            if (!paket.length)
                return;
            // Kopien schicken: Die Ausschnitte bleiben hier für Korrekturen.
            const erg = await helfer[k].auftrag({ typ: "lesen", modell: a.modell, modellKennung: a.modellKennung, felder: paket.map(({ bild, spalte }) => ({ bild, spalte })) });
            erg.forEach((t, i) => { const f = paket[i]; tabellen[f.zeile][f.spalte] = t; });
        }));
        const zeilen = await erster.auftrag({ typ: "regeln", tabellen, sonder: a.sonder });
        if ("fehler" in zeilen)
            return zeilen;
        return { zeilen, xs: v.xs, ZEILE: v.ZEILE, felder: v.felder, ...(v.bild ? { bild: v.bild } : {}) };
    }
    finally {
        for (const x of helfer)
            x.beende();
    }
}
/**
 * Entscheidung 4: Foto einer Schreibprobe. Die richtigen Texte je Feld sind bekannt (`texte[Spiel][Spalte]`), gelesen wird nur,
 * um die Felder in Ziffern zu zerlegen. Felder ohne Schrift oder mit anderer Ziffernzahl fallen heraus.
 */
export async function liesProbe(datei, texte, modell, modellKennung) {
    const { w, h, rgba } = await pixel(datei);
    const spieler = Math.floor((texte[0]?.length ?? 0) / 2);
    const helfer = new Helfer();
    try {
        const v = await helfer.auftrag({ typ: "vorbereiten", w, h, rgba, spieler, spiele: texte.length }, [rgba.buffer]);
        if ("fehler" in v)
            return v;
        const auftraege = [];
        let felder = 0;
        texte.forEach((zeile, i) => zeile.forEach((text, spalte) => {
            felder++;
            const bild = v.felder[i]?.[spalte];
            if (bild && bild.d.some((x) => x > 0.2))
                auftraege.push({ bild, spalte, text });
        }));
        if (!auftraege.length)
            return { fehler: "leer" };
        const stuecke = await helfer.auftrag({ typ: "stuecke", modell, modellKennung, felder: auftraege });
        const x = [], y = [];
        let brauchbar = 0;
        stuecke.forEach((bilder, k) => {
            const text = auftraege[k].text;
            if (!bilder || bilder.length !== text.length)
                return;
            brauchbar++;
            bilder.forEach((b, j) => { x.push(b); y.push(text[j] === "-" ? 10 : Number(text[j])); });
        });
        return { x, y, felder, beschrieben: auftraege.length, brauchbar };
    }
    finally {
        helfer.beende();
    }
}
/** Ziffernbilder korrigierter Felder (für das Nachtrainieren); je Feld null, wenn es sich nicht in den Wert zerlegen lässt. */
export async function ziffernFuer(felder, modell, modellKennung) {
    const h = new Helfer();
    try {
        return await h.auftrag({ typ: "stuecke", modell, modellKennung, felder });
    }
    finally {
        h.beende();
    }
}
/** Nachtrainieren im Worker (Entscheidung 4): Fortschritt 0..1, Ergebnis ist das neue Modell. */
export async function nachtrainierenImWorker(modell, ziffern, fortschritt) {
    const h = new Helfer();
    try {
        return await h.auftrag({ typ: "nachtrainieren", modell, ziffern }, [], fortschritt);
    }
    finally {
        h.beende();
    }
}
//# sourceMappingURL=blockFotoLeser.js.map