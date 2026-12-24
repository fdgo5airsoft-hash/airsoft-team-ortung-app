# Airsoft-Mesh: Kurzdesign (22.12.2026)

**Zweck:** Mitspieler auf dem Feld ohne ständiges Funken finden.
**Rahmen:** kostenlos, kein Apple-Entwicklerkonto, iPhone + Android + Windows, meist Handyempfang.

**Ansätze:** (1) Web-App über Mobilfunk: *gewählt*, kostenlos, läuft überall, Display muss an bleiben.
(2) LoRa-Module: ohne Empfang nutzbar, aber ca. 30–40 € pro Spieler. (3) Bluetooth direkt: auf dem iPhone in Web-Apps nicht möglich.

**Aufbau**
- `geo.js` Projektion, Entfernung, Einpassung des Feldplans, Mesh-Linien
- `crypto.js` Teamcode (80 Bit) → AES-GCM-Schlüssel + anonymer Kanalname (HKDF)
- `net.js` Übertragung über MQTT/WSS, zwei öffentliche Relays parallel. `sim.js` hat dieselbe Schnittstelle; ein LoRa-Modul käme als dritte dazu.
- `team.js` Zustand aller Spieler. Jedes Paket enthält den ganzen Zustand, verlorene Pakete schaden deshalb nicht.
- `osm.js` Geländedaten laden und in Flächen/Linien zerlegen
- `relief.js` Geländehöhen, `holo.js` drehbares 3D-Hologramm (WebGL2)
- `mini.js` runde Minimap in Blickrichtung mit Verfolgen eines Mitspielers
- `board.js` gemeinsame Tafel (Marker, Linien, Flächen, Chat, Reaktionen, Briefing). Je Eintrag gewinnt die höhere Version. Handys vergleichen 16 Prüfsummen und schicken nur, was dem anderen fehlt
- `panels.js` Fenster für Chat, Marker, Zeichnen, Messen und Suche. `marks.js` zeichnet die Zeichen
- `grid.js` MGRS-Koordinaten, `imagery.js` amtliche Luftbilder (WMS) und ihr Offline-Speicher
- `zones.js` Ziele zum Einnehmen. Kein Server: jedes Paket enthält alle Ziele, je Ziel gewinnt (Runde, Version), Gleichstand wird überall gleich entschieden
- `map.js` Canvas-Karte, `store.js` Offline-Speicher, `app.js` Oberfläche

**Entscheidungen**
- Linien verbinden nur Spieler, deren Position jünger als 15 s ist, und zeigen Nähe, nicht Funkwege.
- Es werden keine Nachrichten auf den Relays hinterlegt (kein „retain“).
- Karte: OpenStreetMap, dazu Luftbilder der Länder als offene Daten. Offline werden OSM-*Daten* über Overpass geladen (ODbL, erlaubt) und selbst gezeichnet, denn Massen-Downloads der OSM-Kacheln sind verboten. Kacheln nur beim Ansehen mit Netz.

- Chat und Marker brauchen keinen Server. Preis dafür: Wer sie noch nicht hat, bekommt sie nur, wenn jemand mit dem Stand online ist.
- Zwei Seiten teilen sich Code und Schlüssel. Die App verwirft Positionen der Gegenseite sofort, das ist Fairness, kein Schutz gegen eine manipulierte App.

**Nicht enthalten:** Ortung bei gesperrtem Display, Gegneranzeige, Konten, Fotos, Sprachnachrichten, Einzelchats.
