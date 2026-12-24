// Spec 048: Einträge der Spielwahl („Was spielt ihr …?“) aus den Spiel-Modulen. Ohne DOM, damit ein Test-Modul im Unit-Test
// erscheint, ohne dass die Ansicht sich ändert (AK4).
import { SPIELE } from "../kern/spiele/index.js";
/** Je Modul ein Eintrag zum Mitschreiben; ein Live-Spiel bekommt einen zweiten („<Spiel> live“). */
export function spielWahlEintraege(rundeId, module = SPIELE) {
    return module.flatMap((m) => [
        { titel: m.live ? `${m.name} mit echten Karten` : m.name, text: m.beschreibung, href: `#/runde/${rundeId}/neu/${m.id}`, fokus: `weg-${m.id}` },
        ...(m.live ? [{ titel: `${m.name} live`, text: m.beschreibungLive ?? "", href: `#/runde/${rundeId}/live/${m.id}`, fokus: `weg-${m.id}-live` }] : []),
    ]);
}
//# sourceMappingURL=spielwahlEintraege.js.map