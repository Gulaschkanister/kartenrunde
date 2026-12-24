// Doppelkopf mit echten Karten beginnen: Sitzordnung und Vorhand wählen (Mockup „Schreiber · Abend beginnen“).
// Spec 048: `#/runde/<id>/neu/doppelkopf`; im offenen Abend wird es eine neue Partie (Spec 047).
import { beginnePartie, platzVorschlag } from "./abend.js";
import { filzkopf, kopf, meldung, spielerAnlegenBlatt } from "../bausteine.js";
import { h } from "../dom.js";
import { abweichungenText, merkeProfil, regelnWahlBlatt, zuletztGenutzt } from "../regeln.js";
import { plaetzeAus, spielerWahl, tischskizze, vorhandWahl } from "../sitzwahl.js";
let zustand = { reihe: [], vorhand: 0 };
let fuerRunde = "";
let vorschlagFuer = "";
let profil = null;
export function abendBeginnen(app, teile) {
    const rundeId = teile[1] ?? "";
    const r = app.runde(rundeId);
    if (!r)
        return h("div", { class: "seite" }, kopf("Runde nicht gefunden", null));
    if (fuerRunde !== rundeId) {
        zustand = { reihe: [], vorhand: 0 };
        fuerRunde = rundeId;
        profil = null;
    }
    // Spec 048 AK2: In einem laufenden Abend sitzen dieselben vier wie in der letzten Partie schon da.
    const vorschlag = platzVorschlag(app, rundeId, "doppelkopf");
    if (vorschlag.schluessel && vorschlag.schluessel !== vorschlagFuer) {
        vorschlagFuer = vorschlag.schluessel;
        if (zustand.reihe.length === 0 && vorschlag.reihe.length === 4)
            zustand = { reihe: vorschlag.reihe, vorhand: 0 };
    }
    const regeln = profil ?? zuletztGenutzt(r);
    const aendern = (z) => { zustand = z; app.zeichne(); };
    const voll = zustand.reihe.length === 4;
    const aktive = Object.values(r.spieler).filter((s) => !s.ausgeblendet && !s.zusammengefuehrtIn).length;
    const frei = 4 - zustand.reihe.length;
    const offen = app.offenerAbend(r.id, true);
    const knopfText = offen ? "Partie beginnen" : "Abend beginnen";
    const beginnen = async () => {
        const partieId = await beginnePartie(app, r.id, "doppelkopf", plaetzeAus(zustand.reihe), { profil: regeln, ersteVorhand: zustand.vorhand + 1 });
        if (partieId) {
            merkeProfil(r.id, regeln);
            zustand = { reihe: [], vorhand: 0 };
            profil = null;
            app.geheZu(`/partie/${partieId}`);
        }
    };
    return h("div", { class: "seite" }, filzkopf("Doppelkopf", `${r.name} · ${offen ? "neue Partie" : "neuer Abend"}`, { rechts: h("a", { class: "knopf", href: offen ? `#/abend/${offen.abend.id}` : `#/runde/${r.id}` }, "Abbrechen") }), meldung(app), h("div", { class: "zeile", style: "align-items: flex-start" }, h("div", { style: "flex-grow: 1; min-width: 0" }, h("div", { style: "font-weight: 600" }, `Regeln: ${regeln.name}`), h("div", { class: "leise" }, abweichungenText(regeln))), h("button", {
        class: "knopf", style: "flex: none", "data-fokus": "regeln-aendern",
        onclick: () => app.zeigeBlatt(regelnWahlBlatt(app, r, regeln, "Regeln für diesen Abend", (p) => { profil = p; app.zeigeBlatt(null); })),
    }, "Ändern")), tischskizze(r, zustand.reihe, voll ? `${r.spieler[zustand.reihe[zustand.vorhand] ?? ""]?.name ?? ""} kommt raus` : `Noch ${frei} ${frei === 1 ? "Platz" : "Plätze"} frei`), h("div", { class: "gruppe" }, h("div", { style: "font-size: 14px; font-weight: 600" }, "Spieler im Uhrzeigersinn antippen"), spielerWahl(r, zustand, aendern, () => app.zeigeBlatt(spielerAnlegenBlatt(app, r, (id) => {
        if (zustand.reihe.length < 4)
            zustand = { ...zustand, reihe: [...zustand.reihe, id] };
        app.zeichne();
    }))), aktive < 4 ? h("p", { class: "leise" }, `Für Doppelkopf braucht es vier Spieler. Es fehlen noch ${4 - aktive}, leg sie mit „+ Spieler anlegen“ an.`) : null), voll ? vorhandWahl(r, zustand, aendern) : null, h("div", { class: "dehnen" }), h("button", { class: "knopf haupt", disabled: !voll, "data-fokus": "beginnen", onclick: () => void beginnen() }, voll ? knopfText : "Erst 4 Spieler wählen"));
}
//# sourceMappingURL=abendBeginnen.js.map