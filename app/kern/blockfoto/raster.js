// Spec 049: Raster des gekauften Wizard-Blocks finden und gerade ziehen (aus Spike 045, `echt/original.mjs`).
// Block: dunkler Grund, weiße Felder in Stufen, je Spieler „Punkte“ (breit) und „Ansage“ (schmal), 6 Spieler, bis 20 Zeilen.
// Die Schrift kommt über die Farbe (blauer Kugelschreiber, Entscheidung 6), das Raster über dünne dunkle Linien.
// Jedes Feld wird zwischen seinen vier gefundenen Ecken entzerrt (stückweise bilinear), so geht auch ein gewölbtes Blatt.
/** Ab diesem Blauanteil zählt ein Pixel als Tinte. */
export const TINTE = 0.06;
/** Aus RGBA-Bytes (Canvas `getImageData`). */
export function rgbAusRgba(daten, w, h) {
    const n = w * h, r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        r[i] = daten[4 * i] / 255;
        g[i] = daten[4 * i + 1] / 255;
        b[i] = daten[4 * i + 2] / 255;
    }
    return { w, h, r, g, b };
}
export function kanaele({ w, h, r, g, b }) {
    const n = w * h, hell = new Float32Array(n), blau = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        hell[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
        blau[i] = b[i] - Math.max(r[i], g[i]);
    }
    return { w, h, hell, blau };
}
/** Anteil der Pixel mit blauer Tinte (für „Keine blaue Schrift gefunden“). */
export function blauAnteil(k) {
    let n = 0;
    for (const v of k.blau)
        if (v > TINTE)
            n++;
    return n / k.blau.length;
}
/** Dünne dunkle Linien: oben und unten (bzw. links und rechts) hell, in der Mitte dunkel, nicht blau. */
function linienMasken({ w, h, hell, blau }, K = 6, KONTRAST = 0.12) {
    const n = w * h, waag = new Uint8Array(n), senk = new Uint8Array(n);
    for (let y = K; y < h - K; y++)
        for (let x = K; x < w - K; x++) {
            const i = y * w + x;
            if (blau[i] > 0.04)
                continue;
            if (Math.min(hell[i - K * w], hell[i + K * w]) - hell[i] > KONTRAST)
                waag[i] = 1;
            if (Math.min(hell[i - K], hell[i + K]) - hell[i] > KONTRAST)
                senk[i] = 1;
        }
    return { waag, senk };
}
/** Linien als Kurven: in Streifen quer zur Linie Spitzen suchen, dann über die Streifen verketten.
 * quer=false: waagerechte Linien (a = x, b = y); quer=true: senkrechte (a = y, b = x). */
function kurven(maske, w, h, quer, STREIFEN = 60) {
    const lang = quer ? h : w, kurz = quer ? w : h;
    const at = (a, b) => (quer ? maske[a * w + b] : maske[b * w + a]);
    const spitzen = [];
    for (let s0 = 0; s0 + STREIFEN <= lang; s0 += STREIFEN / 2) {
        const p = new Float32Array(kurz);
        for (let a = s0; a < s0 + STREIFEN; a++)
            for (let b = 0; b < kurz; b++)
                p[b] += at(a, b);
        const q = Float32Array.from(p, (_, b) => (p[b - 1] ?? 0) + p[b] + (p[b + 1] ?? 0));
        const liste = [];
        for (let b = 2; b < kurz - 2; b++) {
            if (q[b] < 0.35 * STREIFEN || q[b] < q[b - 1] || q[b] < q[b + 1])
                continue;
            const letzte = liste.at(-1);
            if (letzte && b - letzte.b < 10) {
                if (q[b] > letzte.q)
                    liste[liste.length - 1] = { b, q: q[b] };
                continue;
            }
            liste.push({ b, q: q[b] });
        }
        spitzen.push({
            a: s0 + STREIFEN / 2,
            b: liste.map(({ b }) => { let s = 0, m = 0; for (let k = -3; k <= 3; k++) {
                s += (p[b + k] ?? 0) * (b + k);
                m += p[b + k] ?? 0;
            } return m ? s / m : b; }),
        });
    }
    const fertig = [], offen = [];
    for (const { a, b } of spitzen) {
        const frei = new Set(b.keys());
        for (const k of offen) {
            if (k.luecke > 3)
                continue;
            const [la, lb] = k.p.at(-1);
            const vor = k.p.length > 2 ? k.p.at(-3) : null;
            const steig = vor ? (lb - vor[1]) / (la - vor[0]) : 0;
            const erwartet = lb + steig * (a - la);
            let best = -1, bd = 7 + 2 * k.luecke;
            for (const j of frei) {
                const d = Math.abs(b[j] - erwartet);
                if (d < bd) {
                    bd = d;
                    best = j;
                }
            }
            if (best >= 0) {
                k.p.push([a, b[best]]);
                frei.delete(best);
                k.luecke = 0;
            }
            else
                k.luecke++;
        }
        for (const j of frei)
            offen.push({ p: [[a, b[j]]], luecke: 0 });
        for (let i = offen.length - 1; i >= 0; i--)
            if (offen[i].luecke > 3) {
                fertig.push(offen[i].p);
                offen.splice(i, 1);
            }
    }
    fertig.push(...offen.map((k) => k.p));
    return fertig.filter((p) => p.length >= 4).map((p) => p.map(([a, b]) => ({ a, b })));
}
/** Kurve auswerten: stückweise linear, außerhalb linear fortgesetzt (aus den äußeren Punkten). */
function wert(p, a) {
    const erst = p[0], letzt = p.at(-1);
    if (a <= erst.a) {
        const q = p[Math.min(3, p.length - 1)];
        return erst.b + ((q.b - erst.b) / (q.a - erst.a)) * (a - erst.a);
    }
    if (a >= letzt.a) {
        const q = p[Math.max(0, p.length - 4)];
        return letzt.b + ((letzt.b - q.b) / (letzt.a - q.a)) * (a - letzt.a);
    }
    let i = 1;
    while (p[i].a < a)
        i++;
    const u = (a - p[i - 1].a) / (p[i].a - p[i - 1].a);
    return p[i - 1].b + u * (p[i].b - p[i - 1].b);
}
const mitte = (k) => k[Math.floor(k.length / 2)];
const laenge = (k) => k.at(-1).a - k[0].a;
/** Schnittpunkt waagerechte Kurve (y über x) mit senkrechter Kurve (x über y). */
function schnitt(waag, senk) {
    let x = mitte(senk).b, y = wert(waag, x);
    for (let i = 0; i < 6; i++) {
        x = wert(senk, y);
        y = wert(waag, x);
    }
    return [x, y];
}
/**
 * Raster des Original-Blocks: 13 senkrechte Linien (6 Spieler × Punkte/Ansage) und bis zu `maxZeilen` + 1 waagerechte.
 * Ab der Oberkante von Spiel 1 (dort beginnen die Trennlinien Punkte|Ansage, im Kopf nicht).
 */
