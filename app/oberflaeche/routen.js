// Hash-Router (Spec 048): #/ · #/runde-neu · #/runde/<id> · #/runde/<id>/statistik · #/runde/<id>/spieler/<spielerId> ·
// #/runde/<id>/neu/<spiel> (Plätze wählen, Partie beginnen) · #/runde/<id>/live/<spiel> und #/runde/<id>/am-handy[/<partie>]
// (Tisch eröffnen) · #/abend/<id> · #/abend/<id>/abrechnung · #/partie/<id> · #/partie/<id>/eintragen[/<nr>] ·
// #/partie/<id>/abrechnung · #/partie/<id>/foto und #/runde/<id>/nachtragen[/foto] (Spec 049) · #/tisch · #/beitreten · #/raum · #/einstellungen · #/kartensatz · #/homepage-koppeln?… (Spec 051)
import { abend } from "./ansichten/abend.js";
import { abendAbrechnung } from "./ansichten/abrechnung.js";
import { runde } from "./ansichten/runde.js";
import { rundeNeu } from "./ansichten/rundeNeu.js";
import { start } from "./ansichten/start.js";
import { spielerProfil, statistik } from "./ansichten/statistik.js";
import { einstellungen } from "./ansichten/einstellungen.js";
import { kartenBuilder } from "./ansichten/kartenBuilder.js";
import { beitretenAnsicht, raumAnsicht } from "./ansichten/beitreten.js";
import { spieltisch } from "./ansichten/spieltisch.js";
import { tischEroeffnen } from "./ansichten/tischEroeffnen.js";
import { blockNachtragen } from "./ansichten/wizard.js";
import { nachtragPruefen } from "./ansichten/blockFoto.js";
import { schrift } from "./ansichten/schrift.js";
import { kopf } from "./bausteine.js";
import { kopplungAnsicht } from "./kopplung.js";
import { h } from "./dom.js";
import { ANSICHTEN } from "./spiele.js";
import { istSpiel } from "../kern/spiele/start.js";
function nichtGefunden(titel) {
    return h("div", { class: "seite" }, kopf(titel, null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
}
/** `#/partie/<id>…`: die Ansicht des Spiels, zu dem die Partie gehört. */
function partieAnsicht(teil) {
    return (app, teile) => {
        const p = app.partieIrgendwo(teile[1] ?? "");
        const ansicht = p ? teil(ANSICHTEN[p.partie.spiel]) : undefined;
        return ansicht ? ansicht(app, teile) : nichtGefunden("Partie nicht gefunden");
    };
}
/** `#/runde/<id>/neu|live/<spiel>`: Plätze wählen bzw. Tisch eröffnen für dieses Spiel. */
function spielAnsicht(teil, spiel) {
    const ansicht = spiel && istSpiel(spiel) ? teil(ANSICHTEN[spiel]) : undefined;
    return ansicht
        // Die Live-Ansicht kennt den Weg `#/runde/<id>/am-handy[/<partie>]`; „live/<spiel>“ eröffnet immer einen neuen Tisch.
        ? (app, teile) => ansicht(app, teile.slice(0, 3))
        : () => nichtGefunden("Dieses Spiel gibt es hier nicht");
}
export function routen(teile) {
    const [bereich, , unter, spiel] = teile;
    if (bereich === "runde-neu")
        return rundeNeu;
    if (bereich === "einstellungen")
        return einstellungen;
    // Spec 051: #/homepage-koppeln?adresse=…&schluessel=…&v=1
    if (bereich === "homepage-koppeln" || bereich?.startsWith("homepage-koppeln?"))
        return kopplungAnsicht;
    if (bereich === "kartensatz")
        return kartenBuilder;
    if (bereich === "tisch")
        return spieltisch;
    if (bereich === "beitreten")
        return beitretenAnsicht;
    if (bereich === "raum")
        return raumAnsicht;
    if (bereich === "runde") {
        if (unter === "statistik")
            return statistik;
        if (unter === "am-handy")
            return tischEroeffnen;
        if (unter === "spieler")
            return spielerProfil;
        if (unter === "neu")
            return spielAnsicht((a) => a.beginnen, spiel);
        if (unter === "nachtragen")
            return spiel === "foto" ? nachtragPruefen : blockNachtragen;
        if (unter === "schrift")
            return schrift;
        if (unter === "live")
            return spielAnsicht((a) => a.live, spiel);
        return runde;
    }
    if (bereich === "partie") {
        if (unter === "eintragen")
            return partieAnsicht((a) => a.eintragen);
        if (unter === "abrechnung")
            return partieAnsicht((a) => a.abrechnung);
        if (unter === "foto")
            return partieAnsicht((a) => a.foto);
        return partieAnsicht((a) => a.block);
    }
    if (bereich === "abend")
        return unter === "abrechnung" ? abendAbrechnung : abend;
    return start;
}
//# sourceMappingURL=routen.js.map