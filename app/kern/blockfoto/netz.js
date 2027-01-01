// Spec 049: kleines CNN für handgeschriebene Ziffern, ohne Bibliothek (aus Spike 045, `ziffern/netz.mjs`).
// Eingabe 28×28 (Tinte hell auf dunkel, 0..1). Aufbau: Conv 5×5×8 → ReLU → Pool 2 → Conv 5×5×16 → ReLU → Pool 2 → FC 64 → FC 12.
// Reines TS ohne DOM: läuft im Worker, im Browser und in Node-Tests.
export const KLASSEN = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "-", "leer"];
export const MINUS = 10;
export const LEER = 11;
const K = KLASSEN.length;
export const TEILE = ["c1w", "c1b", "c2w", "c2b", "f1w", "f1b", "f2w", "f2b"];
/** Größen je Teil: daran wird ein geladenes Modell geprüft. */
const GROESSE = { c1w: 200, c1b: 8, c2w: 3200, c2b: 16, f1w: 16384, f1b: 64, f2w: 64 * K, f2b: K };
function base64Bytes(text) {
    const roh = atob(text);
    const b = new Uint8Array(roh.length);
    for (let i = 0; i < roh.length; i++)
        b[i] = roh.charCodeAt(i);
    return b;
}
function bytesBase64(b) {
    let s = "";
    for (let i = 0; i < b.length; i += 0x8000)
        s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(s);
}
/** Modell aus der Datei; wirft bei falschem Aufbau (Daten von außen, z. B. aus dem Speicher). */
export function netzAus(modell) {
    const m = modell;
    if (!m || typeof m !== "object" || !Array.isArray(m.klassen) || m.klassen.join() !== KLASSEN.join() || !m.teile || typeof m.teile !== "object") {
        throw new Error("Ziffernmodell hat einen unbekannten Aufbau");
    }
    const netz = {};
    for (const t of TEILE) {
        const teil = m.teile[t];
        if (!teil || typeof teil.s !== "number" || !Number.isFinite(teil.s) || typeof teil.w !== "string")
            throw new Error(`Ziffernmodell: Teil ${t} fehlt`);
        const b = base64Bytes(teil.w);
        if (b.length !== GROESSE[t])
            throw new Error(`Ziffernmodell: Teil ${t} hat die falsche Größe`);
        const i8 = new Int8Array(b.buffer, b.byteOffset, b.length);
        netz[t] = Float32Array.from(i8, (v) => v * teil.s);
    }
    return netz;
}
/** Netz in das gespeicherte Format (int8 je Teil). */
export function modellAus(netz) {
    const teile = {};
    for (const t of TEILE) {
        const a = netz[t];
        let m = 0;
        for (const v of a)
            m = Math.max(m, Math.abs(v));
        const s = m / 127 || 1;
        const i8 = new Int8Array(a.length);
        for (let i = 0; i < a.length; i++)
            i8[i] = Math.round(a[i] / s);
        teile[t] = { s, w: bytesBase64(new Uint8Array(i8.buffer)) };
    }
    return { klassen: [...KLASSEN], teile };
}
/** Kleiner Zufallsgenerator mit Startwert (für Verzerren und Mischen, wiederholbar). */
export function zufall(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
export const leer = (netz) => Object.fromEntries(TEILE.map((t) => [t, new Float32Array(netz[t].length)]));
function conv(inp, ci, h, w, wt, b, co) {
    const oh = h - 4, ow = w - 4, out = new Float32Array(co * oh * ow);
    for (let o = 0; o < co; o++) {
        for (let y = 0; y < oh; y++) {
            for (let x = 0; x < ow; x++) {
                let s = b[o];
                for (let c = 0; c < ci; c++) {
                    const ib = c * h * w, wb = (o * ci + c) * 25;
                    for (let ky = 0; ky < 5; ky++) {
                        const i = ib + (y + ky) * w + x, j = wb + ky * 5;
                        s += inp[i] * wt[j] + inp[i + 1] * wt[j + 1] + inp[i + 2] * wt[j + 2] + inp[i + 3] * wt[j + 3] + inp[i + 4] * wt[j + 4];
                    }
                }
                out[(o * oh + y) * ow + x] = s > 0 ? s : 0;
            }
        }
    }
    return out;
}
function convZurueck(inp, ci, h, w, wt, co, dOut, out, gw, gb, mitEingabe) {
    const oh = h - 4, ow = w - 4;
    const dInp = mitEingabe ? new Float32Array(ci * h * w) : null;
    for (let o = 0; o < co; o++) {
        for (let y = 0; y < oh; y++) {
            for (let x = 0; x < ow; x++) {
                const k = (o * oh + y) * ow + x;
                if (out[k] <= 0)
                    continue;
                const g = dOut[k];
                if (g === 0)
                    continue;
                gb[o] += g;
                for (let c = 0; c < ci; c++) {
                    const ib = c * h * w, wb = (o * ci + c) * 25;
                    for (let ky = 0; ky < 5; ky++) {
                        const i = ib + (y + ky) * w + x, j = wb + ky * 5;
                        for (let kx = 0; kx < 5; kx++) {
                            gw[j + kx] += g * inp[i + kx];
                            if (dInp)
                                dInp[i + kx] += g * wt[j + kx];
                        }
                    }
                }
            }
        }
    }
    return dInp;
}
function pool(inp, c, h, w) {
    const oh = h / 2, ow = w / 2, out = new Float32Array(c * oh * ow), arg = new Int32Array(c * oh * ow);
    for (let k = 0; k < c; k++) {
        for (let y = 0; y < oh; y++) {
            for (let x = 0; x < ow; x++) {
                let best = -Infinity, bi = 0;
                for (let dy = 0; dy < 2; dy++)
                    for (let dx = 0; dx < 2; dx++) {
                        const i = k * h * w + (2 * y + dy) * w + 2 * x + dx;
                        if (inp[i] > best) {
                            best = inp[i];
                            bi = i;
                        }
                    }
                const o = (k * oh + y) * ow + x;
                out[o] = best;
                arg[o] = bi;
            }
        }
    }
    return { out, arg };
}
function fc(inp, nIn, wt, b, nOut, relu) {
    const out = new Float32Array(nOut);
    for (let o = 0; o < nOut; o++) {
        let s = b[o];
        const wb = o * nIn;
        for (let i = 0; i < nIn; i++)
            s += inp[i] * wt[wb + i];
        out[o] = relu && s < 0 ? 0 : s;
    }
    return out;
}
export function vorwaerts(n, bild) {
    const c1 = conv(bild, 1, 28, 28, n.c1w, n.c1b, 8);
    const p1 = pool(c1, 8, 24, 24);
    const c2 = conv(p1.out, 8, 12, 12, n.c2w, n.c2b, 16);
    const p2 = pool(c2, 16, 8, 8);
    const h1 = fc(p2.out, 256, n.f1w, n.f1b, 64, true);
    const z = fc(h1, 64, n.f2w, n.f2b, K, false);
    let m = -Infinity;
    for (const v of z)
        if (v > m)
            m = v;
    const p = new Float32Array(K);
    let s = 0;
    for (let i = 0; i < K; i++) {
        p[i] = Math.exp(z[i] - m);
        s += p[i];
    }
    for (let i = 0; i < K; i++)
        p[i] /= s;
    return { bild, c1, p1, c2, p2, h1, p };
}
/** Gradienten eines Beispiels auf g addieren; gibt den Verlust zurück. */
export function zurueck(n, f, ziel, g) {
    const d = Float32Array.from(f.p);
    d[ziel] -= 1;
    for (let o = 0; o < K; o++) {
        g.f2b[o] += d[o];
        for (let i = 0; i < 64; i++)
            g.f2w[o * 64 + i] += d[o] * f.h1[i];
    }
    const dh1 = new Float32Array(64);
    for (let i = 0; i < 64; i++) {
        if (f.h1[i] <= 0)
            continue;
        let s = 0;
        for (let o = 0; o < K; o++)
            s += d[o] * n.f2w[o * 64 + i];
        dh1[i] = s;
    }
    const dp2 = new Float32Array(256);
    for (let o = 0; o < 64; o++) {
        const go = dh1[o];
        if (go === 0)
            continue;
        g.f1b[o] += go;
        const wb = o * 256;
        for (let i = 0; i < 256; i++) {
            g.f1w[wb + i] += go * f.p2.out[i];
            dp2[i] += go * n.f1w[wb + i];
        }
    }
    const dc2 = new Float32Array(16 * 64);
    for (let i = 0; i < 256; i++)
        dc2[f.p2.arg[i]] += dp2[i];
    const dp1 = convZurueck(f.p1.out, 8, 12, 12, n.c2w, 16, dc2, f.c2, g.c2w, g.c2b, true);
    const dc1 = new Float32Array(8 * 576);
    for (let i = 0; i < 8 * 144; i++)
        dc1[f.p1.arg[i]] += dp1[i];
    convZurueck(f.bild, 1, 28, 28, n.c1w, 8, dc1, f.c1, g.c1w, g.c1b, false);
    return -Math.log(Math.max(f.p[ziel], 1e-9));
}
export function erkenne(n, bild) {
    const { p } = vorwaerts(n, bild);
    let best = 0;
    for (let i = 1; i < K; i++)
        if (p[i] > p[best])
            best = i;
    return { klasse: best, sicherheit: p[best], p };
}
//# sourceMappingURL=netz.js.map