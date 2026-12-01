# Autocue design system (Direction C: Pop)

Mobile first. Design for a 360px wide phone held upright, then enlarge. Bold, bright and creator-native: cobalt blue, cue yellow, ink outlines and hard offset shadows.

Tokens live in `tokens.json` (source of truth) and `tokens.css` (CSS custom properties). Components live in `css/styles.css`. Fonts are self-hosted in `assets/fonts/` and declared in `css/fonts.css`.

## Principles
- **Phone first.** Base styles are the phone layout. `min-width` media queries (640px) only add room, never remove features.
- **Pop, not polite.** Big tight headlines, thick 2px ink outlines, hard shadows. Light page ground, one blue brand band at the top of the home page.
- **One cue colour.** Cue yellow marks the one thing to do next: the primary button and the reading band. One primary button per view.
- **Big targets.** 48px minimum touch target. Controls sit in the bottom thumb zone while the prompter is running.

## Colour
| Token | Hex | Use |
|---|---|---|
| ink | `#0F1033` | Text, outlines, hard shadows, text on cue |
| blue | `#2F3BFF` | Hero band, step 3 card, links, range sliders |
| cue | `#FFE14D` | Primary action, reading band, highlights |
| rec | `#D61F52` | Stop and recording states (white text) |
| page | `#F7F7FB` | Page ground, inputs |
| surface | `#FFFFFF` | Cards, panels, buttons |
| muted | `#55587F` | Secondary text |

All text pairs are 4.5:1 or better (see `contrast` in `tokens.json`). State is never colour only: Stop also changes its label and icon, pressed chips gain a tick.

## Type
Display and headings: Bricolage Grotesque (500 to 800). Body and UI: DM Sans (400 to 700). Both are variable latin subsets served from this site, no third-party font requests. Display 46px (88 wide), title 30 (40), lead 20 (22), body 17, small 14, label 13 in caps with +0.08em tracking. The prompter text defaults to 40px, range 20 to 96px, line height 1.35.

## Shape and depth
2px ink outline on everything interactive. Radii 14 / 20 / 28; buttons are 14px rounded rectangles, chips and nav pills are fully round. Depth is a hard bottom-right offset shadow in ink (`shadow-hard-sm`, `-md`), never blurred. Pressing a button moves it 2px toward its shadow.

## Spacing
4 / 8 / 16 / 24 / 40 / 64. Minimum side gutter 16px.

## Components
- **Button**: `.btn` (white), `.btn--primary` (cue), `.btn--rec` (stop), `.btn--blue`.
- **Field**: `.field` label + control; `textarea`, `select` and `input[type=range]` on `page`/`surface`.
- **Toggle chip**: `.chip` with `aria-pressed`.
- **Card**: `.card` on `surface` with outline and hard shadow. Step cards on the home page alternate cue, white and blue.
- **Prompter**: full-screen `.prompter` on the light page colour. The reading line is a cue-yellow band one text line tall (`--fs` x 1.35), sitting behind the ink script text, with a rec-coloured pointer. The camera shows faintly behind. Thumb-zone control bar at the bottom.
- **Badge pill**: the "Part of 30 Products 30 Days" snippet, pasted as supplied (dark variant). Never recoloured or redrawn.

## Motion
Only the scrolling script and the 2px button press. `prefers-reduced-motion` removes the press and the countdown animation; the script still scrolls because that is the product.

## Imagery and metadata
- `assets/og.png` 1200x630 (Open Graph), `assets/twitter-card.png` 1200x600 (Twitter summary_large_image). Blue ground, white and yellow Bricolage headline, phone with a yellow reading band.
- `assets/favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`: cue-yellow tile with three ink lines.
- `assets/autocue-explainer.mp4` and `assets/explainer-poster.jpg`: 32 s narrated explainer in the Pop look (blue and cue scenes, ink outlines, hard shadows, Bricolage and DM Sans).
