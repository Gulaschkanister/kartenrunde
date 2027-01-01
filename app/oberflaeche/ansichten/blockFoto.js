// Spec 049: Wizard-Block per Foto. „Block fotografieren“ im Spielblock öffnet die Kamera; danach „Block prüfen“: das gerade
// gerichtete Foto mit den gelesenen Zahlen, unsichere Felder und Zeilen mit Rückfrage markiert, Korrigieren je Zeile, dann
// „Übernehmen“ (dieselben Ereignisse wie beim Eintippen, mit `herkunft: "foto"`). Das Foto bleibt nur im Speicher.
// Entscheidung 1 (alter Block): Abend und Partie gibt es bis zum Übernehmen nur im Speicher; Abbrechen hinterlässt nichts.
import { lesartFragen, lesartSchluessel, pruefeZeilen, rundeDatenAus, vergleicheSpiel, } from "../../kern/blockfoto/abgleich.js";
import { ziffernZuBytes } from "../../kern/blockfoto/nachtrainieren.js";
import { abendRechnung, partieEnde } from "../../kern/spiele/index.js";
import { sonderkartenAus, wizardGeber, wizardRunden } from "../../kern/wizard.js";
import { SchriftSpeicher } from "../../speicher/schrift.js";
import { filzkopf, kopf, kurzNamen, meldung, spielerName } from "../bausteine.js";
import { liesFoto, nachtrainierenImWorker, ziffernFuer } from "../blockFotoLeser.js";
import { datumKurz, h } from "../dom.js";
/** Ab so vielen neuen Ziffern lernt das Gerät eure Schrift nach. */
const NEU_LERNEN_AB = 20;
// ---------- Modell: eure Schrift oder das allgemeine ----------
let basis = null;
export function basisModell() {
    basis ??= fetch(new URL("../../../modelle/ziffern.json", import.meta.url)).then((r) => {
        if (!r.ok)
            throw new Error(`Ziffernmodell fehlt (${r.status})`);
        return r.json();
    });
    basis.catch(() => { basis = null; });
    return basis;
}
export async function modellFuer(rundeId) {
    try {
        const s = await SchriftSpeicher.oeffne();
        try {
            const schrift = await s.lade(rundeId);
            if (schrift?.modell)
                return { modell: schrift.modell, kennung: `runde-${rundeId}-${schrift.gelernt}` };
        }
        finally {
            s.schliesse();
        }
    }
    catch {
        // Ohne eigenen Speicher: das allgemeine Modell.
    }
    return { modell: await basisModell(), kennung: "basis" };
}
let zustand = null;
function freigeben() {
    if (zustand?.bildUrl)
        URL.revokeObjectURL(zustand.bildUrl);
    zustand = null;
}
/** Eine Wizard-Partie, in die man ein Foto übernehmen kann. */
function fotoMoeglich(app, r, p) {
    return app.istHier(p.schreibendesGeraet, r.id) && !p.beendet && !p.verworfen;
}
/** Wohin die Prüfansicht gehört: zur Partie oder, beim Nachtrag, zur Runde. */
const pfadVon = (z) => (z.nachtrag ? `/runde/${z.nachtrag.rundeId}/nachtragen/foto` : `/partie/${z.partieId}/foto`);
/** Ein offenes Foto dieser Runde (für „Zurück zum Block“ auf „Eure Schrift“), sonst null. */
export function offenerBlock(app, rundeId) {
    if (!zustand || zustand.phase === "lesen")
        return null;
    const runde = zustand.nachtrag?.rundeId ?? app.partie(zustand.partieId)?.runde.id;
    return runde === rundeId ? pfadVon(zustand) : null;
}
// ---------- Knopf im Spielblock ----------
/** „Block fotografieren“: verstecktes Dateifeld mit Kamera, der Knopf löst es aus. */
export function fotoKnopf(app, r, p, nachtrag, text = "Block fotografieren") {
    if (!fotoMoeglich(app, r, p))
        return null;
    const eingabe = h("input", {
        type: "file", accept: "image/*", capture: "environment", class: "unsichtbar", "data-foto-eingabe": "", tabindex: "-1", "aria-hidden": "true",
        onchange: () => {
            const datei = eingabe.files?.[0];
            eingabe.value = "";
            if (datei)
                void starte(app, r, p, datei, nachtrag);
        },
    });
    return h("span", { class: "foto-knopf" }, eingabe, h("button", { class: "knopf", "data-fokus": "block-fotografieren", onclick: () => eingabe.click() }, text));
}
async function starte(app, r, p, datei, nachtrag) {
    freigeben();
    const z = { partieId: p.id, phase: "lesen", spalten: [...p.spieler], werte: [], vorschlag: [], wahl: new Map(), abweichung: new Map(), geprueft: new Set(), ...(nachtrag ? { nachtrag } : {}) };
    zustand = z;
    app.geheZu(pfadVon(z));
    const beginn = performance.now();
    try {
        const modell = await modellFuer(r.id);
        const erg = await liesFoto({
            datei, spieler: p.spieler.length, spiele: p.rundenZahl, sonder: p.sonderkarten, modell: modell.modell, modellKennung: modell.kennung,
        });
        if (zustand !== z)
            return; // inzwischen abgebrochen
        z.dauerMs = performance.now() - beginn;
        z.modell = modell;
        if ("fehler" in erg) {
            z.phase = "fehler";
            z.fehler = erg.fehler;
            app.zeichne();
            return;
        }
        z.lesung = erg;
        z.werte = erg.zeilen.map((zeile) => zeile.spieler.map((s) => ({ stand: s.stand.wert, ansage: s.ansage.wert })));
        z.vorschlag = z.werte.map((zeile) => zeile.map((w) => ({ ...w })));
        if (erg.bild)
            z.bildUrl = await bildUrl(erg.bild);
        z.phase = "pruefen";
    }
    catch {
        if (zustand !== z)
            return;
        z.phase = "fehler";
        z.fehler = "technisch";
    }
    app.zeichne();
}
async function bildUrl(bild) {
    const leinwand = document.createElement("canvas");
    leinwand.width = bild.w;
    leinwand.height = bild.h;
    leinwand.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(bild.rgba), bild.w, bild.h), 0, 0);
    const blob = await new Promise((ok) => leinwand.toBlob(ok, "image/jpeg", 0.85));
    return blob ? URL.createObjectURL(blob) : "";
}
function spieleAus(z) {
    return z.werte.map((zeile) => ({ staende: zeile.map((w) => w.stand ?? Number.NaN), ansagen: zeile.map((w) => w.ansage ?? Number.NaN) }));
}
function feldUnsicher(z, i, q, art) {
    if (z.geprueft.has(i))
        return false;
    const g = z.lesung?.zeilen[i]?.spieler[q]?.[art];
    return !!g?.unsicher && z.werte[i][q][art] === z.vorschlag[i][q][art];
}
function auswerten(z, p) {
    const spiele = spieleAus(z);
    return pruefeZeilen(spiele, p.sonderkarten).map((pr, i) => {
        const nr = i + 1;
        const ueber = nr > p.rundenZahl;
        // Verglichen wird je Spiel (Ansagen und Punkte dieses Spiels), nicht am laufenden Stand.
        const vergleich = vergleicheSpiel(p.runden.find((x) => x.nr === nr), z.spalten, spiele[i].ansagen, pr.diffs);
        const gleich = vergleich === "gleich", abweichend = vergleich === "abweichend";
        const { fragen, loesung } = lesartFragen(pr.loesungen, z.wahl.get(i));
        const nimmFoto = !abweichend || z.abweichung.get(i) === "foto";
        const unsicher = z.werte[i].some((_, q) => feldUnsicher(z, i, q, "stand") || feldUnsicher(z, i, q, "ansage"));
        const offen = !ueber && !gleich && ((abweichend && !z.abweichung.has(i)) || (nimmFoto && !pr.regelwidrig && !loesung));
        return { pruefung: pr, ueber, gleich, abweichend, fragen, lesart: loesung, offen, unsicher };
    });
}
/** Zählt nicht in die Prüfung: übernommen wird diese Zeile nicht (zu viel, schon gleich, oder das Eingetragene gilt). */
const zaehltNicht = (s, z, i) => s.ueber || s.gleich || (s.abweichend && z.abweichung.get(i) === "bisher");
function artVon(s, z, i) {
    if (zaehltNicht(s, z, i))
        return "";
    if (s.offen)
        return "rueckfrage";
    if (s.pruefung.regelwidrig)
        return "passt-nicht";
    if (s.unsicher)
        return "unsicher";
    return "";
}
/** Markierte Zeilen; `sperrt`: davon Regelverstöße und offene Rückfragen (Übernehmen geht erst ohne). */
function zaehle(stand, z) {
    let markiert = 0, sperrt = 0;
    stand.forEach((s, i) => {
        const art = artVon(s, z, i);
        if (art)
            markiert++;
        if (art === "passt-nicht" || art === "rueckfrage")
            sperrt++;
    });
    return { markiert, sperrt };
}
// ---------- Ansicht ----------
export const FEHLERTEXT = {
    keinBlock: "Kein Block erkannt. Das Raster sollte ganz im Bild und scharf sein. Noch einmal fotografieren oder die Spiele eintippen.",
    keineBlaueSchrift: "Keine blaue Schrift gefunden. Mit blauem Kuli schreiben oder die Spiele eintippen.",
    leer: "Auf dem Foto steht noch kein Spiel mit Punkten.",
    technisch: "Das Foto ließ sich nicht lesen. Noch einmal fotografieren oder die Spiele eintippen.",
};
/**
 * Entscheidung 1: Alten Block nachtragen. Liest das Foto gegen eine Partie, die es nur im Speicher gibt; Abend und Partie
 * werden erst beim Übernehmen gespeichert und gleich abgeschlossen (sonst ginge der nächste Abend dort weiter).
 */
