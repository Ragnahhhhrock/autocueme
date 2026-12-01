# Autocue design system

Mobile first. Design for a 360px wide phone held upright, then enlarge. A teleprompter is read from arm's length in a dim room, so everything is dark, large and high contrast.

Tokens live in `tokens.json` (source of truth) and `tokens.css` (CSS custom properties). Components live in `css/styles.css`.

## Principles
- **Phone first.** Base styles are the phone layout. `min-width` media queries (640px, 960px) only add room, never remove features.
- **Stage dark.** Ink ground, bright text, one warm accent. No light theme: a bright screen washes out the face on camera.
- **One cue colour.** Cue yellow marks the one thing to do next: the primary button and the reading line. One primary button per view.
- **Big targets.** 48px minimum touch target. Controls sit in the bottom thumb zone while the prompter is running.

## Colour
| Token | Hex | Use |
|---|---|---|
| ink | `#0B0E14` | Page ground; text on cue |
| surface | `#141925` | Cards, panels |
| surface-2 | `#1C2333` | Inputs, raised controls |
| line | `#3A4668` | 2px outline on interactive elements |
| text | `#F4F6FB` | Body, headings |
| muted | `#A8B2C8` | Secondary text |
| cue | `#FFC93C` | Primary action, reading line |
| rec | `#FF4D5E` | Stop and recording states |

All text pairs are 4.5:1 or better (see `contrast` in `tokens.json`). State is never colour only: Stop also changes its label and icon.

## Type
System sans stack, no font downloads. Weights 400, 500, 700, 800. Display 40px (64px wide), title 28 (36), lead 20 (22), body 17, small 14, label 13 in caps with +0.08em tracking. The prompter text defaults to 40px, range 20 to 96px, line height 1.35.

## Shape and depth
2px outline on everything interactive. Radii 12 / 20 / 28; buttons and chips are pills. Depth is a hard bottom-right offset shadow (`shadow-hard-sm`, `-md`), never blurred. Pressing a button moves it 2px toward its shadow.

## Spacing
4 / 8 / 16 / 24 / 40 / 64. Minimum side gutter 16px.

## Components
- **Button**: `.btn` (secondary), `.btn--primary` (cue), `.btn--rec` (stop). Pill, 48px high.
- **Field**: `.field` label + control; `textarea` and `input[type=range]` styled on `surface-2`.
- **Toggle chip**: `.chip` with `aria-pressed`.
- **Card**: `.card` on `surface` with outline and hard shadow.
- **Prompter**: full-screen `.prompter` with reading line, scrolling script, thumb-zone control bar.
- **Badge pill**: the "Part of 30 Products 30 Days" snippet, pasted as supplied (dark variant). Never recoloured or redrawn.

## Motion
Only the scrolling script and the 2px button press. `prefers-reduced-motion` removes the press and the countdown animation; the script still scrolls because that is the product.

## Imagery and metadata
- `assets/og.png` 1200x630 (Open Graph), `assets/twitter-card.png` 1200x600 (Twitter summary_large_image). Built from the tokens: ink ground, cue yellow reading line, sentence case.
- `assets/favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`.
