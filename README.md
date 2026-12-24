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

Vor dem Spieltag einmal mit Internet öffnen und unter „Karte vorbereiten“ das Gelände speichern.

## Gut zu wissen

- Das Display muss an bleiben. Der Taschenmodus macht es schwarz und sendet weiter.
- Positionen gehen Ende-zu-Ende-verschlüsselt über zwei kostenlose öffentliche MQTT-Relays (EMQX, HiveMQ). Diese sind Testdienste ohne Garantie. Betreiber sehen keine Inhalte, aber IP-Adressen und dass gesendet wird. Ein eigenes Relay lässt sich unter „Karte und Feldplan“ eintragen, z. B. ein kostenloser HiveMQ-Cloud-Tarif: `wss://name:passwort@adresse:8884/mqtt`.
- Wer den Teamcode hat, sieht das Team. Pro Spiel ein neues Spiel erstellen.
- Mesh-Linien zeigen, wer live und in der Nähe ist. Sie sind keine Funkverbindungen.
- Die Minimap (runder Knopf rechts) zeigt das Team in Blickrichtung. Mit den Pfeiltasten wechselst du, wen du verfolgst.
- Ziele zum Einnehmen: Menü, „Ziele und Seiten“. Blau und Gelb treten an, gezählt wird die Haltezeit. Gegner lädst du über „Mitspieler einladen“, „Gegner“ ein.
- Das 3D-Hologramm nutzt Höhendaten der freien „Terrain Tiles“ (AWS Open Data; u. a. Copernicus EU-DEM, USGS). Sie werden mit dem Gelände offline gespeichert.
- Kartendaten: © OpenStreetMap-Mitwirkende, ODbL.

## Entwickeln

`npm install`, `npm start` (http://localhost:8080), `npm test`, `npm run e2e` (braucht Playwright). Nach jeder Änderung `VERSION` in `app/sw.js` erhöhen.