export async function starteNachtrag(app, rundeId, datum, plaetze, start, datei) {
    const r = app.runde(rundeId);
    if (!r)
        return;
    const abendId = app.neueId(), partieId = app.neueId();
    const spieler = plaetze.map((x) => ("spielerId" in x ? x.spielerId : ""));
    const sonderkarten = sonderkartenAus(start);
    const partie = {
        spiel: "wizard", abend: abendId, id: partieId, datum, spieler, ersterGeber: Number(start["ersterGeber"] ?? 0), sonderkarten,
        rundenZahl: wizardRunden(spieler.length, sonderkarten.karten), runden: [], summen: {}, naechsteNr: 1,
        beendet: false, vorzeitig: false, verworfen: false, schreibendesGeraet: app.geraetFuer(rundeId), hoechsteSeq: 0, widerspruechlich: false,
    };
    await starte(app, r, partie, datei, { rundeId, abendId, datum, plaetze, start, partie });
}
/** Abend und Partie des Nachtrags anlegen. Geht `partieBegonnen` schief, wird der Abend wieder verworfen. */
async function nachtragAnlegen(app, n) {
    if (app.partie(n.partie.id))
        return true;
    if (!await app.speichere("abendBegonnen", { datum: n.datum }, { runde: n.rundeId, abend: n.abendId }))
        return false;
    if (await app.speichere("partieBegonnen", { spiel: "wizard", modus: "schreiber", plaetze: n.plaetze, start: n.start }, { runde: n.rundeId, abend: n.abendId, partie: n.partie.id }))
        return true;
    await app.speichere("abendVerworfen", { verworfen: true, grund: "Block nachtragen abgebrochen" }, { runde: n.rundeId, abend: n.abendId });
    return false;
}
/** `#/partie/<id>/foto`. */
export function blockFoto(app, teile) {
    const gefunden = app.partie(teile[1] ?? "");
    if (!gefunden)
        return h("div", { class: "seite" }, kopf("Partie nicht gefunden", null), h("a", { class: "knopf", href: "#/" }, "Zur Startseite"));
    const { runde: r, partie: p } = gefunden;
    const z = zustand?.partieId === p.id && !zustand.nachtrag ? zustand : null;
    return ansicht(app, r, p, z, `#/partie/${p.id}`);
}
/** `#/runde/<id>/nachtragen/foto`: Prüfansicht eines alten Blocks (Entscheidung 1). */
export function nachtragPruefen(app, teile) {
    const r = app.runde(teile[1] ?? "");
    const z = zustand?.nachtrag?.rundeId === r?.id ? zustand : null;
    if (!r || !z?.nachtrag) {
        return h("div", { class: "seite" }, kopf("Block nachtragen", null), h("p", { class: "leise" }, "Kein Foto offen. Der Block wird erst beim Übernehmen gespeichert."), h("a", { class: "knopf haupt", href: r ? `#/runde/${r.id}/nachtragen` : "#/" }, r ? "Block nachtragen" : "Zur Startseite"));
    }
    // Ist die Partie schon angelegt (Übernehmen brach mittendrin ab), wird gegen sie verglichen: Gespeichertes gilt dann als gleich.
    return ansicht(app, r, app.partie(z.nachtrag.partie.id)?.partie ?? z.nachtrag.partie, z, `#/runde/${r.id}`);
}
function ansicht(app, r, p, z, zurueck) {
    const abbrechen = h("a", { class: "knopf", href: zurueck, "data-fokus": "foto-abbrechen", onclick: () => freigeben() }, "Abbrechen");
    if (!z || !fotoMoeglich(app, r, p)) {
        return h("div", { class: "seite" }, filzkopf("Block prüfen", null, { rechts: abbrechen }), h("p", { class: "leise" }, fotoMoeglich(app, r, p) ? "Kein Foto offen. Im Spielblock auf „Block fotografieren“ tippen." : "In diese Partie lässt sich hier nichts übernehmen."), h("a", { class: "knopf", href: zurueck }, "Spielblock ansehen"));
    }
    if (z.phase === "lesen") {
        return h("div", { class: "seite" }, filzkopf("Block prüfen", "Block wird gelesen …", { rechts: abbrechen }), h("p", { class: "leise", role: "status", "aria-live": "polite", "data-foto-lesen": "" }, "Kartenrunde liest den Block auf diesem Gerät. Das Foto wird nicht gespeichert; nur korrigierte Ziffern merkt sich dieses Gerät, um eure Schrift zu lernen."));
    }
    if (z.phase === "fehler") {
        return h("div", { class: "seite" }, filzkopf("Block prüfen", null, { rechts: abbrechen }), meldung(app), h("div", { class: "hinweis fehler", role: "alert", "data-foto-fehler": z.fehler ?? "" }, FEHLERTEXT[z.fehler ?? "technisch"]), z.fehler === "keineBlaueSchrift" || z.modell?.kennung !== "basis" ? null : schriftHinweis(r), h("div", { class: "dehnen" }), h("div", { class: "fussleiste fussleiste-knoepfe" }, fotoKnopf(app, r, p, z.nachtrag, "Noch einmal fotografieren"), h("button", { class: "knopf haupt", "data-fokus": "lieber-eintippen", onclick: () => void lieberEintippen(app, p, z) }, "Lieber eintippen")));
    }
    return pruefansicht(app, r, p, z, abbrechen);
}
/** Beim Nachtrag entstehen Abend und Partie erst hier; eingetippt wird dann wie in jede andere Partie. */
async function lieberEintippen(app, p, z) {
    const n = z.nachtrag;
    if (n && !await nachtragAnlegen(app, n))
        return;
    freigeben();
    app.geheZu(`/partie/${p.id}/eintragen`);
    // Der nachgetragene Abend ist nie der laufende (app.offenerAbend); abschließen geht danach auf der Seite des Abends.
    if (n)
        app.melde(`Abend vom ${datumKurz(n.datum)} angelegt. Nach dem letzten Spiel auf der Seite des Abends „Abend beenden …“ tippen.`, "info");
}
/** Die Marke wie im Foto, damit Umriss und gefüllt in der Legende zu sehen sind (Text liest der Screenreader). */
function legendePaar(art, zeichen, text) {
    return h("span", { class: "blockfoto-legende-paar" }, h("span", { class: `blockfoto-marke legende${art}`, "aria-hidden": "true" }, zeichen), " ", text);
}
function schriftHinweis(r) {
    return h("p", { class: "leise", style: "margin: 0", "data-schrift-hinweis": "" }, "Liest das Gerät eure Zahlen oft falsch? ", h("a", { class: "knopf text", href: `#/runde/${r.id}/schrift`, "data-fokus": "eure-schrift" }, "Eure Schrift …"));
}
function pruefansicht(app, r, p, z, abbrechen) {
    const lesung = z.lesung;
    const stand = auswerten(z, p);
    const { markiert, sperrt } = zaehle(stand, z);
    const kurz = kurzNamen(r, p.spieler);
    const sp = z.spalten.length;
    const W = lesung.xs[2 * sp], Hges = lesung.ZEILE * z.werte.length;
    const ueberzaehlig = Math.max(0, z.werte.length - p.rundenZahl);
    const hinweis = markiert > 0
        ? h("div", { class: "hinweis", role: "status", "data-stellen": String(markiert) }, `${markiert} ${markiert === 1 ? "Zeile" : "Zeilen"} markiert: antippen und mit dem Foto vergleichen.`
            + (sperrt > 0 ? ` ${sperrt === markiert ? (sperrt === 1 ? "Sie muss" : "Alle müssen") : `${sperrt} davon müssen`} geklärt werden.` : ""))
        : h("div", { class: "hinweis info", role: "status", "data-stellen": "0" }, "Alles passt zu den Regeln. Kurz mit dem Block vergleichen und übernehmen.");
    const spaltenZeile = h("div", { class: "blockfoto-spalten", style: `--spalten: ${sp}` }, z.spalten.map((id, q) => h("button", {
        class: "knopf", "aria-haspopup": "dialog", "data-fokus": `spalte-${q}`, "data-spalte": String(q),
        "aria-label": `Spalte ${q + 1}: ${spielerName(r, id)}. Ändern`, onclick: () => app.zeigeBlatt(spaltenBlatt(app, r, p, z, q)),
    }, h("span", { class: "kuerzen" }, kurz[id] ?? spielerName(r, id)))));
    const zeilenKnoepfe = z.werte.map((zeile, i) => {
        const s = stand[i];
        const art = artVon(s, z, i);
        const status = zeilenStatusText(s, z, i, r);
        return h("button", {
            class: `blockfoto-zeile${art ? ` markiert ${art}` : ""}${s.gleich ? " gleich" : ""}${s.ueber ? " ueber" : ""}`,
            style: `top: ${(100 * i * lesung.ZEILE) / Hges}%; height: ${(100 * lesung.ZEILE) / Hges}%`,
            "data-zeile": String(i + 1), "data-fokus": `zeile-${i + 1}`, "aria-haspopup": "dialog",
            "aria-label": `Spiel ${i + 1}: ${zeile.map((w, q) => `${spielerName(r, z.spalten[q])} ${w.stand ?? "?"}, angesagt ${w.ansage ?? "?"}`).join("; ")}${status ? `. ${status}` : ""}`,
            onclick: () => app.zeigeBlatt(zeilenBlatt(app, r, p, z, i)),
        }, zeile.map((w, q) => {
            const feld = (wert, spalte, unsicher) => h("span", {
                class: `blockfoto-wert${unsicher ? " unsicher" : ""}`,
                style: `left: ${(100 * lesung.xs[spalte]) / W}%; width: ${(100 * (lesung.xs[spalte + 1] - lesung.xs[spalte])) / W}%`,
            }, h("span", { class: "marke" }, wert === null ? "?" : String(wert).replace("-", "−"), unsicher ? h("span", { class: "zeichen", "aria-hidden": "true" }, "?") : null));
            return [feld(w.stand, 2 * q, feldUnsicher(z, i, q, "stand")), feld(w.ansage, 2 * q + 1, feldUnsicher(z, i, q, "ansage"))];
        }), art ? h("span", { class: "blockfoto-marke", "aria-hidden": "true" }, art === "passt-nicht" ? "!" : "?") : null);
    });
    const foto = h("div", { class: "blockfoto", style: `aspect-ratio: ${W} / ${Hges}` }, z.bildUrl ? h("div", {
        class: "blockfoto-bild", "aria-hidden": "true",
        style: `background-image: url("${z.bildUrl}"); background-size: ${(100 * lesung.xs.at(-1)) / W}% auto`,
    }) : null, zeilenKnoepfe);
    // Liste der Zeilen, schwerste zuerst: für Bildschirmleser und als zweiter Weg.
    const rang = { "passt-nicht": 0, rueckfrage: 1, unsicher: 2, "": 3 };
    const liste = stand.map((s, i) => ({ i, art: artVon(s, z, i), text: zeilenStatusText(s, z, i, r) }))
        .filter((x) => x.art)
        .sort((a, b) => rang[a.art] - rang[b.art] || a.i - b.i);
    return h("div", { class: "seite blockfoto-seite" }, filzkopf(z.nachtrag ? "Block nachtragen" : "Block prüfen", `${z.werte.length} ${z.werte.length === 1 ? "Spiel" : "Spiele"} gelesen`, { rechts: abbrechen }), meldung(app), hinweis, h("div", { class: "blockfoto-haupt" }, foto, h("div", { class: "gruppe blockfoto-neben" }, h("p", { class: "leise", style: "margin: 0" }, "Spalten wie auf dem Block, von links. Name antippen, falls jemand anders sitzt."), spaltenZeile, h("p", { class: "leise blockfoto-legende", style: "margin: 0" }, legendePaar("", "?", "unsicher gelesen"), " · ", legendePaar(" rueckfrage", "?", "muss geklärt werden"), " · ", legendePaar(" passt-nicht", "!", "passt nicht zu den Regeln"), " · Zeile antippen zum Prüfen"
        + (z.dauerMs !== undefined ? ` · gelesen in ${(z.dauerMs / 1000).toFixed(1).replace(".", ",")} s` : "")), ueberzaehlig > 0 ? h("p", { class: "leise", style: "margin: 0" }, `Die Partie hat ${p.rundenZahl} Spiele, die letzten ${ueberzaehlig} Zeilen werden nicht übernommen.`) : null, z.modell?.kennung === "basis" && markiert > 0 ? schriftHinweis(r) : null, 
    // Ein schlechtes Foto lieber neu machen als jede Zeile prüfen.
    markiert > 2 ? h("div", { class: "foto-text" }, fotoKnopf(app, r, p, z.nachtrag, "Noch einmal fotografieren")) : null, liste.length ? h("ul", { class: "blockfoto-liste", "aria-label": "Zu prüfen" }, liste.map(({ i, art, text }) => h("li", {}, h("button", { class: `knopf text${art === "passt-nicht" ? " gefahr-text" : ""}`, "data-fokus": `stelle-${i + 1}`, onclick: () => app.zeigeBlatt(zeilenBlatt(app, r, p, z, i)) }, `Spiel ${i + 1}: ${text}`)))) : null)), h("div", { class: "dehnen" }), h("div", { class: "fussleiste" }, h("button", { class: "knopf haupt", disabled: sperrt > 0 || !!z.uebernimmt, "data-fokus": "uebernehmen", onclick: () => void uebernehmen(app, r, p, z) }, sperrt > 0 ? (sperrt === 1 ? "Erst 1 Zeile klären" : `Erst ${sperrt} Zeilen klären`) : "Übernehmen")));
}
function zeilenStatusText(s, z, i, r) {
    if (zaehltNicht(s, z, i))
        return "";
    if (s.abweichend && !z.abweichung.has(i))
        return "weicht vom Eingetragenen ab";
    if (s.pruefung.regelwidrig)
        return "passt nicht zu den Regeln";
    if (s.offen)
        return frageText(s.fragen.at(-1), z, r);
    if (s.unsicher)
        return "unsicher gelesen";
    return "";
}
function frageText(f, z, r) {
    if (f?.art === "bombe")
        return "Bombe in diesem Spiel?";
    if (f?.art === "wolke")
        return f.optionen.length === 1 ? `Wolke bei ${wolkeName(f.optionen[0], z, r)}?` : "Wolke bei wem?";
    return "Wer hatte mehr Stiche?";
}
const wolkeName = (schluessel, z, r) => spielerName(r, z.spalten[Number(schluessel.split(":")[0])] ?? "");
// ---------- Blatt: eine Zeile prüfen ----------
function zeilenBlatt(app, r, p, z, i) {
    const lesung = z.lesung;
    const nr = i + 1;
    const W = lesung.xs[2 * z.spalten.length];
    const kurz = kurzNamen(r, p.spieler);
    // Das entzerrte Bild hat alle gefundenen Zeilen, auch leere unter den gelesenen: für die Lage des Streifens zählen alle.
    const zeilenImBild = Math.round((lesung.bild?.h ?? lesung.ZEILE * z.werte.length) / lesung.ZEILE);
    const streifen = z.bildUrl ? h("div", {
        class: "blockfoto-streifen", "aria-hidden": "true",
        style: `aspect-ratio: ${W} / ${lesung.ZEILE}; background-image: url("${z.bildUrl}"); background-size: ${(100 * lesung.xs.at(-1)) / W}% auto; background-position: 0 ${(100 * i) / Math.max(1, zeilenImBild - 1)}%`,
    }) : null;
    // Die Eingabefelder bleiben stehen; neu gezeichnet wird nur der Teil darunter (sonst verlöre man beim Tippen den Fokus
    // oder den Tipp auf „Fertig“, wenn das Ändern eines Felds das Blatt neu baut).
    const status = h("div", { class: "gruppe", "data-zeilen-status-teil": "" });
    const neu = (fokus) => {
        status.replaceChildren(...statusTeile());
        knoepfe.replaceChildren(...knoepfeTeile());
        if (fokus)
            status.querySelector(`[data-fokus="${fokus}"]`)?.focus();
        app.zeichne();
    };
    const eingabe = (q, art) => {
        const w = z.werte[i][q][art];
        const unsicher = feldUnsicher(z, i, q, art);
        const name = spielerName(r, z.spalten[q]);
        const titel = art === "stand" ? "Stand" : "Ansage";
        const merk = h("span", { class: "unsicher-text" }, unsicher ? " · unsicher" : "");
        const feld = h("label", { class: `blockfoto-feld${unsicher ? " unsicher" : ""}` }, h("span", { class: "leise" }, titel, merk), h("input", {
            type: "text", inputmode: art === "stand" ? "text" : "numeric", value: w === null ? "" : String(w), "data-fokus": `feld-${q}-${art}`,
            "aria-label": `${titel} von ${name} in Spiel ${nr}${unsicher ? ", unsicher gelesen" : ""}`,
            onchange: (e) => {
                const text = e.target.value.trim().replace("−", "-");
                z.werte[i][q][art] = /^-?\d+$/.test(text) ? Number(text) : null;
                z.wahl.delete(i);
                const jetzt = feldUnsicher(z, i, q, art);
                feld.classList.toggle("unsicher", jetzt);
                merk.textContent = jetzt ? " · unsicher" : "";
                neu();
            },
        }));
        return feld;
    };
    // Bei vielen markierten Zeilen spart „Weiter zu Spiel N“ das Suchen: öffnet die nächste Zeile, die noch etwas braucht.
    const knoepfe = h("div", { class: "blockfoto-blatt-knoepfe" });
    const naechste = () => {
        const alle = auswerten(z, p);
        const rang = { "passt-nicht": 0, rueckfrage: 1, unsicher: 2, "": 3 };
        return alle.map((s, k) => ({ k, art: k === i ? "" : artVon(s, z, k) }))
            .filter((x) => x.art && !(x.art === "unsicher" && z.geprueft.has(x.k)))
            .sort((a, b) => rang[a.art] - rang[b.art] || a.k - b.k)[0]?.k;
    };
    const knoepfeTeile = () => {
        const n = naechste();
        const fertig = () => { z.geprueft.add(i); };
        return n === undefined
            ? [h("button", { class: "knopf haupt", "data-fokus": "zeile-fertig", onclick: () => { fertig(); app.zeigeBlatt(null); } }, "Fertig")]
            : [h("button", { class: "knopf", "data-fokus": "zeile-fertig", onclick: () => { fertig(); app.zeigeBlatt(null); } }, "Fertig"),
                h("button", { class: "knopf haupt", "data-fokus": "zeile-weiter", onclick: () => { fertig(); app.zeigeBlatt(zeilenBlatt(app, r, p, z, n)); } }, `Weiter zu Spiel ${n + 1}`)];
    };
    const statusTeile = () => {
        const stand = auswerten(z, p)[i];
        const teile = [];
        if (stand.ueber) {
            teile.push(h("p", { class: "leise", style: "margin: 0", "data-zeilen-status": "ueber" }, `Die Partie hat nur ${p.rundenZahl} Spiele. Diese Zeile wird nicht übernommen.`));
            return teile;
        }
        if (stand.abweichend)
            teile.push(abweichungTeil(r, p, z, i, stand, neu));
        const nimmFoto = !stand.abweichend || z.abweichung.get(i) === "foto";
        if (stand.gleich) {
            teile.push(h("p", { class: "leise", style: "margin: 0", "data-zeilen-status": "gleich" }, "Schon so eingetragen, bleibt wie es ist."));
        }
        else if (nimmFoto && stand.pruefung.regelwidrig) {
            teile.push(h("p", { class: "gefahr-text", style: "margin: 0", role: "alert", "data-zeilen-status": "passt-nicht" }, "Passt nicht: Keine Stiche passen zu diesen Ansagen und diesem Stand"
                + (p.sonderkarten.bombe || p.sonderkarten.wolke ? ", auch nicht mit Bombe oder Wolke" : "")
                + ". Meist ist eine Zahl falsch gelesen, oft der Stand davor oder hier."));
        }
        else if (nimmFoto) {
            for (const f of stand.fragen)
                teile.push(frageTeil(f, z, i, r, neu));
            if (stand.lesart) {
                teile.push(h("p", { class: "leise", style: "margin: 0", "data-zeilen-status": "passt" }, `Passt: ${z.spalten.map((id, q) => `${kurz[id]} ${stand.lesart.stiche[q]} ${stand.lesart.stiche[q] === 1 ? "Stich" : "Stiche"}`).join(", ")}.`));
            }
        }
        return teile;
    };
    const box = h("div", { class: "gruppe", "data-zeilen-blatt": String(nr) }, h("h2", { tabindex: "-1", "data-erstfokus": "" }, `Spiel ${nr} · ${nr} ${nr === 1 ? "Karte" : "Karten"}`), h("p", { class: "leise", style: "margin: 0" }, `${spielerName(r, wizardGeber(p.spieler, p.ersterGeber, nr))} gab. Zahlen mit dem Foto vergleichen.`), streifen, h("div", { class: "blockfoto-felder" }, z.spalten.map((id, q) => h("div", { class: "blockfoto-spieler", "data-spieler": id }, h("span", { class: "kuerzen", title: spielerName(r, id) }, kurz[id] ?? spielerName(r, id)), eingabe(q, "stand"), eingabe(q, "ansage")))), status, knoepfe);
    status.replaceChildren(...statusTeile());
    knoepfe.replaceChildren(...knoepfeTeile());
    return box;
}
/** Schon eingetragen, aber anders: je abweichendem Spieler Ansage und Punkte gegenüber, dann die Wahl. */
function abweichungTeil(r, p, z, i, stand, neu) {
    const bisher = p.runden.find((x) => x.nr === i + 1);
    const spiel = spieleAus(z)[i];
    const kurz = kurzNamen(r, p.spieler);
    const zeilen = z.spalten.flatMap((id, q) => {
        const a = spiel.ansagen[q], pk = stand.pruefung.diffs[q];
        if (bisher.ansagen[id] === a && bisher.punkte[id] === pk)
            return [];
        const zahl = (x) => (x === undefined || Number.isNaN(x) ? "?" : String(x).replace("-", "−"));
        const punkte = (x) => (x === undefined || Number.isNaN(x) ? "?" : (x > 0 ? "+" : "") + zahl(x));
        return [h("tr", {}, h("th", { scope: "row" }, kurz[id] ?? spielerName(r, id)), h("td", { class: "zahl" }, `${punkte(bisher.punkte[id])}, sagte ${zahl(bisher.ansagen[id])}`), h("td", { class: "zahl" }, `${punkte(pk)}, sagte ${zahl(a)}`))];
    });
    return h("div", { class: "gruppe", "data-abweichung": "" }, h("p", { style: "margin: 0; font-weight: var(--weight-strong)" }, "Eingetragen ist anders. Was gilt?"), h("table", { class: "blockfoto-vergleich" }, h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", { scope: "col" }, "Eingetragen"), h("th", { scope: "col" }, "Foto"))), h("tbody", {}, zeilen)), h("p", { class: "leise", style: "margin: 0" }, "Je Spieler die Punkte in diesem Spiel und die Ansage."), h("div", { class: "chips" }, h("button", { class: "wahl", "aria-pressed": String(z.abweichung.get(i) === "foto"), "data-fokus": "foto-gilt", onclick: () => { z.abweichung.set(i, "foto"); neu("foto-gilt"); } }, "Das Foto"), h("button", { class: "wahl", "aria-pressed": String(z.abweichung.get(i) === "bisher"), "data-fokus": "bisher-gilt", onclick: () => { z.abweichung.set(i, "bisher"); neu("bisher-gilt"); } }, "Das Eingetragene")));
}
/** Eine Stufe der Rückfrage. Eine Antwort setzt die späteren Stufen zurück. */
function frageTeil(f, z, i, r, neu) {
    const wahl = z.wahl.get(i) ?? {};
    const setze = (w, fokus) => { z.wahl.set(i, w); neu(fokus); };
    const knopf = (text, gedrueckt, fokus, attr, klick) => h("button", { class: "wahl blockfoto-lesart", "aria-pressed": String(gedrueckt), "data-fokus": fokus, ...attr, onclick: klick }, text);
    const name = (q) => spielerName(r, z.spalten[q]);
    const ansagen = spieleAus(z)[i].ansagen;
    if (f.art === "bombe") {
        return h("div", { class: "gruppe", "data-rueckfrage": "bombe" }, h("p", { style: "margin: 0; font-weight: var(--weight-strong)" }, "Bombe in diesem Spiel?"), h("p", { class: "leise", style: "margin: 0" }, f.optionen.length === 1 ? "Die Zahlen gehen nur mit Bombe auf: Ein Stich ging an niemanden." : "Die Zahlen gehen mit und ohne Bombe auf."), h("div", { class: "chips", role: "group", "aria-label": "Bombe in diesem Spiel?" }, f.optionen.map((b) => knopf(b ? "Ja, mit Bombe" : "Nein, ohne Bombe", f.gewaehlt === b, `bombe-${b ? "ja" : "nein"}`, { "data-bombe": b ? "ja" : "nein" }, () => setze({ bombe: b }, `bombe-${b ? "ja" : "nein"}`)))));
    }
    if (f.art === "wolke") {
        const text = (s) => {
            if (s === "keine")
                return "Ohne Wolke";
            const [q, um] = s.split(":").map(Number);
            const a = ansagen[q];
            return `Wolke bei ${name(q)}: ${a} → ${a + um}`;
        };
        return h("div", { class: "gruppe", "data-rueckfrage": "wolke" }, h("p", { style: "margin: 0; font-weight: var(--weight-strong)" }, f.optionen.length === 1 ? `Wolke bei ${wolkeName(f.optionen[0], z, r)}?` : "Wolke bei wem?"), f.optionen.length === 1 ? h("p", { class: "leise", style: "margin: 0" }, "Die Zahlen gehen nur so auf. Bitte bestätigen.") : null, h("div", { class: "gruppe", role: "group", style: "gap: var(--s2)" }, f.optionen.map((s, k) => knopf(text(s), f.gewaehlt === s, `wolke-${k}`, { "data-wolke": s }, () => setze({ ...(wahl.bombe !== undefined ? { bombe: wahl.bombe } : {}), wolke: s }, `wolke-${k}`)))));
    }
    return h("div", { class: "gruppe", "data-rueckfrage": "stiche" }, h("p", { style: "margin: 0; font-weight: var(--weight-strong)" }, "Wer hatte mehr Stiche?"), h("div", { class: "gruppe", role: "group", style: "gap: var(--s2)" }, f.optionen.map((l, k) => {
        const s = lesartSchluessel(l);
        return knopf(f.strittig.map((q) => `${name(q)} ${l.stiche[q]} ${l.stiche[q] === 1 ? "Stich" : "Stiche"}`).join(", "), f.gewaehlt === s, `lesart-${k}`, { "data-lesart": String(k) }, () => setze({ ...wahl, stiche: s }, `lesart-${k}`));
    })));
}
// ---------- Blatt: Spalte einem Spieler zuordnen ----------
function spaltenBlatt(app, r, p, z, q) {
    return h("div", { class: "gruppe" }, h("h2", {}, `Wer steht in Spalte ${q + 1}?`), h("p", { class: "leise", style: "margin: 0" }, "Die beiden Spalten werden getauscht."), p.spieler.map((id) => h("button", {
        class: "wahl", "aria-pressed": String(z.spalten[q] === id), "data-fokus": `spalte-wahl-${id}`,
        onclick: () => {
            const alt = z.spalten.indexOf(id);
            if (alt >= 0 && alt !== q)
                [z.spalten[alt], z.spalten[q]] = [z.spalten[q], id];
            z.wahl.clear();
            z.abweichung.clear();
            app.zeigeBlatt(null);
        },
    }, spielerName(r, id))), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Schließen"));
}
// ---------- Übernehmen ----------
async function uebernehmen(app, r, p, z) {
    if (z.uebernimmt)
        return;
    const stand = auswerten(z, p);
    if (zaehle(stand, z).sperrt > 0)
        return;
    const spiele = spieleAus(z);
    const zuSpeichern = stand.flatMap((s, i) => (zaehltNicht(s, z, i) || !s.lesart ? [] : [{ i, s, lesart: s.lesart }]));
    if (z.nachtrag && !zuSpeichern.length) {
        app.melde("Auf dem Block steht kein Spiel, das sich übernehmen lässt.");
        return;
    }
    z.uebernimmt = true;
    app.zeichne();
    try {
        if (z.nachtrag && !await nachtragAnlegen(app, z.nachtrag))
            return;
        const ort = { runde: r.id, partie: p.id };
        let neu = 0, korrigiert = 0;
        for (const { i, s, lesart } of zuSpeichern) {
            const daten = rundeDatenAus(p, z.spalten, i + 1, spiele[i].ansagen, lesart);
            if (!(await app.speichere(s.abweichend ? "wizardRundeKorrigiert" : "wizardRunde", daten, ort)))
                return;
            if (s.abweichend)
                korrigiert++;
            else
                neu++;
        }
        const korrekturen = sammleKorrekturen(z);
        const modell = z.modell, felder = z.lesung?.felder ?? [];
        const nachtrag = z.nachtrag;
        freigeben();
        if (nachtrag) {
            // Entscheidung 1: Der alte Abend ist mit dem Block fertig.
            await app.festschreiben();
            const jetzt = app.partie(p.id)?.partie;
            const ende = jetzt && !jetzt.beendet ? partieEnde(jetzt) : null;
            if (ende)
                await app.speichere(ende.typ, ende.daten, ort);
            const a = app.abend(nachtrag.abendId);
            if (a)
                await app.speichere("abendAbgeschlossen", { endstand: { ...abendRechnung(a.runde, a.abend).punkte } }, { runde: r.id, abend: nachtrag.abendId });
            app.geheZu(`/abend/${nachtrag.abendId}`);
        }
        else
            app.geheZu(`/partie/${p.id}`);
        app.melde(`${neu} ${neu === 1 ? "Spiel" : "Spiele"} übernommen${korrigiert ? `, ${korrigiert} korrigiert` : ""}.`, "info");
        if (modell && korrekturen.length)
            void lerneAusKorrekturen(r.id, felder, korrekturen, modell);
    }
    finally {
        z.uebernimmt = false;
        if (zustand === z)
            app.zeichne();
    }
}
/** Felder, die beim Prüfen geändert wurden, mit ihrem richtigen Wert. */
function sammleKorrekturen(z) {
    const liste = [];
    z.werte.forEach((zeile, i) => zeile.forEach((w, q) => {
        const v = z.vorschlag[i][q];
        const gelesen = z.lesung?.zeilen[i]?.spieler[q];
        if (!gelesen)
            return;
        // Nur wo Schrift stand: von Hand geändert, oder der Leser lag falsch und die Regeln haben es sicher richtiggestellt.
        const nimm = (wert, vorschlag, f) => wert !== null && f.gelesen !== "" && (wert !== vorschlag || (!f.unsicher && f.gelesen !== String(wert)));
        if (nimm(w.stand, v.stand, gelesen.stand))
            liste.push({ zeile: i, spalte: 2 * q, text: String(w.stand) });
        if (nimm(w.ansage, v.ansage, gelesen.ansage))
            liste.push({ zeile: i, spalte: 2 * q + 1, text: String(w.ansage) });
    }));
    return liste;
}
/**
 * Ziffern aus Korrekturen sammeln (Entscheidung 4) und ab NEU_LERNEN_AB neuen Ziffern im Hintergrund nachtrainieren, immer vom
 * allgemeinen Modell aus mit allen gesammelten Ziffern. Fehler bleiben still: Das Übernehmen ist schon gespeichert.
 */
async function lerneAusKorrekturen(rundeId, felder, korrekturen, modell) {
    try {
        const auftraege = korrekturen.flatMap((k) => { const bild = felder[k.zeile]?.[k.spalte]; return bild ? [{ bild, spalte: k.spalte, text: k.text }] : []; });
        const stuecke = await ziffernFuer(auftraege, modell.modell, modell.kennung);
        const x = [], y = [];
        stuecke.forEach((bilder, k) => {
            const text = auftraege[k].text;
            if (!bilder || bilder.length !== text.length)
                return;
            bilder.forEach((b, j) => { x.push(b); y.push(text[j] === "-" ? 10 : Number(text[j])); });
        });
        if (!x.length)
            return;
        const s = await SchriftSpeicher.oeffne();
        try {
            const { gesammelt } = await s.fuegeHinzu(rundeId, ziffernZuBytes({ x, y }));
            const schrift = await s.lade(rundeId);
            if (!schrift || gesammelt - schrift.gelernt < NEU_LERNEN_AB)
                return;
            const neu = await nachtrainierenImWorker(await basisModell(), schrift.ziffern);
            await s.legeModell(rundeId, neu, gesammelt);
        }
        finally {
            s.schliesse();
        }
    }
    catch {
        // still: nächstes Mal wieder
    }
}
//# sourceMappingURL=blockFoto.js.map