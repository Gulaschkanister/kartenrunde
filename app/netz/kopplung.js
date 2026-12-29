// Spec 051: Homepage per QR-Code koppeln. Rein, ohne DOM: Anker des Links hinein, Adresse und Schlüssel heraus.
// Format v1 (abgestimmt mit der Homepage): #/homepage-koppeln?adresse=<Basisadresse>&schluessel=<Schlüssel>&v=1
import { pruefeAdresse } from "./export.js";
export const KOPPELN_PFAD = "#/homepage-koppeln";
export const KOPPELN_FREMD = "Dieser QR-Code zum Koppeln gehört zu einer anderen Adresse von Kartenrunde. Auf der Homepage die Adresse von Kartenrunde prüfen.";
export const KOPPELN_UNGUELTIG = "Dieser QR-Code zum Koppeln ist ungültig. Auf der Homepage einen neuen anzeigen lassen.";
/** Ist dieser Anker (location.hash) ein Kopplungs-Link? */
export function istKopplung(anker) {
    return anker === KOPPELN_PFAD || anker.startsWith(`${KOPPELN_PFAD}?`);
}
/** Schlüssel: 32–512 sichtbare ASCII-Zeichen (Base64 der Homepage passt). */
function schluesselGueltig(s) {
    return s.length >= 32 && s.length <= 512 && /^[\x21-\x7E]+$/.test(s);
}
/** Liest und prüft einen Kopplungs-Link (nur den Anker). Ungültiges ergibt immer dieselbe Meldung, ohne Werte zu nennen. */
export function kopplungAus(anker) {
    const falsch = { ok: false, meldung: KOPPELN_UNGUELTIG };
    if (!istKopplung(anker) || anker.length > 2000)
        return falsch;
    const abfrage = anker.slice(KOPPELN_PFAD.length + 1);
    let p;
    try {
        p = new URLSearchParams(abfrage);
    }
    catch {
        return falsch;
    }
    // Jedes Feld genau einmal; nichts Unbekanntes.
    const namen = [...p.keys()];
    if (namen.length !== 3 || new Set(namen).size !== 3)
        return falsch;
    const adresse = p.get("adresse"), schluessel = p.get("schluessel"), v = p.get("v");
    if (v !== "1" || adresse === null || schluessel === null)
        return falsch;
    if (pruefeAdresse(adresse) !== null)
        return falsch;
    let url;
    try {
        url = new URL(adresse.trim());
    }
    catch {
        return falsch;
    }
    // Nur die Basisadresse: kein Pfad (die App hängt /api/v1/… selbst an).
    if (url.pathname !== "/" && url.pathname !== "")
        return falsch;
    if (!schluesselGueltig(schluessel))
        return falsch;
    return { ok: true, adresse: url.origin, schluessel, host: url.host };
}
/**
 * Spec 051 AK5: Ist ein gescannter Text ein Kopplungs-Link? null: nein (dann ist es vielleicht eine Einladung).
 * Sonst gültig mit Anker, oder eine Meldung (fremde Adresse der App, ungültig) – dann scannt der Scanner weiter.
 */
export function kopplungAusScan(text, eigeneAdresse) {
    if (text.length > 8000)
        return null;
    let u, eigen;
    try {
        u = new URL(text.trim());
        eigen = new URL(eigeneAdresse);
    }
    catch {
        return null;
    }
    if (!istKopplung(u.hash))
        return null;
    const basis = (x) => `${x.origin}${x.pathname.replace(/index\.html$/, "")}`;
    if (basis(u) !== basis(eigen))
        return { ok: false, meldung: KOPPELN_FREMD };
    const k = kopplungAus(u.hash);
    return k.ok ? { ok: true, anker: u.hash } : { ok: false, meldung: k.meldung };
}
//# sourceMappingURL=kopplung.js.map