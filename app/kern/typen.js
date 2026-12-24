// Datenformat nach Spec 000. Ereignisse sind die einzige Wahrheit, alles andere wird berechnet.
/** Spec 047: Ereignistypen des Abends; sie tragen `abend`, aber weder `partie` noch `seq`. */
export const ABEND_TYPEN = new Set([
    "abendBegonnen", "abendAbgeschlossen", "abendWiederaufgenommen", "abendVerworfen",
]);
/** Ereignistypen, die zu einer Partie gehören und deshalb `abend`, `partie` und `seq` brauchen. */
export const PARTIE_TYPEN = new Set([
    "partieBegonnen", "partieAbgeschlossen", "partieWiederaufgenommen", "partieVerworfen", "partieUebernommen",
    "plaetzeGeaendert", "profilGeaendert",
    "spielEingetragen", "spielKorrigiert", "spielVerworfen", "spielNeuGegeben",
    "kartenGegeben", "vorbehalt", "karteGespielt", "angesagt", "stichGewonnen", "spielBeendet", "spielOffengelegt",
    "armutAntwort", "armutGetauscht",
    "spielerGetrennt", "spielerZurueck", "geraetGewechselt", "platzUebernommen", "gastgeberGewechselt", "entscheidung", "kiUebernimmt", "kiGibtAb", "kiStaerkeGeaendert",
    "wizardAngesagt", "wizardRunde", "wizardRundeKorrigiert",
]);
/** Aktuelle Schema-Version, die diese App schreibt und auswertet. */
export const SCHEMA_VERSION = 2;
/** Schlüssel eines Platzes in `punkte`. */
export function platzSchluessel(platz) {
    return platz.art === "mensch" ? platz.spielerId : `ki-${platz.platz}`;
}
//# sourceMappingURL=typen.js.map