// Spec 047/048: Oberfläche je Spiel-Modul. Router, Abend und Abrechnung fragen diese Liste statt „ist das Wizard?“.
// Ein neues Spiel bekommt hier seinen Eintrag (Plätze wählen, Spielblock, Eintragen, optional Live und „In Zahlen“).
import { abendInZahlen } from "../kern/abrechnung.js";
import { abendBeginnen } from "./ansichten/abendBeginnen.js";
import { partieAbrechnung } from "./ansichten/abrechnung.js";
import { eintragen } from "./ansichten/eintragen.js";
import { spielblock } from "./ansichten/spielblock.js";
import { tischEroeffnen } from "./ansichten/tischEroeffnen.js";
import { partieBeginnen, partieBlock, wizardEintragen } from "./ansichten/wizard.js";
import { blockFoto } from "./ansichten/blockFoto.js";
import { h } from "./dom.js";
function doppelkopfInZahlen(p, praemienText) {
    const kachel = (titel, wert) => h("div", { class: "kachel" }, h("div", { class: "leise" }, titel), h("div", { class: "kachel-wert" }, wert));
    const zahl = p.spiel === "doppelkopf" ? abendInZahlen(p) : null;
    if (!zahl)
        return h("div", {});
    return h("section", { class: "gruppe", "aria-labelledby": "inzahlen-titel" }, h("h2", { id: "inzahlen-titel" }, "Der Abend in Zahlen"), h("div", { class: "kacheln" }, kachel("Spiele", String(zahl.spiele)), kachel("Soli gewonnen", `${zahl.soliGewonnen} von ${zahl.soliGespielt}`), zahl.teuerstes ? kachel(`Teuerstes Spiel (Nr. ${zahl.teuerstes.nr})`, `${zahl.teuerstes.wert} ${zahl.teuerstes.wert === 1 ? "Punkt" : "Punkte"}`) : null, zahl.reGewinnt ? kachel("Re gewinnt", `${zahl.reGewinnt.gewonnen} von ${zahl.reGewinnt.von}`) : null, praemienText ? kachel("Hochzeitsprämien", praemienText) : null));
}
export const ANSICHTEN = {
    doppelkopf: { beginnen: abendBeginnen, block: spielblock, eintragen, abrechnung: partieAbrechnung, live: tischEroeffnen, inZahlen: doppelkopfInZahlen },
    wizard: { beginnen: partieBeginnen, block: partieBlock, eintragen: wizardEintragen, foto: blockFoto },
};
//# sourceMappingURL=spiele.js.map