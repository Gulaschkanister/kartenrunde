/**
 * Alle festgelegten Ereignistypen (Stufe 0 und Stufe 1). Der Test `ereigniskatalog` gleicht diese Liste mit
 * `daten/ereignisse.md` und `daten/beispiele/` ab.
 */
export const EREIGNIS_TYPEN = [
    "rundeAngelegt",
    "rundeUmbenannt",
    "rundeEntfernt",
    "spielerAngelegt",
    "spielerUmbenannt",
    "spielerAusgeblendet",
    "profilGespeichert",
    "profileZusammengefuehrt",
    "zusammenfuehrungAufgehoben",
    // Spec 047: Abend und Partie
    "abendBegonnen",
    "abendAbgeschlossen",
    "abendWiederaufgenommen",
    "abendVerworfen",
    "partieBegonnen",
    "partieAbgeschlossen",
    "partieWiederaufgenommen",
    "partieVerworfen",
    "partieUebernommen",
    "plaetzeGeaendert",
    "profilGeaendert",
    "spielEingetragen",
    "spielKorrigiert",
    "spielVerworfen",
    "spielNeuGegeben",
    // Stufe 1: Spielengine (Spec 008)
    "kartenGegeben",
    "vorbehalt",
    "karteGespielt",
    "angesagt",
    "stichGewonnen",
    "spielBeendet",
    "spielOffengelegt",
    // Spec 014: Armut
    "armutAntwort",
    "armutGetauscht",
    // Spec 012: Wiederverbinden
    "spielerGetrennt",
    "spielerZurueck",
    "geraetGewechselt",
    "platzUebernommen",
    "gastgeberGewechselt",
    "entscheidung",
    // Spec 013: Notfall-KI
    "kiUebernimmt",
    "kiGibtAb",
    // Spec 039: KI-Stärken und Üben
    "kiStaerkeGeaendert",
    // Spec 026: Wizard als Schreiber
    "wizardAngesagt",
    "wizardRunde",
    "wizardRundeKorrigiert",
];
const vollstaendig = true;
void vollstaendig;
export function istBekannterTyp(typ) {
    return EREIGNIS_TYPEN.includes(typ);
}
//# sourceMappingURL=katalog.js.map