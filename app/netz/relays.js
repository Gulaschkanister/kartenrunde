// Spec 019 D: Die App legt ihre Vermittler (Nostr-Relays) selbst fest, statt sie Trystero zu überlassen.
// Gepflegt mit `DULLE_NOSTR=1 node werkzeuge/relays-pruefen.mjs` vor jeder Auslieferung. Nur wss://.
// Behutsam ändern: Geräte mit älterer App-Version finden sich nur über gemeinsame Einträge. Die ersten drei sind die, die
// Trystero bis Version 0.1.0-51340968c1 für Dulle gewählt hat (geprüft 2026-11-20: alle vermitteln). 2026-12-31: relay.aarpia.com
// und nostr.oxtr.dev vermitteln nicht mehr, ersetzt durch relay.layer.systems und relay.degmods.com (beide vermitteln). Ältere
// Geräte treffen sich weiter über die übrigen sechs.
export const RELAYS = [
    "wss://relay.hackshed.dev",
    "wss://nostr.rblb.it",
    "wss://relay.layer.systems",
    "wss://nos.lol",
    "wss://nostr.mom",
    "wss://relay.primal.net",
    "wss://relay.snort.social",
    "wss://relay.degmods.com",
];
//# sourceMappingURL=relays.js.map