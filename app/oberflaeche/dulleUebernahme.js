// Spec 047 (AK7): Runden aus Dulle übernehmen. Dulle lag unter derselben Herkunft (…github.io), deshalb kann Kartenrunde
// die alte Datenbank `doppelkopf` direkt lesen – nur lesend, sie bleibt unverändert. Ein zweites Übernehmen verdoppelt nichts
// (feste IDs aus Format 1). Eine installierte iPhone-App hat eigenen Speicher; dort geht es über die Sicherungsdatei.
import { EreignisSpeicher } from "../speicher/speicher.js";
import { leseLokal, schreibeLokal } from "./app.js";
import { h } from "./dom.js";
const ERLEDIGT = "kartenrunde.dulleUebernommen";
/** Wie Dulle die Übungsrunde gemerkt hat (vor Spec 039 ohne Ereignis). */
const DULLE_UEBEN = "dulle.uebenRunde";
let da = null;
let pruefung = null;
/** Textknopf auf der Startseite, solange es alte Daten gibt und sie noch nicht übernommen sind. */
export function dulleUebernahme(app) {
    if (leseLokal(ERLEDIGT))
        return null;
    if (da === null) {
        pruefung ??= EreignisSpeicher.dulleDa().then((ja) => { da = ja; if (ja)
            app.zeichne(); }, () => { da = false; });
        return null;
    }
    if (!da)
        return null;
    return h("button", { class: "knopf text", "data-fokus": "aus-dulle", onclick: () => void uebernehmen(app) }, "Runden aus Dulle übernehmen");
}
async function uebernehmen(app) {
    const ueben = leseLokal(DULLE_UEBEN);
    try {
        const e = await app.speicher.ausDulle(indexedDB, undefined, ueben ? [ueben] : []);
        if (!e) {
            app.melde("In diesem Browser liegen keine Runden aus Dulle. Eine Sicherungsdatei aus Dulle lässt sich unter Einstellungen › Sicherung laden.");
            return;
        }
        schreibeLokal(ERLEDIGT, true);
        await app.ladeNeu();
        const teile = [
            `${e.runden} ${e.runden === 1 ? "Runde" : "Runden"} aus Dulle übernommen`,
            e.neu === 0 ? "alles war schon da" : `${e.neu} ${e.neu === 1 ? "Eintrag" : "Einträge"} neu`,
        ];
        const rest = e.uebersprungen ? ` ${e.uebersprungen} ${e.uebersprungen === 1 ? "Eintrag ließ" : "Einträge ließen"} sich nicht übernehmen.` : "";
        app.melde(`${teile.join(", ")}.${rest}`, "info");
    }
    catch {
        app.melde("Die Runden aus Dulle ließen sich gerade nicht lesen. Bitte noch einmal versuchen oder eine Sicherungsdatei aus Dulle unter Einstellungen › Sicherung laden.");
    }
}
//# sourceMappingURL=dulleUebernahme.js.map