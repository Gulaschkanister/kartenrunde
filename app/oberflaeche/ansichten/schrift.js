// Spec 049, Entscheidung 4: „Eure Schrift“ (`#/runde/<id>/schrift`). Die Schreibprobe ist eine Vorlage zum Abschreiben auf ein
// leeres Blockblatt. Aus ihrem Foto und aus den Korrekturen in „Block prüfen“ lernt das Gerät die Handschrift der Runde nach. Das
// Gelernte bleibt auf dem Gerät (eigene Datenbank `kartenrunde-schrift`) und geht mit der Runde.
import { ziffernZuBytes } from "../../kern/blockfoto/nachtrainieren.js";
import { probeStartwert, probeTexte, PROBE_SPIELE, PROBE_SPIELER, schreibprobe } from "../../kern/blockfoto/schreibprobe.js";
import { SchriftSpeicher } from "../../speicher/schrift.js";
import { filzkopf, kopf, meldung } from "../bausteine.js";
import { liesProbe, nachtrainierenImWorker } from "../blockFotoLeser.js";
import { h } from "../dom.js";
import { basisModell, FEHLERTEXT, modellFuer, offenerBlock } from "./blockFoto.js";
/** Unter diesem Anteil beschriebener Felder ist es keine Schreibprobe (z. B. ein anderes Blatt). */
const MINDESTENS_BESCHRIEBEN = 0.5;
let stand = null;
async function ladeStand(app, rundeId) {
    let ziffern = 0;
    try {
        const s = await SchriftSpeicher.oeffne();
        try {
            const x = await s.lade(rundeId);
            ziffern = x?.modell ? x.ziffern.length / 785 : 0;
        }
        finally {
            s.schliesse();
        }
    }
    catch { /* ohne Speicher: nichts gelernt */ }
    if (stand?.rundeId !== rundeId)
        return;
    stand = { ...stand, geladen: true, ziffern };
    app.zeichne();
}
async function lerneProbe(app, r, datei) {
    const s0 = stand;
    if (!s0 || s0.lernen !== undefined)
        return;
    const setze = (x) => { if (stand?.rundeId === r.id) {
        stand = { ...stand, ...x };
        app.zeichne();
    } };
    setze({ lernen: 0, fehler: undefined });
    try {
        const modell = await modellFuer(r.id);
        const texte = probeTexte(schreibprobe(probeStartwert(r.id)));
        const erg = await liesProbe(datei, texte, modell.modell, modell.kennung);
        if ("fehler" in erg) {
            setze({ lernen: undefined, fehler: FEHLERTEXT[erg.fehler] });
            return;
        }
        if (erg.beschrieben < erg.felder * MINDESTENS_BESCHRIEBEN || !erg.x.length) {
            setze({ lernen: undefined, fehler: `Auf dem Foto sind nur ${erg.beschrieben} von ${erg.felder} Feldern beschrieben. Bitte die ganze Vorlage abschreiben und noch einmal fotografieren.` });
            return;
        }
        setze({ lernen: 0.05 });
        const speicher = await SchriftSpeicher.oeffne();
        try {
            const { anzahl, gesammelt } = await speicher.fuegeHinzu(r.id, ziffernZuBytes({ x: erg.x, y: erg.y }));
            const schrift = await speicher.lade(r.id);
            if (!schrift)
                throw new Error("Schrift fehlt");
            const neu = await nachtrainierenImWorker(await basisModell(), schrift.ziffern, (a) => setze({ lernen: 0.05 + 0.95 * a }));
            await speicher.legeModell(r.id, neu, gesammelt);
            setze({ lernen: undefined, ziffern: anzahl });
            app.melde(`Gelernt: ${erg.x.length} Ziffern aus ${erg.brauchbar} Feldern. Kartenrunde liest eure Schrift jetzt besser.`, "info");
        }
        finally {
            speicher.schliesse();
        }
    }
    catch {
        setze({ lernen: undefined, fehler: "Das Lernen hat nicht geklappt. Bitte noch einmal versuchen." });
    }
}
function vergessenBlatt(app, r) {
    return h("div", { class: "gruppe" }, h("h2", {}, "Gelernte Schrift vergessen?"), h("p", { style: "margin: 0" }, "Kartenrunde liest danach wieder mit einer allgemeinen Handschrift. Eingetragene Spiele bleiben, wie sie sind."), h("button", { class: "knopf gefahr", "data-fokus": "schrift-vergessen-ja", onclick: async () => {
            app.zeigeBlatt(null);
            try {
                const s = await SchriftSpeicher.oeffne();
                try {
                    await s.loesche(r.id);
                }
                finally {
                    s.schliesse();
                }
                if (stand?.rundeId === r.id)
                    stand = { ...stand, ziffern: 0 };
                app.melde("Die gelernte Schrift ist vergessen.", "info");
            }
            catch {
                app.melde("Das hat nicht geklappt. Bitte noch einmal versuchen.");
            }
        } }, "Vergessen"), h("button", { class: "knopf text", "data-erstfokus": "", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
/** Die Vorlage wie auf dem Block: je Spalte breit der Stand, schmal die Ansage. */
function vorlage(rundeId) {
    const p = schreibprobe(probeStartwert(rundeId));
    return h("div", { class: "probe-rahmen" }, h("table", { class: "probe", "data-schreibprobe": "" }, h("thead", {}, 
    // Eine Kopfzeile reicht: je Spalte links der Stand, rechts (heller hinterlegt) die Ansage, wie auf dem Block.
    h("tr", {}, h("th", { scope: "col" }, "Nr."), Array.from({ length: PROBE_SPIELER }, (_, q) => h("th", { scope: "colgroup", colspan: "2", "aria-label": `Spalte ${q + 1}: Stand und Ansage` }, String(q + 1))))), h("tbody", {}, p.staende.map((zeile, i) => h("tr", {}, h("th", { scope: "row" }, String(i + 1)), zeile.map((s, q) => [h("td", {}, String(s).replace("-", "−")), h("td", { class: "probe-ansage" }, String(p.ansagen[i][q]))]))))));
}
/** `#/runde/<id>/schrift` */
export function schrift(app, teile) {
    const r = app.runde(teile[1] ?? "");
    if (!r)
        return h("div", { class: "seite" }, kopf("Runde nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    if (stand?.rundeId !== r.id) {
        stand = { rundeId: r.id, geladen: false, ziffern: 0 };
        void ladeStand(app, r.id);
    }
    const s = stand;
    const eingabe = h("input", {
        type: "file", accept: "image/*", capture: "environment", class: "unsichtbar", "data-foto-eingabe": "", tabindex: "-1", "aria-hidden": "true",
        onchange: () => {
            const datei = eingabe.files?.[0];
            eingabe.value = "";
            if (datei)
                void lerneProbe(app, r, datei);
        },
    });
    const lernt = s.lernen !== undefined;
    // Kommt man aus „Block prüfen“, führt der Weg dorthin zurück: Das Foto liegt nur im Speicher.
    const block = offenerBlock(app, r.id);
    const zurueck = block
        ? h("a", { class: "knopf", href: `#${block}`, "data-fokus": "schrift-zurueck" }, "Zurück zum Block")
        : h("a", { class: "knopf", href: `#/runde/${r.id}`, "data-fokus": "schrift-zurueck" }, "Zur Runde");
    return h("div", { class: "seite" }, filzkopf("Eure Schrift", r.name, { rechts: zurueck }), meldung(app), s.fehler ? h("div", { class: "hinweis fehler", role: "alert", "data-schrift-fehler": "" }, s.fehler) : null, lernt ? h("p", { class: "leise", role: "status", "aria-live": "polite", "data-schrift-lernt": "" }, `Lerne eure Schrift … ${Math.round(100 * (s.lernen ?? 0))} %`) : null, h("div", { class: "gruppe" }, h("p", { style: "margin: 0", "data-schrift-stand": String(s.ziffern) }, !s.geladen ? "…" : s.ziffern > 0
        ? `Dieses Gerät kennt ${s.ziffern} Ziffern eurer Schrift.`
        : "Noch nichts gelernt. Kartenrunde liest Blöcke mit einer allgemeinen Handschrift."), h("p", { class: "leise", style: "margin: 0" }, "Das Gelernte bleibt auf diesem Gerät. Korrekturen beim Prüfen eines Blocks kommen von selbst dazu.")), h("section", { class: "gruppe", "aria-labelledby": "probe-titel" }, h("h2", { id: "probe-titel" }, "Schreibprobe"), h("p", { style: "margin: 0" }, `Leeres Blockblatt und blauen Kuli nehmen. Jeder, der sonst den Block schreibt, übernimmt eine oder mehrere der 6 Spalten und schreibt die ersten ${PROBE_SPIELE} Spiele ab wie hier: links der Stand, rechts die Ansage. Dann das ganze Blatt fotografieren.`), vorlage(r.id)), h("div", { class: "dehnen" }), h("div", { class: "fussleiste" }, s.ziffern > 0 && !lernt ? h("button", { class: "knopf text gefahr", "data-fokus": "schrift-vergessen", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(vergessenBlatt(app, r)) }, "Gelernte Schrift vergessen") : null, h("span", { class: "foto-knopf" }, eingabe, h("button", { class: "knopf haupt", disabled: lernt, "data-fokus": "probe-fotografieren", onclick: () => eingabe.click() }, lernt ? "Lerne eure Schrift …" : "Schreibprobe fotografieren"))));
}
//# sourceMappingURL=schrift.js.map