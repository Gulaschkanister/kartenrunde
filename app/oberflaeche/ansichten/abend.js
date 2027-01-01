// Spec 048: Seite eines Abends (`#/abend/<id>`) mit seinen Partien, dazu die Spielwahl („Was spielt ihr …?“) und das
// Beginnen einer Partie (Spec 047: `abendBegonnen` nur mit der ersten Partie, eine neue Partie beendet die laufende).
import { laufendePartie, partieEnde, partienDesAbends, spielModul } from "../../kern/spiele/index.js";
import { filzkopf, gleichaufText, kopf, meldung, spielerName } from "../bausteine.js";
import { datumKurz, h, heute, nachgetragen, punkteText } from "../dom.js";
import { spielWahlEintraege } from "../spielwahlEintraege.js";
/**
 * Beginnt eine Partie: im offenen Abend dieser Runde (eine laufende Partie endet vorher), sonst in einem neuen Abend.
 * Gibt die ID der Partie zurück oder null (dann steht eine Meldung da).
 */
export async function beginnePartie(app, rundeId, spiel, plaetze, start) {
    const offen = app.offenerAbend(rundeId, true);
    let abendId = offen?.abend.id;
    if (!abendId) {
        abendId = app.neueId();
        if (!await app.speichere("abendBegonnen", { datum: heute() }, { runde: rundeId, abend: abendId }))
            return null;
    }
    else if (offen?.laufend) {
        const ende = partieEnde(offen.laufend);
        if (!await app.speichere(ende.typ, ende.daten, { runde: rundeId, partie: offen.laufend.id }))
            return null;
    }
    const partieId = app.neueId();
    const ok = await app.speichere("partieBegonnen", { spiel, modus: "schreiber", plaetze, start }, { runde: rundeId, abend: abendId, partie: partieId });
    return ok ? partieId : null;
}
/**
 * Spec 048 (AK2): Vorschlag für die Plätze einer neuen Partie im offenen Abend – die Menschen der letzten Partie in ihrer
 * Sitzreihenfolge, wenn ihre Zahl zum Spiel passt und alle noch aktiv sind. `schluessel` ändert sich mit jeder neuen Partie,
 * damit die Ansicht den Vorschlag nur einmal übernimmt (danach gilt, was getippt wurde).
 */
export function platzVorschlag(app, rundeId, spiel) {
    const offen = app.offenerAbend(rundeId, true);
    const r = offen?.runde;
    const letzte = r && offen ? partienDesAbends(r, offen.abend).at(-1) : undefined;
    if (!r || !letzte)
        return { schluessel: "", reihe: [] };
    const modul = spielModul(spiel);
    const reihe = spielModul(letzte.spiel).spieler(letzte);
    const aktiv = reihe.every((id) => r.spieler[id] && !r.spieler[id].ausgeblendet && !r.spieler[id].zusammengefuehrtIn);
    const passt = aktiv && reihe.length >= modul.plaetze.min && reihe.length <= modul.plaetze.max;
    return { schluessel: `${letzte.id}:${spiel}`, reihe: passt ? reihe : [] };
}
/**
 * Spec 048: Darf dieses Gerät im Abend eine neue Partie beginnen? Nicht, solange ein anderes Gerät die laufende Partie schreibt
 * (sonst entstünde stillschweigend ein zweiter Abend). Ein beendeter Abend hindert nicht (dann beginnt ein neuer).
 */
