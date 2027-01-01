import { blauAnteil, findeRaster, geradeZiehen, kanaele } from "./raster.js";
import { MARGE, MARGE_SONDERKARTEN, spalteWaehlen } from "./spalte.js";
import { felderZuordnen, lesungAus, liesZahl, tabelleAus } from "./zahl.js";
/** Weniger blaue Tinte im ganzen Foto als dieser Anteil: „Keine blaue Schrift gefunden“. */
const BLAU_MIN = 0.002;
/** Spalten des gedruckten Blocks: 6 Spieler × Punkte/Ansage. */
export const BLOCK_SPIELER = 6;
export function vorbereiten(rgb, spieler, spiele, { farbe = false } = {}) {
    const k = kanaele(rgb);
    if (blauAnteil(k) < BLAU_MIN)
        return { fehler: "keineBlaueSchrift" };
    const raster = findeRaster(k, spiele);
    if ("fehler" in raster)
        return { fehler: "keinBlock" };
    const g = geradeZiehen(rgb, k, raster.punkte, { farbe });
    const zeilen = raster.punkte.length - 1, S = g.xs.length - 1, sp = 2 * Math.min(spieler, BLOCK_SPIELER);
    const zellen = felderZuordnen(g, zeilen);
    const felder = Array.from({ length: zeilen }, (_, i) => zellen.slice(i * S, i * S + sp));
    return { felder, xs: g.xs, ZEILE: g.ZEILE, ...(g.rgba ? { bild: { w: g.w, h: g.h, rgba: g.rgba } } : {}) };
}
/** Schritt 2: Felder lesen. Spalte j gerade = Punkte, ungerade = Ansage. */
export function liesFelder(felder, netz) {
    return felder.map(({ bild, spalte }) => {
        const art = spalte % 2 ? "ansage" : "punkte";
        return tabelleAus(liesZahl(bild, netz, art), art);
    });
}
/**
 * Schritt 3: Gelesen werden die Zeilen bis zur letzten, in der bei einem der Spieler ein Punktestand steht (eine Zeile nur mit
 * Ansagen ist ein angefangenes Spiel und zählt nicht). Die Regeln wählen je Spalte die beste Folge (mit der Wolke der Partie,
 * falls sie mitspielt); mit Sonderkarten wird strenger markiert.
 */
export function regelnAnwenden(tabellen, sonder) {
    let belegt = 0;
    tabellen.forEach((zeile, i) => { if (zeile.some((f, j) => j % 2 === 0 && f.text !== ""))
        belegt = i + 1; });
    if (!belegt)
        return { fehler: "leer" };
    const felder = tabellen.slice(0, belegt).map((z) => z.map(lesungAus));
    const sp = Math.floor((tabellen[0]?.length ?? 0) / 2);
    const optionen = { wolke: sonder.wolke, marge: sonder.wolke || sonder.bombe ? MARGE_SONDERKARTEN : MARGE };
    const wahl = Array.from({ length: sp }, (_, p) => spalteWaehlen(felder.map((z) => z[2 * p]), felder.map((z) => z[2 * p + 1]), optionen));
    return felder.map((zeile, i) => ({
        spieler: wahl.map((w, p) => {
            const o = w[i];
            return {
                stand: { wert: o.stand, gelesen: zeile[2 * p].text, unsicher: o.unsicherStand },
                ansage: { wert: o.ansage, gelesen: zeile[2 * p + 1].text, unsicher: o.unsicherAnsage },
                regelwidrig: o.regelwidrig,
            };
        }),
    }));
}
/** Alle drei Schritte in einem (Tests, ein Worker). */
export function liesBlock(rgb, netz, spieler, spiele, sonder, optionen = {}) {
    const v = vorbereiten(rgb, spieler, spiele, optionen);
    if ("fehler" in v)
        return v;
    const tab = v.felder.map((zeile) => liesFelder(zeile.map((bild, spalte) => ({ bild, spalte })), netz));
    const zeilen = regelnAnwenden(tab, sonder);
    if ("fehler" in zeilen)
        return zeilen;
    return { zeilen, xs: v.xs, ZEILE: v.ZEILE, ...(v.bild ? { bild: v.bild } : {}) };
}
//# sourceMappingURL=lesen.js.map