export function findeRaster(k, maxZeilen = 20) {
    const { w, h } = k;
    const { waag, senk } = linienMasken(k);
    const W = kurven(waag, w, h, false).filter((c) => laenge(c) > 0.25 * w);
    const S = kurven(senk, w, h, true).filter((c) => laenge(c) > 0.15 * h);
    const yRef = W.length ? W.map((c) => mitte(c).b).sort((a, b) => a - b)[Math.min(4, W.length - 1)] : h / 3;
    const s = S.map((c) => ({ c, x: wert(c, yRef) })).sort((a, b) => a.x - b.x);
    let senkrecht = null;
    for (let start = 0; start + 12 < s.length + 1 && !senkrecht; start++) {
        // ab „start“ abwechselnd breit, schmal; danach jeder Abstand wie der vor zwei Schritten (gleiche Art), mit Toleranz
        const wahl = [s[start]];
        let j = start + 1;
        while (wahl.length < 13 && j < s.length) {
            const abst = s[j].x - wahl.at(-1).x;
            const soll = wahl.length >= 3 ? wahl.at(-2).x - wahl.at(-3).x : null;
            const breitDran = wahl.length % 2 === 1;
            const ok = soll ? Math.abs(abst - soll) < 0.25 * soll : breitDran ? abst > 0.05 * w : abst > 0.02 * w;
            if (ok) {
                wahl.push(s[j]);
                j++;
            }
            else if (soll && abst < soll)
                j++;
            else
                break;
        }
        // Die Außenkante rechts (Weiß an dunklem Rand) ist keine dünne Linie: aus der Ansage-Breite von Spieler 5 ergänzen.
        if (wahl.length === 12) {
            const [a, b, c] = [wahl[9].c, wahl[10].c, wahl[11].c];
            const kante = c.map(({ a: y, b: x }) => ({ a: y, b: x + (wert(b, y) - wert(a, y)) }));
            wahl.push({ c: kante, x: wert(kante, yRef) });
        }
        if (wahl.length === 13) {
            const breit = wahl[1].x - wahl[0].x, schmal = wahl[2].x - wahl[1].x;
            if (breit > 1.5 * schmal)
                senkrecht = wahl;
        }
    }
    if (!senkrecht)
        return { fehler: "keinRaster" };
    const sk = senkrecht;
    const xMitte = (sk[0].x + sk[12].x) / 2;
    const w2 = W.map((c) => ({ c, y: wert(c, xMitte) })).sort((a, b) => a.y - b.y);
    const trennAnteil = (oben, unten) => {
        let treffer = 0, alle = 0;
        for (const i of [1, 3, 5, 7, 9]) {
            const c = sk[i].c;
            const x0 = wert(c, (wert(oben, wert(c, 0)) + wert(unten, wert(c, 0))) / 2);
            for (let y = wert(oben, x0) + 5; y < wert(unten, x0) - 5; y++) {
                const x = Math.round(wert(c, y));
                alle++;
                if ([-2, -1, 0, 1, 2].some((d) => senk[Math.round(y) * w + x + d]))
                    treffer++;
            }
        }
        return alle ? treffer / alle : 0;
    };
    const ersteIdx = w2.findIndex((l, i) => i + 1 < w2.length && trennAnteil(l.c, w2[i + 1].c) > 0.4);
    if (ersteIdx < 0)
        return { fehler: "keinRaster" };
    const waagerecht = [w2[ersteIdx]];
    for (let i = ersteIdx + 1; i < w2.length && waagerecht.length < maxZeilen + 1; i++) {
        const abst = w2[i].y - waagerecht.at(-1).y;
        const soll = waagerecht.length >= 2 ? waagerecht.at(-1).y - waagerecht.at(-2).y : null;
        if (soll ? Math.abs(abst - soll) < 0.3 * soll : abst > 0.015 * h)
            waagerecht.push(w2[i]);
        else if (soll && abst > 1.3 * soll)
            break;
    }
    if (waagerecht.length < 2)
        return { fehler: "keinRaster" };
    return { punkte: waagerecht.map((l) => sk.map((v) => schnitt(l.c, v.c))) };
}
/** Raster gerade ziehen: jedes Feld auf ein Rechteck, bilinear zwischen seinen vier Ecken. */
export function geradeZiehen(rgb, k, punkte, { ZEILE = 56, farbe = false } = {}) {
    const zeilen = punkte.length - 1, spalten = punkte[0].length - 1;
    const pt = (i, j) => punkte[i][j];
    const abst = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    let zh = 0;
    for (let i = 0; i < zeilen; i++)
        zh += abst(pt(i + 1, 0), pt(i, 0));
    zh /= zeilen;
    const breite = [];
    for (let j = 0; j < spalten; j++) {
        let s = 0;
        for (let i = 0; i <= zeilen; i++)
            s += abst(pt(i, j + 1), pt(i, j));
        breite.push(Math.max(20, Math.round((s / (zeilen + 1) / zh) * ZEILE)));
    }
    const xs = [0];
    for (const b of breite)
        xs.push(xs.at(-1) + b);
    const W = xs.at(-1), H = zeilen * ZEILE;
    const d = new Float32Array(W * H).fill(1), m = new Uint8Array(W * H);
    const rgba = farbe ? new Uint8ClampedArray(W * H * 4) : undefined;
    const hole = (a, x, y) => {
        const x0 = Math.floor(x), y0 = Math.floor(y);
        if (x0 < 0 || y0 < 0 || x0 + 1 >= k.w || y0 + 1 >= k.h)
            return 0;
        const fx = x - x0, fy = y - y0, i = y0 * k.w + x0;
        return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + k.w] * (1 - fx) + a[i + k.w + 1] * fx) * fy;
    };
    for (let i = 0; i < zeilen; i++)
        for (let j = 0; j < spalten; j++) {
            const [p00, p01, p10, p11] = [pt(i, j), pt(i, j + 1), pt(i + 1, j), pt(i + 1, j + 1)];
            const bj = breite[j];
            for (let yy = 0; yy < ZEILE; yy++)
                for (let xx = 0; xx < bj; xx++) {
                    const u = (xx + 0.5) / bj, v = (yy + 0.5) / ZEILE;
                    const sx = (p00[0] * (1 - u) + p01[0] * u) * (1 - v) + (p10[0] * (1 - u) + p11[0] * u) * v;
                    const sy = (p00[1] * (1 - u) + p01[1] * u) * (1 - v) + (p10[1] * (1 - u) + p11[1] * u) * v;
                    const bl = hole(k.blau, sx, sy), o = (i * ZEILE + yy) * W + xs[j] + xx;
                    d[o] = Math.max(0, 1 - Math.max(0, bl) * 4);
                    m[o] = bl > TINTE ? 1 : 0;
                    if (rgba) {
                        rgba[4 * o] = Math.round(hole(rgb.r, sx, sy) * 255);
                        rgba[4 * o + 1] = Math.round(hole(rgb.g, sx, sy) * 255);
                        rgba[4 * o + 2] = Math.round(hole(rgb.b, sx, sy) * 255);
                        rgba[4 * o + 3] = 255;
                    }
                }
        }
    return { w: W, h: H, d, tinte: m, xs, ZEILE, ...(rgba ? { rgba } : {}) };
}
/** Zusammenhängende Gebiete (8er-Nachbarschaft) einer Maske. */
export function gebiete(maske, w, h) {
    const marke = new Int32Array(w * h).fill(-1);
    const liste = [];
    const stapel = new Int32Array(w * h);
    for (let s = 0; s < w * h; s++) {
        if (!maske[s] || marke[s] >= 0)
            continue;
        const id = liste.length, g = { n: 0 };
        let top = 0;
        stapel[top++] = s;
        marke[s] = id;
        while (top) {
            const p = stapel[--top];
            const x = p % w, y = (p - x) / w;
            g.n++;
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = x + dx, ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h)
                        continue;
                    const q = ny * w + nx;
                    if (maske[q] && marke[q] < 0) {
                        marke[q] = id;
                        stapel[top++] = q;
                    }
                }
        }
        liste.push(g);
    }
    return { marke, liste };
}
//# sourceMappingURL=raster.js.map