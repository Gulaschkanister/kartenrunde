// Startseite (Spec 048): laufende Partie → direkt in ihren Spielblock, sonst „Eure Runden“. Dazu die Einstiege ins Live-Spiel
// (Spec 010, Ergänzung), „Gegen die KI üben“ (Spec 016) und die Übernahme aus Dulle (Spec 047).
import { codeAusText, fingerabdruckAusText } from "../../netz/sdp.js";
import { gespielteSpiele, partienDesAbends, spielModul } from "../../kern/spiele/index.js";
import { filzkopf, homeHinweis, installBlatt, installHinweis, kurzanleitung, meldung } from "../bausteine.js";
import { spielWahlBlatt } from "./abend.js";
import { dulleUebernahme } from "../dulleUebernahme.js";
import { vollbildAn, vollbildSinnvoll } from "../vollbild.js";
import { datumKurz, h, heute } from "../dom.js";
import { leseLokal } from "../app.js";
import { fortsetzen, fortsetzenAlsMitspieler, gescheitertenBeitrittVerwerfen, gespeicherterTisch, letzterStand, tisch, ueben, uebenLaeuft } from "../tisch.js";
import { uebenBlatt } from "../staerke.js";
import { scanne } from "../qr.js";
import { einladungAusScan } from "../einladungScan.js";
import { kopplungAusScan } from "../../netz/kopplung.js";
import { kopplungNachScan } from "../kopplung.js";
export function start(app) {
    // Spec 048: Läuft eine Partie, die dieses Gerät schreibt, öffnet sie sich beim Start direkt; ein Tisch über den Hinweis unten.
    // Nur die Übungsrunde zählt nicht als offener Abend; ein Live-Abend mit KI-Plätzen schon (Spec 018, Prüfung).
    const uebenRunde = leseLokal("kartenrunde.uebenRunde") ?? undefined;
    const offen = app.offenerAbend(undefined, true, uebenRunde);
    if (app.ersteAnsicht && offen?.laufend && !gespeicherterTisch()) {
        const ziel = offen.laufend.id;
        queueMicrotask(() => app.geheZu(`/partie/${ziel}`));
        return h("div", { class: "seite" });
    }
    const runden = Object.values(app.sicht).sort((a, b) => a.name.localeCompare(b.name, "de"));
    const echte = runden.filter((r) => r.id !== uebenRunde && !r.uebung);
    // Spec 018/048: eine Hauptaktion oben – zurück an den laufenden Tisch, sonst weiterspielen bzw. den offenen Abend fortsetzen,
    // sonst Abend beginnen, sonst Runde anlegen.
    const rueckweg = tischRueckweg(app);
    const haupt = rueckweg
        ? rueckweg.knopf
        : offen?.laufend
            ? h("a", { class: "knopf haupt", href: `#/partie/${offen.laufend.id}`, "data-fokus": "weiterspielen" }, "Weiterspielen")
            : offen
                ? h("a", { class: "knopf haupt", href: `#/abend/${offen.abend.id}`, "data-fokus": "abend-fortsetzen" }, "Abend fortsetzen")
                : echte.length > 0
                    ? h("button", { class: "knopf haupt", "data-fokus": "abend-beginnen", "aria-haspopup": "dialog", onclick: () => abendBeginnen(app, echte) }, "Abend beginnen")
                    : h("a", { class: "knopf haupt", href: "#/runde-neu", "data-fokus": "runde-anlegen" }, "Runde anlegen");
    const offenText = !rueckweg && offen
        ? `${offen.runde.name}, ${datumKurz(offen.abend.datum)}: ${offen.laufend ? `${spielModul(offen.laufend.spiel).name}, ${spielModul(offen.laufend.spiel).ergebnis(offen.laufend).kurz}.` : "noch nicht abgeschlossen."}`
        : null;
    return h("div", { class: "seite" }, filzkopf("Kartenrunde", "Die Kartenspielsammlung eurer Runde", { motiv: true, aktionen: h("a", { class: "knopf", href: "#/einstellungen", "data-fokus": "einstellungen" }, "Einstellungen") }), homeHinweis(app), installHinweis(app), meldung(app), h("div", { class: "gruppe", role: "group", "aria-label": "Spielen" }, rueckweg ? h("p", { class: "leise", style: "margin: 0", "data-tisch-hinweis": "" }, rueckweg.text) : null, offenText ? h("p", { class: "leise", style: "margin: 0", "data-abend-hinweis": "" }, offenText) : null, haupt, h("button", {
        class: "knopf", "data-fokus": "ueben", ...(uebenLaeuft(app) ? {} : { "aria-haspopup": "dialog" }),
        onclick: async () => {
            // Spec 039: Erst die Stärke wählen; ein laufender Übungsabend geht direkt weiter.
            if (!uebenLaeuft(app)) {
                app.zeigeBlatt(uebenBlatt(app));
                return;
            }
            if (vollbildSinnvoll(app.alsApp))
                vollbildAn();
            const f = await ueben(app);
            if (f)
                app.melde(f);
            else
                app.geheZu("/tisch");
        },
    }, "Gegen die KI üben"), 
    // Spec 031: In der installierten App öffnet die Kamera-App Links im Browser, nicht in der App. Darum hier selbst scannen.
    // Nicht, solange ein Tisch läuft (auch nicht im Warten vor dem ersten Spiel).
    rueckweg || (tisch()?.client?.verbunden && tisch()?.client?.tisch) ? null
        : h("button", { class: "knopf", "data-fokus": "einladung-scannen-start", "aria-haspopup": "dialog", onclick: () => scanBlatt(app) }, "Einladung scannen"), h("button", { class: "knopf text", "data-fokus": "einladung-oeffnen", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(einladungBlatt(app)) }, "Eingeladen? Link einfügen")), echte.length === 0
        // Spec 018 (Gestaltung): knapp und ohne den großen Leerraum von .leer, die Hauptaktion steht direkt darüber.
        ? h("p", { class: "leise", style: "margin: 0" }, "Noch keine Runde. Üben geht auch ohne.")
        : h("section", { class: "gruppe", "aria-labelledby": "runden-titel" }, h("h2", { id: "runden-titel" }, "Eure Runden"), h("nav", { class: "liste", "aria-labelledby": "runden-titel" }, sortiertNachZuletzt(echte).map((r) => rundenZeile(r)))), kurzanleitung(!echte.some((r) => Object.keys(r.partien).length > 0)), h("div", { class: "gruppe", "data-weiteres": "" }, echte.length > 0 ? h("a", { class: "knopf text", href: "#/runde-neu", "data-fokus": "neue-runde" }, "Neue Runde anlegen") : null, dulleUebernahme(app), 
    // Spec 017 (Live-Test): Installieren immer erreichbar, solange die App nicht installiert läuft.
    !app.alsApp ? h("button", { class: "knopf text", "data-fokus": "als-app", "aria-haspopup": "dialog", onclick: () => app.zeigeBlatt(installBlatt(app)) }, "Als App installieren") : null));
}
/** Spec 048: Name, darunter die Spieler (bis vier Namen), rechts der letzte Abend; mit mehreren Spielen das zuletzt gespielte. */
function rundenZeile(r) {
    const namen = Object.values(r.spieler).filter((s) => !s.ausgeblendet && !s.zusammengefuehrtIn).map((s) => s.name).sort((a, b) => a.localeCompare(b, "de"));
    const leute = namen.length === 0 ? "noch keine Spieler" : namen.length <= 4 ? namen.join(", ") : `${namen.length} Spieler`;
    const letzter = letzterAbend(r);
    const spiele = gespielteSpiele(r);
    const zuletzt = spiele.length > 1 && letzter ? partienDesAbends(r, letzter).at(-1) : undefined;
    return h("a", { href: `#/runde/${r.id}`, "data-runde": r.id }, h("span", { class: "eintrag-text" }, h("span", { class: "eintrag-titel" }, r.name), h("span", { class: "leise" }, leute), zuletzt ? h("span", { class: "leise", style: "display: block" }, `zuletzt ${spielModul(zuletzt.spiel).name}`) : null), letzter ? h("span", { class: "leise" }, letzter.datum === heute() ? "heute" : datumKurz(letzter.datum)) : null);
}
function letzterAbend(r) {
    return Object.values(r.abende).filter((a) => !a.verworfen).sort((a, b) => b.begonnen.localeCompare(a.begonnen))[0];
}
function sortiertNachZuletzt(runden) {
    const zuletzt = (r) => letzterAbend(r)?.begonnen ?? "";
    return [...runden].sort((a, b) => zuletzt(b).localeCompare(zuletzt(a)) || a.name.localeCompare(b.name, "de"));
}
/** Spec 017: Hauptweg mit vorhandener Runde. Eine Runde → Spielwahl, mehrere → zuerst die Runde wählen (zuletzt gespielte oben). */
function abendBeginnen(app, runden) {
    const sortiert = sortiertNachZuletzt(runden);
    const waehlen = () => app.zeigeBlatt(h("div", { class: "gruppe" }, h("h2", { id: "abend-runde-titel" }, "Mit welcher Runde?"), h("nav", { class: "liste", "aria-labelledby": "abend-runde-titel" }, sortiert.map((r) => h("a", {
        href: "#/", onclick: (e) => { e.preventDefault(); app.zeigeBlatt(spielWahlBlatt(app, r.id)); },
    }, h("span", { style: "flex-grow: 1; font-weight: 600" }, r.name)))), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen")));
    app.zeigeBlatt(spielWahlBlatt(app, sortiert[0].id, sortiert.length > 1 ? waehlen : undefined));
}
/**
 * Spec 031: Einladung mit der Kamera in der App scannen. Erkannt werden Link (Internet), QR-Tausch und Rückkehr-QR von der
 * eigenen Adresse der App; alles andere wird gemeldet, und es wird weiter gescannt.
 */
function scanBlatt(app) {
    const ziel = h("div", { "data-scanner": "" });
    const ANLEITUNG = "Halte die Kamera auf den QR-Code (Einladung oder Homepage).";
    const hinweis = h("p", { class: "leise", style: "margin: 0", role: "status", "aria-live": "polite", "data-scan-hinweis": "" }, ANLEITUNG);
    let stopp = null;
    let geschlossen = false;
    const schliessen = () => { geschlossen = true; stopp?.(); app.zeigeBlatt(null); };
    const starte = async () => {
        stopp = await scanne(ziel, (text) => {
            // Spec 051: QR-Code der Homepage zum Koppeln – ohne Umweg über die Adresszeile (der Schlüssel kommt nie in den Verlauf).
            const kopplung = kopplungAusScan(text, location.href);
            if (kopplung?.ok) {
                kopplungNachScan(app, kopplung.anker);
                return true;
            }
            if (kopplung) {
                hinweis.textContent = `${kopplung.meldung} ${ANLEITUNG}`;
                hinweis.style.fontWeight = "600";
                return false;
            }
            const e = einladungAusScan(text, location.href);
            if (!e.ok) {
                // Dieselbe Kamera scannt weiter; die Meldung sagt auch, was jetzt zu tun ist.
                hinweis.textContent = `${e.meldung} ${ANLEITUNG}`;
                hinweis.style.fontWeight = "600";
                return false;
            }
            app.zeigeBlatt(null);
            // Ein vorher gescheiterter Beitritt steht der neuen Einladung nicht im Weg.
            void gescheitertenBeitrittVerwerfen(app).then(() => app.geheZu(e.pfad));
            return true;
        }, (meldung) => {
            hinweis.textContent = `${meldung} Gib sie in den Einstellungen des Handys frei oder nimm „Eingeladen? Link einfügen“.`;
        });
        if (geschlossen)
            stopp();
    };
    app.zeigeBlatt(h("div", { class: "gruppe" }, h("h2", {}, "Einladung scannen"), hinweis, ziel, h("button", { class: "knopf text", "data-fokus": "scan-zu-link", onclick: () => { geschlossen = true; stopp?.(); app.zeigeBlatt(einladungBlatt(app)); } }, "Eingeladen? Link einfügen"), h("button", { class: "knopf text", onclick: schliessen }, "Abbrechen")));
    // Erst scannen, wenn das Blatt auf der Seite steht (die Kamera stoppt, sobald ihr Bild nicht mehr zu sehen ist).
    requestAnimationFrame(() => void starte());
}
/**
 * Einladung öffnen: Link oder Code einfügen, wenn man ihn nicht antippen kann (z. B. am PC aus einer Nachricht).
 * Ein Link mit `#/raum/…` geht zum Tisch über das Internet, alles andere ist eine QR-Einladung.
 */
function einladungBlatt(app) {
    const feld = h("textarea", { id: "einladung-text", rows: 4, "aria-label": "Link oder Code der Einladung", placeholder: "Link oder Code hier einfügen" });
    const oeffnen = () => {
        const text = feld.value.trim();
        if (!text) {
            feld.focus();
            return;
        }
        const raum = /#\/raum\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?/.exec(text);
        app.zeigeBlatt(null);
        if (raum)
            app.geheZu(`/raum/${raum[1]}/${raum[2]}${raum[3] ? `/${raum[3]}` : ""}`);
        else {
            // Spec 021 G: Code und Fingerabdruck aus dem Einladungs-Link; ein reiner Code hat keinen (dann „veraltet“).
            const fp = fingerabdruckAusText(text);
            app.geheZu(`/beitreten/${encodeURIComponent(codeAusText(text))}${fp ? `/${fp}` : ""}`);
        }
    };
    return h("div", { class: "gruppe" }, h("h2", {}, "Einladung öffnen"), h("p", { class: "leise", style: "margin: 0" }, "Hast du einen Link oder Code bekommen? Hier einfügen. Antippen geht auch, dann öffnet sich der Tisch von selbst."), feld, h("button", { class: "knopf haupt", "data-fokus": "einladung-los", onclick: oeffnen }, "Öffnen"), h("button", { class: "knopf text", onclick: () => app.zeigeBlatt(null) }, "Abbrechen"));
}
/** Läuft ein Tisch am Handy (oder hat dieses Gerät einen eröffnet), ist „Zurück an den Tisch“ die Hauptaktion. */
function tischRueckweg(app) {
    const t = tisch();
    // Der eigene Tisch läuft noch (z. B. über „Zur Startseite“ im Tisch-Menü hierher gekommen).
    if (t?.gastgeber) {
        return { text: "Dein Tisch läuft noch.",
            knopf: h("a", { class: "knopf haupt", href: t.gastgeber.spiel ? "#/tisch" : `#/runde/${t.rundeId}/am-handy`, "data-fokus": "zum-tisch" }, "Zurück an den Tisch") };
    }
    if (t?.client?.sicht)
        return { text: "Du sitzt an einem Tisch.", knopf: h("a", { class: "knopf haupt", href: "#/tisch", "data-fokus": "zum-tisch" }, "Zurück an den Tisch") };
    const g = gespeicherterTisch();
    if (!t && g) {
        return { text: "Du hast einen Tisch eröffnet, der noch läuft.",
            knopf: h("button", { class: "knopf haupt", "data-fokus": "tisch-fortsetzen", onclick: async () => { await fortsetzen(app); app.geheZu(`/runde/${g.rundeId}/am-handy`); } }, "Zurück an den Tisch") };
    }
    // Spec 012: Mitspieler nach Neuladen. Der letzte Stand bleibt sichtbar, bis der Gastgeber ihn zurückholt.
    const stand = letzterStand();
    if (!t && stand) {
        return { text: `Zurück an den Tisch bei ${stand.tisch.gastgeberName}?`,
            knopf: h("button", { class: "knopf haupt", "data-fokus": "tisch-zurueck", onclick: () => { fortsetzenAlsMitspieler(app); app.geheZu("/tisch"); } }, "Zurück an den Tisch") };
    }
    return null;
}
//# sourceMappingURL=start.js.map