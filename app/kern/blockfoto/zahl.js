// Spec 049: Zahlen in den Feldern lesen, auch wenn die Ziffern zusammenhängen (aus Spike 045, `echt/zahl.mjs`).
// 1. Striche dem Feld zuordnen, in dem der größte Teil liegt (statt an der Linie abzuschneiden).
// 2. Je Feld mehrere Schnitte ausprobieren; das Netz bewertet jedes Stück, das Format des Felds entscheidet mit:
//    Punkte = Vielfaches von 10 (endet auf 0, evtl. Minus), Ansage = kleine Zahl.
import { erkenne, KLASSEN, LEER, MINUS } from "./netz.js";
import { gebiete } from "./raster.js";
/** Kosten je Stück: lieber nicht unnötig zerschneiden. */
const STUECK = 0.3;
/** Tinte je Feld, Zeile für Zeile, Spalte für Spalte. */
export function felderZuordnen(g, zeilen, M = 12) {
    const { w: W, h: H, d, tinte, xs, ZEILE } = g;
    const { marke, liste } = gebiete(tinte, W, H);
    const spalte = new Int16Array(W);
    for (let j = 0; j + 1 < xs.length; j++)
        for (let x = xs[j]; x < xs[j + 1]; x++)
            spalte[x] = j;
    const S = xs.length - 1, zelleVon = (i) => Math.floor(((i / W) | 0) / ZEILE) * S + spalte[i % W];
    const masse = liste.map(() => new Map());
    for (let i = 0; i < W * H; i++) {
        const gb = marke[i];
        if (gb < 0)
            continue;
        const z = zelleVon(i);
        masse[gb].set(z, (masse[gb].get(z) ?? 0) + 1);
    }
    const ziel = liste.map((gb, k) => {
        if (gb.n < 15)
            return null;
        let best = -1, bm = 0;
        for (const [z, m] of masse[k])
            if (m > bm) {
                bm = m;
                best = z;
            }
        return bm >= 0.7 * gb.n ? best : -1; // -1: aufteilen nach Feld
    });
    const felder = [];
    for (let i = 0; i < zeilen; i++)
        for (let j = 0; j < S; j++) {
            const x0 = Math.max(0, xs[j] - M), x1 = Math.min(W, xs[j + 1] + M), y0 = Math.max(0, i * ZEILE - M), y1 = Math.min(H, (i + 1) * ZEILE + M);
            const w = x1 - x0, h = y1 - y0, f = new Float32Array(w * h), z = i * S + j;
            for (let y = y0; y < y1; y++)
                for (let x = x0; x < x1; x++) {
                    const q = y * W + x, gb = marke[q];
                    if (gb < 0)
                        continue;
                    const zg = ziel[gb];
                    if (zg === null || zg === undefined)
                        continue;
                    if (zg === z || (zg === -1 && zelleVon(q) === z && (masse[gb].get(z) ?? 0) >= 0.15 * liste[gb].n))
                        f[(y - y0) * w + x - x0] = 1 - d[q];
                }
            felder.push({ w, h, d: f });
        }
    return felder;
}
/** Ein Stück (Spalten a..b-1) auf 28×28 wie MNIST: Rahmen um die Tinte, Schwerpunkt in die Mitte, längere Seite 20 px. */
function zeichne(f, a, b) {
    const { w, h, d } = f;
    let x0 = b, x1 = a - 1, y0 = h, y1 = -1, sx = 0, sy = 0, s = 0;
    for (let y = 0; y < h; y++)
        for (let x = a; x < b; x++) {
            const v = d[y * w + x];
            if (v < 0.2)
                continue;
            if (x < x0)
                x0 = x;
            if (x > x1)
                x1 = x;
            if (y < y0)
                y0 = y;
            if (y > y1)
                y1 = y;
            sx += x * v;
            sy += y * v;
            s += v;
        }
    if (!s)
        return null;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, skala = 20 / Math.max(bw, bh), cx = sx / s, cy = sy / s;
    const bild = new Float32Array(784);
    let max = 0;
    for (let ty = 0; ty < 28; ty++)
        for (let tx = 0; tx < 28; tx++) {
            const qa = cx + (tx - 14) / skala, qb = cx + (tx - 13) / skala, ra = cy + (ty - 14) / skala, rb = cy + (ty - 13) / skala;
            let summe = 0, n = 0;
            for (let y = Math.floor(ra); y < Math.max(Math.floor(ra) + 1, Math.ceil(rb)); y++)
                for (let x = Math.floor(qa); x < Math.max(Math.floor(qa) + 1, Math.ceil(qb)); x++) {
                    n++;
                    if (x < a || x >= b || x < 0 || y < 0 || x >= w || y >= h)
                        continue;
                    summe += d[y * w + x];
                }
            const v = n ? summe / n : 0;
            bild[ty * 28 + tx] = v;
            if (v > max)
                max = v;
        }
    if (max > 0)
        for (let i = 0; i < 784; i++)
            bild[i] = Math.min(1, bild[i] / max);
    return { bild, bw, bh, masse: s };
}
const LEERE_LESUNG = { text: "", bestwert: 0, bewerte: (s) => (s === "" ? 0 : -Infinity), stuecke: () => null };
/** Feld lesen. art: "punkte" (Stand) oder "ansage". */
export function liesZahl(f, netz, art) {
    const { w, h, d } = f;
    const P = new Float32Array(w);
    let gesamt = 0, ya = h, yb = -1;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const v = d[y * w + x];
            if (v < 0.2)
                continue;
            P[x] += v;
            gesamt += v;
            if (y < ya)
                ya = y;
            if (y > yb)
                yb = y;
        }
    if (gesamt < 40)
        return LEERE_LESUNG;
    const H = yb - ya + 1;
    let xa = 0;
    while (P[xa] === 0)
        xa++;
    let xb = w - 1;
    while (P[xb] === 0)
        xb--;
    // Schnittstellen: Lücken und dünne Stellen im Spaltenprofil
    const nz = [...P.slice(xa, xb + 1)].filter((v) => v > 0).sort((a, b) => a - b), median = nz[Math.floor(nz.length / 2)];
    const kand = [];
    for (let x = xa + 2; x <= xb - 1; x++) {
        if (P[x] === 0 && P[x - 1] > 0)
            kand.push({ x, v: -1 });
        else if (P[x] <= 0.6 * median && P[x] <= Math.min(P[x - 1], P[x + 1]) && P[x] <= Math.min(P[x - 2] ?? 1e9, P[x + 2] ?? 1e9))
            kand.push({ x, v: P[x] });
    }
    const schnitte = [];
    for (const k of kand.sort((a, b) => a.v - b.v))
        if (schnitte.every((s) => Math.abs(s - k.x) > 0.12 * H) && schnitte.length < 12)
            schnitte.push(k.x);
    // dazu gleichmäßige Schnitte: zusammenhängende Ziffern haben oft keine dünne Stelle
    const schritt = Math.max(3, Math.round(0.14 * H));
    for (let x = xa + schritt; x < xb - 1; x += schritt)
        if (schnitte.every((s) => Math.abs(s - x) > 0.07 * H))
            schnitte.push(x);
    const pos = [xa, ...schnitte.sort((a, b) => a - b), xb + 1];
    const cache = new Map();
    const stueck = (i, j) => {
        const key = i * 1000 + j;
        const c = cache.get(key);
        if (c !== undefined)
            return c;
        const a = pos[i], b = pos[j], breite = b - a;
        let erg = null;
        if (breite >= 0.08 * H && breite <= 1.35 * H) {
            const z = zeichne(f, a, b);
            if (z && z.masse >= 0.04 * gesamt) {
                const { p } = erkenne(netz, z.bild);
                const lp = Array.from(p, (v) => Math.log(Math.max(v, 1e-6)));
                // Ziffern sind etwa so hoch wie die ganze Zahl; ein Minus ist flach.
                if (z.bh < 0.5 * H)
                    for (let k = 0; k < 10; k++)
                        lp[k] -= 3;
                if (!(z.bh < 0.45 * H && z.bw > 1.3 * z.bh))
                    lp[MINUS] -= 3;
                erg = { lp, bild: z.bild };
            }
        }
        cache.set(key, erg);
        return erg;
    };
    const erlaubt = (n, k, z) => {
        if (z === LEER)
            return false;
        if (art === "ansage")
            return z !== MINUS && (n === 1 || k > 0 || z > 0) && n <= 2;
        // Punkte: "0" oder [-][1-9][0-9]*0
        if (n === 1)
            return z === 0;
        if (k === n - 1)
            return z === 0;
        if (k === 0)
            return z === MINUS || (z >= 1 && z <= 9);
        return z <= 9;
    };
    const ergebnisse = new Map();
    /** Ansagen haben höchstens zwei Ziffern, Punkte höchstens vier Zeichen („-120“, „1230“). */
    const maxTeile = art === "ansage" ? 2 : 4;
    const weg = (i, folge) => {
        if (i === pos.length - 1) {
            const n = folge.length;
            let s = 0, text = "";
            for (let k = 0; k < n; k++) {
                const lp = folge[k];
                let best = -1;
                for (let z = 0; z < 12; z++) {
                    if (!erlaubt(n, k, z))
                        continue;
                    if (z === MINUS && n < 3)
                        continue; // Minus nur vorn und mit mindestens zwei Ziffern („-10“)
                    if (k === 1 && text === "-" && z === 0)
                        continue;
                    if (best < 0 || lp[z] > lp[best])
                        best = z;
                }
                if (best < 0)
                    return;
                s += lp[best];
                text += KLASSEN[best];
            }
            s -= STUECK * n;
            if (!ergebnisse.has(text) || ergebnisse.get(text) < s)
                ergebnisse.set(text, s);
            return;
        }
        if (folge.length >= maxTeile)
            return;
        // Das letzte erlaubte Stück muss bis zum Ende der Zahl reichen: nur Stücke rechnen, die noch zu einer Lesart führen.
        const ab = folge.length + 1 === maxTeile ? pos.length - 1 : i + 1;
        for (let j = ab; j < pos.length; j++) {
            const st = stueck(i, j);
            if (st)
                weg(j, [...folge, st.lp]);
        }
    };
    weg(0, []);
    const zeichen = (text) => [...text].map((c) => (c === "-" ? MINUS : Number(c)));
    // Beliebige Zeichenfolge bewerten (beste Zerlegung genau in diese Zeichen), für die Regeln der Spalte.
    const zerlege = (text) => {
        const z = zeichen(text), n = z.length, m = pos.length;
        if (!n || n > 4 || z.some((v) => !Number.isInteger(v)))
            return { wert: -Infinity, weg: [] };
        let best = new Float64Array(m).fill(-Infinity);
        best[0] = 0;
        const von = [];
        for (let k = 0; k < n; k++) {
            const neu = new Float64Array(m).fill(-Infinity), v = new Int32Array(m).fill(-1);
            // Für das letzte Zeichen zählt nur das Stück bis zum Ende, davor bleibt Platz für die restlichen Zeichen.
            const bis = k === n - 1 ? m - 1 : m - 1 - (n - 1 - k);
            for (let i = 0; i < m; i++)
                if (best[i] > -Infinity)
                    for (let j = k === n - 1 ? m - 1 : i + 1; j <= bis; j++) {
                        const st = stueck(i, j);
                        if (st && best[i] + st.lp[z[k]] > neu[j]) {
                            neu[j] = best[i] + st.lp[z[k]];
                            v[j] = i;
                        }
                    }
            best = neu;
            von.push(v);
        }
        const grenzen = [m - 1];
        for (let k = n - 1; k >= 0 && grenzen[0] >= 0; k--)
            grenzen.unshift(von[k][grenzen[0]]);
        return { wert: best[m - 1] - STUECK * n, weg: grenzen };
    };
    const bewerte = (text) => zerlege(text).wert;
    const stuecke = (text) => {
        const { wert, weg } = zerlege(text);
        if (wert === -Infinity || weg.some((g) => g < 0))
            return null;
        const bilder = [];
        for (let k = 0; k + 1 < weg.length; k++) {
            const st = stueck(weg[k], weg[k + 1]);
            if (!st)
                return null;
            bilder.push(st.bild);
        }
        return bilder;
    };
    // Nichts im Format lesbar: wie ein unlesbares Feld behandeln (die Regeln füllen es, es bleibt unsicher).
    if (!ergebnisse.size)
        return { text: "?", bestwert: 0, bewerte, stuecke };
    const [text, bestwert] = [...ergebnisse].sort((a, b) => b[1] - a[1])[0];
    return { text, bestwert, bewerte, stuecke };
}
// ---------- Tabellen: Lesungen zwischen Workern verschicken ----------
/** Punktestände in der Tabelle: −500 … 1000 in 10er-Schritten (wie der Wertebereich der Regeln, `spalte.ts`). */
export const TABELLE_PUNKTE_MIN = -500;
export const TABELLE_PUNKTE_MAX = 1000;
/** Ansagen 0 … 23 (69 Karten, 3 Spieler). */
export const TABELLE_ANSAGE_MAX = 23;
export function tabelleAus(l, art) {
    const werte = art === "punkte"
        ? Float32Array.from({ length: (TABELLE_PUNKTE_MAX - TABELLE_PUNKTE_MIN) / 10 + 1 }, (_, i) => l.bewerte(String(TABELLE_PUNKTE_MIN + 10 * i)))
        : Float32Array.from({ length: TABELLE_ANSAGE_MAX + 1 }, (_, a) => l.bewerte(String(a)));
    return { art, text: l.text, bestwert: l.bestwert, werte };
}
/** Lesung aus einer Tabelle: bewertet ganze Zahlen im Bereich der Tabelle, alles andere ist unmöglich. */
export function lesungAus(t) {
    const bewerte = (text) => {
        if (!/^-?\d+$/.test(text))
            return text === "" && t.text === "" ? 0 : -Infinity;
        const v = Number(text);
        if (t.art === "ansage")
            return v >= 0 && v <= TABELLE_ANSAGE_MAX ? t.werte[v] : -Infinity;
        if (v % 10 !== 0 || v < TABELLE_PUNKTE_MIN || v > TABELLE_PUNKTE_MAX)
            return -Infinity;
        return t.werte[(v - TABELLE_PUNKTE_MIN) / 10];
    };
    return { text: t.text, bestwert: t.bestwert, bewerte, stuecke: () => null };
}
//# sourceMappingURL=zahl.js.map