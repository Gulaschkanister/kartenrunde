// Spec 050: Wann sich eine Runde nicht entfernen bzw. löschen lässt, und was die Rückfrage dann sagt. Reine Funktion (ohne DOM).
/**
 * Gesperrt, solange auf diesem Gerät ein Tisch der Runde läuft (Gastgeber, offener Tisch, gemerkter Stand als Gast) oder dieses
 * Gerät die laufende Partie schreibt. Ein offener Abend ohne laufende Partie sperrt nicht (Dulle-Runden mit nie abgeschlossenem Abend).
 */
export function entfernenSperre(tischLaeuft, offen, schreibtHier) {
    const partieHier = offen?.laufendePartieId !== undefined && schreibtHier;
    if (!tischLaeuft && !partieHier)
        return null;
    if (offen) {
        return {
            text: "Erst den Abend beenden, dann lässt sich die Runde entfernen.",
            knopf: "Zum Abend",
            ziel: offen.laufendePartieId ? `#/partie/${offen.laufendePartieId}` : `#/abend/${offen.abendId}`,
        };
    }
    // Nur ein Tisch ohne offenen Abend: Auf der Startseite steht „Zurück an den Tisch“.
    return { text: "Erst den Tisch schließen, dann lässt sich die Runde entfernen.", knopf: "Zur Startseite", ziel: "#/" };
}
//# sourceMappingURL=entfernenSperre.js.map