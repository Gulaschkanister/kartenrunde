// Web Worker für den Wizard-Block per Foto (Spec 049): liest abseits der Oberfläche. Mehrere dieser Worker teilen sich die
// Felder (`src/oberflaeche/blockFotoLeser.ts`). Er bekommt Pixel des Fotos bzw. Ausschnitte der Felder und das Ziffernmodell,
// speichert nichts und schickt nichts nach außen.
import { liesFelder, regelnAnwenden, vorbereiten } from "./kern/blockfoto/lesen.js";
import { modellAus, netzAus } from "./kern/blockfoto/netz.js";
import { nachtrainieren, ziffernAusBytes } from "./kern/blockfoto/nachtrainieren.js";
import { rgbAusRgba } from "./kern/blockfoto/raster.js";
import { liesZahl } from "./kern/blockfoto/zahl.js";
const ort = self;
/** Das zuletzt benutzte Netz bleibt geladen (die Felder kommen in mehreren Paketen). */
let geladen = null;
function netzFuer(modell, kennung) {
    if (geladen?.kennung !== kennung)
        geladen = { kennung, netz: netzAus(modell) };
    return geladen.netz;
}
ort.onmessage = (e) => {
    const a = e.data;
    try {
        switch (a.typ) {
            case "vorbereiten": {
                const v = vorbereiten(rgbAusRgba(a.rgba, a.w, a.h), a.spieler, a.spiele, { farbe: true });
                if ("fehler" in v) {
                    ort.postMessage({ id: a.id, ok: v });
                    return;
                }
                const transfer = v.felder.flatMap((z) => z.map((f) => f.d.buffer));
                if (v.bild)
                    transfer.push(v.bild.rgba.buffer);
                ort.postMessage({ id: a.id, ok: v }, transfer);
                return;
            }
            case "lesen": {
                const tabellen = liesFelder(a.felder, netzFuer(a.modell, a.modellKennung));
                ort.postMessage({ id: a.id, ok: tabellen }, tabellen.map((t) => t.werte.buffer));
                return;
            }
            case "regeln":
                ort.postMessage({ id: a.id, ok: regelnAnwenden(a.tabellen, a.sonder) });
                return;
            case "stuecke": {
                const netz = netzFuer(a.modell, a.modellKennung);
                ort.postMessage({ id: a.id, ok: a.felder.map((f) => liesZahl(f.bild, netz, f.spalte % 2 ? "ansage" : "punkte").stuecke(f.text)) });
                return;
            }
            case "nachtrainieren": {
                let zuletzt = 0;
                const netz = nachtrainieren(netzAus(a.modell), ziffernAusBytes(a.ziffern), {
                    fortschritt: (anteil) => {
                        if (anteil - zuletzt < 0.02 && anteil < 1)
                            return;
                        zuletzt = anteil;
                        ort.postMessage({ id: a.id, fortschritt: anteil });
                    },
                });
                ort.postMessage({ id: a.id, ok: modellAus(netz) });
                return;
            }
        }
    }
    catch (f) {
        ort.postMessage({ id: a.id, fehler: String(f) });
    }
};
//# sourceMappingURL=blockfoto-worker.js.map