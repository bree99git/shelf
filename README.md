# Shelf

A personal remote for your Spotify audiobooks, styled after the Nothing UI.
Spotify does all the streaming; Shelf only reads your library and sends play / pause / seek / speaker commands.
Nothing is downloaded.

## What's in here

| File | What it is |
| --- | --- |
| `index.html` | The page, plus the iPhone home-screen settings |
| `app.js` | Everything the app does: Spotify sign-in, library, progress, playback, sample mode |
| `styles.css` | The look |
| `manifest.webmanifest`, `icons/` | Home-screen name and icon |

No server and no secrets: sign-in uses Spotify's PKCE flow, and your Client ID and sign-in stay on your phone.

## Setting it up (about 10 minutes)

1. **Host the folder somewhere with HTTPS** (e.g. GitHub Pages). Spotify only accepts `https://` addresses, apart from `http://127.0.0.1` for testing on this Mac.
2. **Create a Spotify app** at <https://developer.spotify.com/dashboard> → *Create app*.
   - Name: anything (e.g. *Shelf*). Description: anything.
   - Redirect URI: the exact address Shelf shows on its setup screen, e.g. `https://<you>.github.io/shelf/` (trailing slash included).
   - Tick **Web API**, agree to the terms, save.
   - Spotify requires the account that owns the app to have Premium.
3. **On your iPhone**, open the Shelf address in Safari → Share → **Add to Home Screen**.
4. Open Shelf from the home screen, paste the app's **Client ID** (Settings on the dashboard), tap **Connect Spotify** and log in.

## Using it

- **Play** sends the book to the Spotify app, starting where you left off. Keep the Spotify app installed and signed in. If nothing happens, open Spotify once so it wakes up, then press play again.
- **Speaker button** (left of the player controls) lists every Spotify Connect device Spotify can see, so you can move playback to a speaker.
- **Sleep timer**: 15 min, 30 min or end of chapter. Shelf has to stay open on screen for it to fire, because iOS freezes web apps in the background. For falling asleep, Spotify's own sleep timer is more reliable.
- **Speed**: Spotify doesn't let other apps change it. Set it in the Spotify app; it sticks.
- **Mark finished** (✓ on a book) is saved on your phone only.
- **Player look**: ••• menu → Nothing or Story tape. Story tape turns the player into an 80s cassette deck (piano keys, spinning reels, rolling counter, SLEEP slide switch). The choice is saved on your phone.

## Testing on this Mac

```bash
python3 -m http.server 5173 --bind 127.0.0.1 --directory audiobook-shelf
```

Open <http://127.0.0.1:5173/> and tap **Try with sample books**: a pretend library and player, no Spotify needed.

## After changing the code

Bump the `?v=` number on `styles.css` and `app.js` in `index.html` so the phone picks up the new files.
