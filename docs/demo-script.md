# Demo recording script

A 60–90 second screen recording for the README. Every step uses the seeded demo data.

## Setup

1. `npm run demo:reset`, so the numbers and lists look the same on every take.
2. Browser window at 1440 × 900, light mode, language German (switch in the sidebar), zoom 100 %.
3. Log in as `demo@erechnung.dev` / `demo1234` before you start recording.
4. Keep `.tools/xrechnung-testsuite/instances/standard/01.01a-INVOICE_ubl.xml` ready in a file
   explorer window for the upload step.

## Takes

| # | Action | What the viewer should notice |
|---|--------|-------------------------------|
| 1 | Overview → **Neue Rechnung** | The editor opens empty |
| 2 | Choose the customer "Gesamtschule Am Wiesengrund" | The Leitweg-ID fills in as the buyer reference |
| 3 | Type a line: "Beratung", 8 Std., 95,00 € | Totals update while typing; "Entwurf gespeichert" appears |
| 4 | **Festschreiben** and confirm | The invoice gets its number; the seal shows "Wird geprüft" |
| 5 | Wait on the detail page | The seal turns to "Gültig" when the validator result arrives |
| 6 | **Herunterladen** next to ZUGFeRD-PDF | The PDF downloads |
| 7 | **Rechnungseingang** → drop the test-suite XML | The upload is listed and processed |
| 8 | Open it, switch between **Lesbare Ansicht** and **XML-Rohdaten** | Raw XML becomes a readable invoice |
| 9 | **Datei prüfen** → drop a broken file (e.g. delete the buyer reference from a copy) | The error in plain language, with the affected field |

## Export

- Record with OBS or ShareX at 30 fps, then convert:
  `ffmpeg -i demo.mp4 -vf "fps=12,scale=1200:-1:flags=lanczos" -loop 0 docs/demo.gif`
- Keep the GIF under 10 MB; shorten pauses rather than lowering the resolution.
- Reference it at the top of `README.md` in place of the screenshot.
