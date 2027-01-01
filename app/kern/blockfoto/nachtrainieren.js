// Spec 049, Entscheidung 4: Nachtrainieren am Gerät (aus Spike 045, `ziffern/nachtrainieren-kern.mjs`).
// Startet mit dem ausgelieferten Netz und trainiert kurz auf den eigenen Ziffern der Runde (je mehrfach leicht verzerrt). Damit
// es nichts verlernt, bleibt es an die Ausgangsgewichte gebunden (`anker`), statt wie im Spike 3000 MNIST-Ziffern (2,3 MB) zu
// wiederholen. Gemessen 2026-12-30 (Tablet-Schreibproben A–F, echte Fotos): Felder 87,7 → 93,5 %, MNIST 99,4 → 98,4 % (wie mit
// Wiederholung). Ein Durchgang reicht.
import { erkenne, leer, TEILE, vorwaerts, zufall, zurueck } from "./netz.js";
/** Drehen, Strecken, Scheren und Verschieben um die Bildmitte. */
export function verzerren(bild, r) {
    const a = (r() - 0.5) * 0.42, s = 0.85 + r() * 0.25, sh = (r() - 0.5) * 0.5, sy = s * (0.9 + r() * 0.2);
    const tx = Math.floor(r() * 5) - 2, ty = Math.floor(r() * 5) - 2;
    const c = Math.cos(a), si = Math.sin(a);
    const out = new Float32Array(784);
    const px = (x, y) => (x >= 0 && x < 28 && y >= 0 && y < 28 ? bild[y * 28 + x] : 0);
    for (let y = 0; y < 28; y++)
        for (let x = 0; x < 28; x++) {
            const u = x - 14 - tx, v = y - 14 - ty;
            const qx = (c * u + si * v) / s - (sh * v) / sy + 14, qy = (-si * u + c * v) / sy + 14;
            const x0 = Math.floor(qx), y0 = Math.floor(qy), fx = qx - x0, fy = qy - y0;
            out[y * 28 + x] = (1 - fx) * (1 - fy) * px(x0, y0) + fx * (1 - fy) * px(x0 + 1, y0) + (1 - fx) * fy * px(x0, y0 + 1) + fx * fy * px(x0 + 1, y0 + 1);
        }
    return out;
}
export function kopiere(netz) {
    return Object.fromEntries(TEILE.map((t) => [t, Float32Array.from(netz[t])]));
}
/** Trainiert eine Kopie von `netz` nach; `netz` selbst bleibt unverändert. */
export function nachtrainieren(netz, eigene, o = {}) {
    const wiederholung = o.wiederholung ?? { x: [], y: [] };
    const { epochen = 1, mal = 5, lr = 0.005, seed = 1, batch = 32, anker = 1, fortschritt } = o;
    const n = kopiere(netz);
    const basis = netz;
    const schwung = leer(n);
    const r = zufall(seed);
    for (let ep = 0; ep < epochen; ep++) {
        const reihe = [];
        for (let k = 0; k < mal; k++)
            for (let i = 0; i < eigene.x.length; i++)
                reihe.push([0, i]);
        const anzahl = reihe.length;
        for (let k = 0; k < anzahl && wiederholung.x.length > 0; k++)
            reihe.push([1, Math.floor(r() * wiederholung.x.length)]);
        for (let i = reihe.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [reihe[i], reihe[j]] = [reihe[j], reihe[i]];
        }
        const rate = lr * Math.pow(0.5, ep);
        for (let b = 0; b < reihe.length; b += batch) {
            const g = leer(n);
            const ende = Math.min(b + batch, reihe.length);
            for (let k = b; k < ende; k++) {
                const [quelle, i] = reihe[k];
                const bild = quelle === 0 ? verzerren(eigene.x[i], r) : wiederholung.x[i];
                zurueck(n, vorwaerts(n, bild), quelle === 0 ? eigene.y[i] : wiederholung.y[i], g);
            }
            const m = ende - b;
            for (const t of TEILE) {
                const w = n[t], s = schwung[t], gt = g[t], w0 = basis[t];
                for (let j = 0; j < w.length; j++) {
                    s[j] = 0.9 * s[j] - rate * (gt[j] / m + anker * (w[j] - w0[j]));
                    w[j] += s[j];
                }
            }
            fortschritt?.((ep + ende / reihe.length) / epochen);
        }
    }
    return n;
}
export function genauigkeit(netz, satz) {
    let richtig = 0;
    for (let i = 0; i < satz.x.length; i++)
        if (erkenne(netz, satz.x[i]).klasse === satz.y[i])
            richtig++;
    return satz.x.length ? richtig / satz.x.length : 1;
}
/** Format der Ziffernsätze: je 1 Byte Klasse + 784 Byte Bild (0..255). */
export function ziffernAusBytes(bytes) {
    const x = [], y = [];
    for (let i = 0; i + 785 <= bytes.length; i += 785) {
        const k = bytes[i];
        if (k > 10)
            continue;
        y.push(k);
        x.push(Float32Array.from(bytes.subarray(i + 1, i + 785), (v) => v / 255));
    }
    return { x, y };
}
export function ziffernZuBytes(satz) {
    const b = new Uint8Array(satz.x.length * 785);
    satz.x.forEach((bild, i) => {
        b[i * 785] = satz.y[i];
        for (let j = 0; j < 784; j++)
            b[i * 785 + 1 + j] = Math.max(0, Math.min(255, Math.round(bild[j] * 255)));
    });
    return b;
}
//# sourceMappingURL=nachtrainieren.js.map