export function darfNeuePartie(app, r, abendId) {
    const a = r.abende[abendId];
    if (!a || a.abgeschlossen || a.verworfen)
        return true;
    const l = laufendePartie(r, a);
    return !l || app.istHier(l.schreibendesGeraet, r.id);
}
/** Spec 048: „Was spielt ihr zuerst/jetzt?“ – die Wege kommen aus den Spiel-Modulen. */
export function spielWahlBlatt(app, rundeId, andere) {
    const r = app.runde(rundeId);
    const offen = app.offenerAbend(rundeId, true);
    const laufend = offen?.laufend;
    const hinweis = laufend
        ? `Die ${spielModul(laufend.spiel).name}-Partie ist dann fertig und zählt für die Abrechnung.`
        : offen ? "Die neue Partie kommt in den laufenden Abend." : "Später im Abend geht auch ein anderes Spiel.";
    return h("div", { class: "gruppe" }, h("h2", { id: "beginnen-titel" }, offen ? "Was spielt ihr jetzt?" : "Was spielt ihr zuerst?"), h("nav", { class: "liste", "aria-labelledby": "beginnen-titel" }, spielWahlEintraege(rundeId).map((e) => h("a", { href: e.href, "data-fokus": e.fokus, onclick: () => app.zeigeBlatt(null) }, h("span", { class: "eintrag-text" }, h("span", { class: "eintrag-titel" }, e.titel), h("span", { class: "leise" }, e.text))))), h("p", { class: "leise", style: "margin: 0" }, hinweis), 
    // Spec 017: Von der Startseite mit mehreren Runden: die zuletzt gespielte steht hier, eine andere ist einen Tipp entfernt.
    andere ? h("button", { class: "knopf text", "data-fokus": "andere-runde", onclick: andere }, `Andere Runde als „${r?.name ?? ""}“`) : null, h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
/** `#/abend/<id>` */
export function abend(app, teile) {
    const gefunden = app.abend(teile[1] ?? "");
    if (!gefunden)
        return h("div", { class: "seite" }, kopf("Abend nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    const { runde: r, abend: a } = gefunden;
    // Verworfene Partien stehen mit da (leise), damit man sie im Menü der Partie wieder gültig machen kann.
    const partien = a.partien.map((id) => r.partien[id]).filter((p) => p !== undefined);
    const laufend = laufendePartie(r, a);
    const zu = a.abgeschlossen;
    return h("div", { class: "seite abend-seite" }, filzkopf(datumKurz(a.datum), `${r.name} · ${a.verworfen ? "verworfen" : zu ? "abgeschlossen" : "Abend läuft"}`, {
        aktionen: [
            h("a", { class: "knopf", href: `#/runde/${r.id}`, "data-fokus": "zur-runde" }, "Runde"),
            h("a", { class: "knopf", href: `#/abend/${a.id}/abrechnung`, "data-fokus": "abrechnung" }, "Abrechnung"),
        ],
    }), meldung(app), h("div", { class: "abend-teile" }, h("section", { class: "gruppe", "aria-labelledby": "partien-titel" }, h("h2", { id: "partien-titel" }, "Partien"), partien.length === 0
        ? h("p", { class: "leise" }, "Noch keine Partie.")
        : h("nav", { class: "liste", "aria-labelledby": "partien-titel", "data-partien": "" }, partien.map((p) => {
            const m = spielModul(p.spiel);
            const e = m.ergebnis(p);
            const erster = e.vorn.length === 1 ? e.vorn[0] : undefined;
            return h("a", { href: `#/partie/${p.id}`, "data-partie": p.id }, h("span", { class: "eintrag-text" }, h("span", { class: "eintrag-titel" }, m.name), h("span", { class: "leise" }, e.kurz)), p.verworfen
                ? h("span", { class: "leise" }, "verworfen")
                : p === laufend
                    ? h("span", { class: "marke-laeuft" }, "läuft")
                    : e.vorn.length > 1
                        ? h("span", { class: "leise" }, gleichaufText(e.punkte))
                        : erster
                            ? [h("span", { class: "leise" }, spielerName(r, erster)), h("span", { class: "zahl stand" }, punkteText(e.punkte[erster] ?? 0, true))]
                            : null);
        }))), h("div", { class: "gruppe abend-knoepfe" }, zu || a.verworfen
        ? [
            a.verworfen ? null : h("button", { class: "knopf text", "data-fokus": "abend-wiederaufnehmen", onclick: () => void app.speichere("abendWiederaufgenommen", {}, { runde: r.id, abend: a.id }) }, "Abend wieder aufnehmen"),
            h("a", { class: "knopf haupt", href: `#/runde/${r.id}` }, "Zur Runde"),
        ]
        : [
            laufend ? h("a", { class: "knopf haupt", href: `#/partie/${laufend.id}`, "data-fokus": "weiterspielen" }, `${spielModul(laufend.spiel).name} weiterspielen`) : null,
            // Spec 049: Ein nachgetragener Abend ist nie der laufende; eine neue Partie käme nach heute, nicht hierher.
            nachgetragen(a) ? h("p", { class: "leise", style: "margin: 0", "data-nachgetragen-hinweis": "" }, "Nachgetragener Abend: Neue Partien beginnen im Abend von heute.")
                : darfNeuePartie(app, r, a.id) ? h("button", { class: `knopf${laufend ? "" : " haupt"}`, "data-fokus": "neue-partie", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(spielWahlBlatt(app, r.id)) }, "Neue Partie")
                    : h("p", { class: "leise", style: "margin: 0", "data-fremd-hinweis": "" }, "Diesen Abend schreibt ein anderes Gerät."),
            h("a", { class: "knopf", href: `#/abend/${a.id}/abrechnung`, "data-fokus": "abend-beenden" }, "Abend beenden …"),
        ])));
}
/** Nur die letzte Partie eines Abends lässt sich wieder aufnehmen (es läuft höchstens eine). */
export function kannWiederaufnehmen(r, p) {
    const a = r.abende[p.abend];
    return !!a && !a.verworfen && partienDesAbends(r, a).at(-1)?.id === p.id;
}
/** Nimmt eine beendete Partie wieder auf; ist ihr Abend beendet, zuerst den Abend. */
export async function wiederaufnehmen(app, r, p) {
    const a = r.abende[p.abend];
    if (a?.abgeschlossen && !await app.speichere("abendWiederaufgenommen", {}, { runde: r.id, abend: a.id }))
        return;
    const neu = app.runde(r.id)?.partien[p.id];
    if (neu && spielModul(neu.spiel).ergebnis(neu).fertig)
        await app.speichere("partieWiederaufgenommen", {}, { runde: r.id, partie: p.id });
}
//# sourceMappingURL=abend.js.map