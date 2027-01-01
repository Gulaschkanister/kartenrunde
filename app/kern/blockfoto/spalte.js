// Spec 049: Die Regeln lesen mit (aus Spike 045, `echt/zeilen.mjs`, `spalteViterbi`). Für jeden Spieler die beste Folge von
// Punkteständen über alle Spiele, bei der jeder Schritt zu einer Ansage passt: getroffen +20 + 10 je Stich, daneben −10 je Stich
// Abweichung. Mit Wolke (Spec 052) darf die Ansage um 1 verschoben sein (kleine Strafe). Ein Schritt gegen die Regeln kostet STRAFE.
// Die Bombe ändert nichts an einer einzelnen Spalte, nur an der Stichsumme der Zeile (siehe `abgleich.ts`).
import { TABELLE_PUNKTE_MAX, TABELLE_PUNKTE_MIN } from "./zahl.js";
const STRAFE = 8;
/** Ein unlesbares Feld reißt die Kette nicht ab: die Regeln füllen es (und es bleibt unsicher). */
const BODEN = 25;
/** Unsicher heißt: die beste andere Lesart wäre kaum schlechter (Spike: Abstand unter 2). */
export const MARGE = 2;
/** Mit Sonderkarten fällt ein Lesefehler über die Regeln seltener auf: strenger markieren (Spec 049, Entscheidung 5). */
export const MARGE_SONDERKARTEN = 4;
/** Strafe für eine Wolke in der Spalte: Ohne Not soll die Wahl nicht auf die Wolke ausweichen. */
const WOLKE_KOSTEN = 1;
/** Mögliche Punkte eines Spiels mit `nr` Karten bei Ansage `a`: getroffen oder 1…nr daneben (Stiche 0…nr). */
export function passtSchritt(diff, a, nr) {
    if (a < 0 || a > nr)
        return false;
    if (diff === 20 + 10 * a)
        return true;
    if (diff >= 0 || diff % 10 !== 0)
        return false;
    const k = -diff / 10;
    return a + k <= nr || a - k >= 0;
}
/** Wertebereich der Stände je nach Spielzahl (alle Spiele getroffen bzw. alle maximal daneben), gedeckelt. */
function werte(runden) {
    let hi = 0, lo = 0;
    for (let r = 1; r <= runden; r++) {
        hi += 20 + 10 * r;
        lo -= 10 * r;
    }
    hi = Math.min(hi, TABELLE_PUNKTE_MAX);
    lo = Math.max(lo, TABELLE_PUNKTE_MIN);
    const liste = [];
    for (let v = lo; v <= hi; v += 10)
        liste.push(v);
    return liste;
}
/** Spalte eines Spielers: `staende[r]`, `ansagen[r]` sind die Lesungen von Spiel r+1. */
export function spalteWaehlen(staende, ansagen, { wolke = false, marge = MARGE } = {}) {
    const R = staende.length;
    if (!R)
        return [];
    const WERTE = werte(R), W = WERTE.length, iNull = WERTE.indexOf(0);
    const sw = staende.map((f) => WERTE.map((v) => Math.max(f.bewerte(String(v)), f.bestwert - BODEN)));
    const aw = ansagen.map((f, r) => Array.from({ length: r + 2 }, (_, a) => Math.max(f.bewerte(String(a)), f.bestwert - BODEN)));
    // Die Kosten eines Schritts hängen nur vom Abstand d = k − q der Stände ab (Stände in 10er-Schritten): Tabelle je Spiel.
    const kostenD = (d, a, nr) => {
        const diff = 10 * d;
        if (passtSchritt(diff, a, nr))
            return 0;
        if (wolke && (passtSchritt(diff, a - 1, nr) || passtSchritt(diff, a + 1, nr)))
            return WOLKE_KOSTEN;
        return STRAFE;
    };
    const D = 2 * W - 1;
    // T[r][d+W-1] = bester Übergang über die Ansage, TA = die Ansage dazu, KD[r][(d+W-1)*A + a] = Kosten mit Ansage a
    const T = [], TA = [], KD = [];
    for (let r = 0; r < R; r++) {
        const awr = aw[r], A = awr.length, t = new Float64Array(D), ta = new Int16Array(D), kd = new Float64Array(D * A);
        for (let i = 0; i < D; i++) {
            let best = -Infinity, ba = 0;
            for (let a = 0; a < A; a++) {
                const c = kostenD(i - (W - 1), a, r + 1);
                kd[i * A + a] = c;
                const s = awr[a] - c;
                if (s > best) {
                    best = s;
                    ba = a;
                }
            }
            t[i] = best;
            ta[i] = ba;
        }
        T.push(t);
        TA.push(ta);
        KD.push(kd);
    }
    const start = Float64Array.from(WERTE, (_, k) => (k === iNull ? 0 : -Infinity));
    const fwd = [];
    let vorher = start;
    for (let r = 0; r < R; r++) {
        const neu = new Float64Array(W).fill(-Infinity), Tr = T[r], swr = sw[r];
        for (let q = 0; q < W; q++) {
            const v = vorher[q];
            if (v === -Infinity)
                continue;
            for (let k = 0; k < W; k++) {
                const s = v + Tr[k - q + W - 1] + swr[k];
                if (s > neu[k])
                    neu[k] = s;
            }
        }
        fwd.push(neu);
        vorher = neu;
    }
    const bwd = Array.from({ length: R }, () => new Float64Array(W));
    for (let r = R - 2; r >= 0; r--) {
        const Tn = T[r + 1], swn = sw[r + 1], bn = bwd[r + 1], br = bwd[r];
        for (let q = 0; q < W; q++) {
            let b = -Infinity;
            for (let k = 0; k < W; k++) {
                const s = Tn[k - q + W - 1] + swn[k] + bn[k];
                if (s > b)
                    b = s;
            }
            br[q] = b;
        }
    }
    const letzte = fwd[R - 1];
    let gesamt = -Infinity, k = 0;
    letzte.forEach((v, i) => { if (v > gesamt) {
        gesamt = v;
        k = i;
    } });
    // Alternativen zählen nur, wenn sie höchstens `marge` schlechter sind: Wege, die schon schlechter sind, werden übersprungen.
    const grenze = gesamt - marge;
    const weg = [];
    for (let r = R - 1; r >= 0; r--) {
        const vor = r ? fwd[r - 1] : start, Tr = T[r], fr = fwd[r], br = bwd[r], swr = sw[r];
        let q = -1, bq = -Infinity;
        for (let i = 0; i < W; i++) {
            if (vor[i] === -Infinity)
                continue;
            const s = vor[i] + Tr[k - i + W - 1];
            if (s > bq) {
                bq = s;
                q = i;
            }
        }
        const a = TA[r][k - q + W - 1];
        let altS = -Infinity;
        for (let kk = 0; kk < W; kk++)
            if (kk !== k) {
                const s = fr[kk] + br[kk];
                if (s > altS)
                    altS = s;
            }
        let altA = -Infinity;
        const awr = aw[r], A = awr.length, kd = KD[r];
        for (let kk = 0; kk < W; kk++) {
            const rest = swr[kk] + br[kk];
            if (fr[kk] + br[kk] < grenze)
                continue; // kein Weg durch diesen Stand kommt an die Grenze
            for (let qq = 0; qq < W; qq++) {
                const v = vor[qq];
                if (v === -Infinity || v + Tr[kk - qq + W - 1] + rest < grenze)
                    continue;
                const i = (kk - qq + W - 1) * A;
                for (let aa = 0; aa < A; aa++) {
                    if (aa === a)
                        continue;
                    const s = v + awr[aa] - kd[i + aa] + rest;
                    if (s > altA)
                        altA = s;
                }
            }
        }
        const regelwidrig = kostenD(k - q, a, r + 1) >= STRAFE;
        weg.unshift({
            stand: WERTE[k], ansage: a, regelwidrig,
            unsicherStand: regelwidrig || gesamt - altS < marge,
            unsicherAnsage: regelwidrig || gesamt - altA < marge,
        });
        k = q;
    }
    return weg;
}
//# sourceMappingURL=spalte.js.map