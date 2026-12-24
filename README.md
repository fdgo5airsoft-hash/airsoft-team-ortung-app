# Airsoft-Mesh

Web-App zur Team-Ortung auf dem Airsoft-Feld. Läuft auf iPhone, Android und Windows im Browser, ohne Store und ohne Entwicklerkonto.
Der Ordner `app/` ist die fertige App. Es gibt keinen Build-Schritt.

## Kostenlos online stellen

GPS, Kompass und Kamera funktionieren nur über **https**. Zwei Wege:

- **Netlify Drop:** https://app.netlify.com/drop öffnen und den Ordner `app` hineinziehen (kostenloses Konto nötig, damit die Seite dauerhaft bleibt).
- **GitHub Pages:** einmalig Settings → Pages → Source „GitHub Actions“ wählen. Danach veröffentlicht `.github/workflows/pages.yml` den Ordner `app/` bei jedem Push auf `main` unter https://fdgo5airsoft-hash.github.io/airsoft-team-ortung-app/

## Auf dem Handy

- iPhone: Link in Safari öffnen, Teilen → „Zum Home-Bildschirm“.
- Android: Link in Chrome öffnen, Menü → „App installieren“.
- Windows: Link in Edge oder Chrome öffnen, Installieren-Symbol in der Adressleiste.

Vor dem Spieltag einmal mit Internet öffnen und unter „Karte vorbereiten“ das Gelände speichern, am besten mit Luftbild.

## Bedienung

- **Lange auf die Karte drücken** öffnet das Rad: Gegner, Medic, Punkt, Linie, Fläche, Distanz, Sammeln, Koordinaten.
- **Oben:** zurück, Suche, Chat, Team, Marker, Einstellungen. **Unten:** zentrieren, Hilferuf, Hit, Karte, Display sperren.
- **Zentrieren:** 1. Tipp zu dir, 2. Tipp dreht die Karte in Blickrichtung, 3. Tipp zurück nach Norden.
- **Marker antippen** zeigt Koordinaten, Hinführen, Sichtlinie, Distanz, Bearbeiten und Löschen. Jeder im Team darf jeden Marker ändern.
- **Chat:** fertige Texte, `@Name`, Reaktionen und Antworten. Notizen und Briefing liegen daneben.

## Gut zu wissen

- Das Display muss an bleiben. Der Taschenmodus macht es schwarz und sendet weiter.
- Positionen gehen Ende-zu-Ende-verschlüsselt über zwei kostenlose öffentliche MQTT-Relays (EMQX, HiveMQ). Diese sind Testdienste ohne Garantie. Betreiber sehen keine Inhalte, aber IP-Adressen und dass gesendet wird. Ein eigenes Relay lässt sich unter „Karte“, „Offline-Karten“ eintragen, z. B. ein kostenloser HiveMQ-Cloud-Tarif: `wss://name:passwort@adresse:8884/mqtt`.
- Wer den Teamcode hat, sieht das Team. Pro Spiel ein neues Spiel erstellen.
- Mesh-Linien zeigen, wer live und in der Nähe ist. Sie sind keine Funkverbindungen.
- Es gibt keinen Server. Marker und Chat liegen auf den Handys im Spiel. Ohne Empfang wartet eine Nachricht auf deinem Handy, und wer später dazukommt, bekommt den Stand, sobald ein Mitspieler mit der App online ist.
- Die Sichtlinie rechnet nur mit der Geländeform, nicht mit Bäumen und Häusern.
- Die Minimap (Uhr-Symbol rechts) zeigt das Team in Blickrichtung. Mit den Pfeiltasten wechselst du, wen du verfolgst.
- Ziele zum Einnehmen: Marker, „Ziele“. Blau und Gelb treten an, gezählt wird die Haltezeit. Gegner lädst du über „Mitspieler einladen“, „Gegner“ ein.
- Das 3D-Hologramm nutzt Höhendaten der freien „Terrain Tiles“ (AWS Open Data; u. a. Copernicus EU-DEM, USGS). Sie werden mit dem Gelände offline gespeichert.

## Karten und Quellen

- Straßenkarte und Geländedaten: © OpenStreetMap-Mitwirkende, ODbL.
- Luftbilder: offene Daten der Landesvermessungen, live von deren Diensten. Außerhalb der Abdeckung erscheint die Straßenkarte. Schleswig-Holstein und Bremen fehlen.
  - CC BY 4.0: © GeoBasis-DE/LGLN (Niedersachsen), © Bayerische Vermessungsverwaltung, © GeoBasis-DE/MV
  - Datenlizenz Deutschland Namensnennung 2.0 (www.govdata.de/dl-de/by-2-0): © FHH, LGV (Hamburg), © LVGL Saarland, © LGL-BW, © GeoSN (Sachsen), © GDI-Th (Thüringen), © GeoBasis-DE/LGB (Brandenburg, Berlin), © GeoBasis-DE/LVermGeoRP
  - Weitere: © Geobasis NRW, © HVBG (Hessen), © GeoBasis-DE/LVermGeo LSA (Sachsen-Anhalt)
- Bild der Demo (`app/img/demo.jpg`): © GeoBasis-DE/LGLN, CC BY 4.0, zugeschnitten.
- Umrisse der Länder: vereinfacht nach dem Editor Layer Index von OpenStreetMap.
- Schrift: JetBrains Mono, SIL Open Font License 1.1 (`app/vendor/mono-LICENSE.txt`).

## Entwickeln

`npm install`, `npm start` (http://localhost:8080), `npm test`, `npm run e2e`, `npm run match`, `npm run look` (brauchen Playwright). Nach jeder Änderung `VERSION` in `app/sw.js` erhöhen.
