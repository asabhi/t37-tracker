# T37 tiger tracker (temporary project)

Needs Node.js 18+ (no npm install required).

    node server.js
    # open http://localhost:8080   (other devices on your Wi-Fi: the http://<your-ip>:8080 line printed at start)

Options: `PORT=3000 node server.js`, `HOST=127.0.0.1 node server.js` (this machine only).

## Updating
- Sightings/path: edit `data/sightings.json` (append to "sightings"). The page re-reads it every 60 s, no restart.
- When captured: set "status": "captured" and fill "capture" (same fields as a sighting: time, place, lat, lng).
- News panel: live Google News RSS (cached 5 min). Change the search with NEWS_QUERY="...".
- Coordinates are approximate placements from place names in news reports, not official GPS.
- Windows: allow Node through the firewall prompt if you want phones on your LAN to open it.
