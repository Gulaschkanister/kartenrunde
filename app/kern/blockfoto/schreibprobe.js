// Spec 049, Entscheidung 4: Schreibprobe. Die App zeigt ein regelgerechtes Wizard-Spiel (wie die Vorlagen im Spike 045), jeder
// Schreiber schreibt es auf ein leeres Blockblatt ab. Weil die richtigen Zahlen bekannt sind, wird aus dem Foto gelernt, ohne dass
// jemand etwas abtippt.
import { zufall } from "./netz.js";
export const PROBE_SPIELER = 6;
export const PROBE_SPIELE = 10;
/** Ein regelgerechtes Spiel (Stiche zufällig verteilt, Ansagen meist getroffen), fest zum Startwert. */
export function schreibprobe(startwert, spieler = PROBE_SPIELER, spiele = PROBE_SPIELE) {
    const r = zufall(startwert);
    const stand = new Array(spieler).fill(0);
    const ansagen = [], staende = [];
    for (let nr = 1; nr <= spiele; nr++) {
        const stiche = new Array(spieler).fill(0);
        for (let k = 0; k < nr; k++)
            stiche[Math.floor(r() * spieler)]++;
        const ansage = stiche.map((s) => {
            if (r() < 0.6)
                return s;
            const d = 1 + Math.floor(r() * 2);
            const a = r() < 0.5 ? s - d : s + d;
            return a < 0 || a > nr ? (s === 0 ? 1 : s - 1) : a;
        });
        for (let p = 0; p < spieler; p++)
            stand[p] += ansage[p] === stiche[p] ? 20 + 10 * stiche[p] : -10 * Math.abs(ansage[p] - stiche[p]);
        ansagen.push(ansage);
        staende.push([...stand]);
    }
    return { ansagen, staende };
}
/** Startwert aus der Runden-ID: dieselbe Runde sieht immer dieselbe Vorlage. */
export function probeStartwert(rundeId) {
    let s = 2166136261;
    for (let i = 0; i < rundeId.length; i++)
        s = Math.imul(s ^ rundeId.charCodeAt(i), 16777619);
    return s >>> 0;
}
/** Richtige Texte der Felder [Spiel][Spalte] wie im Leser: Spalte 2p = Punkte, 2p+1 = Ansage. */
export function probeTexte(p) {
    return p.staende.map((zeile, i) => zeile.flatMap((stand, q) => [String(stand), String(p.ansagen[i][q])]));
}
//# sourceMappingURL=schreibprobe.js.map