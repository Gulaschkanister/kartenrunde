// Neue Ereignisse auf dem eigenen Gerät erzeugen: Umschlag füllen, Form und Bezug prüfen.
import { pruefeBezug } from "./bezug.js";
import { pruefeForm } from "./form.js";
import { ABEND_TYPEN, PARTIE_TYPEN, SCHEMA_VERSION } from "./typen.js";
import { neueUlid } from "./ulid.js";
export function erzeugeEreignis(typ, daten, k) {
    const jetzt = k.jetzt ?? new Date();
    const ereignis = {
        v: SCHEMA_VERSION,
        id: neueUlid(jetzt.getTime()),
        runde: k.rundeId,
        zeit: jetzt.toISOString(),
        geraet: k.geraet,
        typ,
        daten,
    };
    if (PARTIE_TYPEN.has(typ) || ABEND_TYPEN.has(typ)) {
        if (k.abendId === undefined)
            return { ok: false, fehler: ["Für dieses Ereignis fehlt der Abend."] };
        ereignis.abend = k.abendId;
    }
    if (PARTIE_TYPEN.has(typ)) {
        if (k.partieId === undefined)
            return { ok: false, fehler: ["Für dieses Ereignis fehlt die Partie."] };
        ereignis.partie = k.partieId;
        ereignis.seq = (k.hoechsteSeq ?? 0) + 1;
    }
    const fehler = [...pruefeForm(ereignis), ...pruefeBezug(typ, daten, k)];
    return fehler.length > 0 ? { ok: false, fehler } : { ok: true, wert: ereignis };
}
//# sourceMappingURL=erzeugen.js.map