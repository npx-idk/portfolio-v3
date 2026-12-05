# Mascot stickers (WhatsApp)

21 feelings of the square-with-eyes mascot, made from `components/mascot/Mascot.tsx`.

| Folder | What | WhatsApp limit |
|---|---|---|
| `animated/` | 512×512 animated WebP, 10 fps loops of 1.2–3 s | ≤ 500 KB each |
| `static/` | 512×512 still WebP | ≤ 100 KB each |
| `png/` | 512×512 still PNG (for apps and WhatsApp's own sticker maker) | — |
| `tray.png` | 96×96 pack icon | ≤ 50 KB |
| `preview.png` | all stickers on one sheet | — |

Order: 01 idle · 02 happy · 03 laughing · 04 love · 05 wink · 06 proud · 07 surprised · 08 cool · 09 thinking · 10 talking · 11 listening · 12 side-eye · 13 puzzled · 14 nervous · 15 blush · 16 bored · 17 sad · 18 crying · 19 angry · 20 sleepy · 21 dead

## Adding them to WhatsApp

- **Quickest (still stickers):** WhatsApp Web or Desktop → open a chat → emoji/sticker button → Stickers → **Create** → pick a file from `png/`. Send it, then long-press / right-click it → add to favourites so it shows up on your phone.
- **Animated pack on your phone:** copy `animated/` (and `tray.png`) to the phone and import them in a sticker-pack app such as *Sticker Maker*; it bundles them into a pack and adds it to WhatsApp. A pack holds 3–30 stickers, and a pack is either all animated or all still.
