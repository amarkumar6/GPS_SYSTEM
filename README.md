# GPS System - Live Location Tracker

Mobile-first live location tracker using the browser Geolocation API, Leaflet maps, and a Node.js/Express backend.

The app has two main roles:

- **User**: shares live GPS location from a phone or browser.
- **Evaluator/Admin**: watches all active users update live on a map.

## Features

- Mobile-friendly user tracking page.
- Live evaluator dashboard with map markers.
- Server-Sent Events for realtime dashboard updates.
- Local JSON persistence in `data/locations.json`.
- Optional Firebase Realtime Database sync.
- Optional HTTPS support for mobile geolocation.

## Run Locally

Install dependencies:

```bash
npm install
```

Start the server:

```bash
npm start
```

Open these routes:

- Role selection: `http://localhost:3000`
- User tracker: `http://localhost:3000/user`
- Evaluator dashboard: `http://localhost:3000/evaluator`
- Admin dashboard alias: `http://localhost:3000/admin`

Default evaluator password:

```text
123456
```

Set your own password before starting:

```bash
EVALUATOR_PASSWORD=your-strong-password npm start
```

## Open On Phone

Your phone and computer must be connected to the same Wi-Fi or hotspot.

1. Start the server on the computer:

   ```bash
   npm start
   ```

2. Find the computer IPv4 address:

   ```powershell
   ipconfig
   ```

3. On the phone browser, open:

   ```text
   http://YOUR_COMPUTER_IP:3000
   ```

Example:

```text
http://10.109.202.54:3000
```

Do not use `10.0.2.2` on a physical phone. That address is usually for an Android emulator.

If the page does not open:

- Confirm the server is still running.
- Confirm phone and computer are on the same network.
- Allow Node.js through Windows Firewall for private networks.
- Try opening `http://localhost:3000` on the computer first.

## Mobile Geolocation Note

Geolocation is allowed on `localhost` during development. On real Android phones or public domains, browsers usually require HTTPS before allowing GPS access.

## HTTPS

Provide a certificate and key when starting the server:

```bash
SSL_KEY_PATH=./certs/key.pem SSL_CERT_PATH=./certs/cert.pem npm start
```

On Windows PowerShell:

```powershell
$env:SSL_KEY_PATH="./certs/key.pem"
$env:SSL_CERT_PATH="./certs/cert.pem"
npm start
```

## Realtime Flow

- The `/user` role asks for permission only after the user taps **Start live tracking**.
- `navigator.geolocation.watchPosition()` streams live GPS updates.
- Each update is posted to `POST /api/location`.
- The backend stores the latest location per user in `data/locations.json`.
- If `FIREBASE_DATABASE_URL` is set, the backend also mirrors each update to Firebase Realtime Database at `/locations/{userId}`.
- The `/evaluator` dashboard requires login, then subscribes to `GET /api/locations/stream` with Server-Sent Events and updates all map markers live.

## Firebase Realtime Database

Create a Firebase Realtime Database, then start the app with:

```bash
FIREBASE_DATABASE_URL=https://your-project-default-rtdb.firebaseio.com npm start
```

If your database rules require an auth token, include:

```bash
FIREBASE_AUTH_TOKEN=your_database_secret_or_token
```

## Production Notes

- Put the app behind HTTPS, for example Nginx, Caddy, Render, Fly.io, or Firebase Hosting.
- Use Firebase as the primary source of truth for multi-instance deployments.
- Change `EVALUATOR_PASSWORD` before exposing the evaluator dashboard publicly.
