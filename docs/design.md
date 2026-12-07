# Oluso UI design

Inspired by the *feel* of theguildio.com (clean, light "paper" background, dark ink, a monospace font for numbers and labels, numbered cards, one bright accent plus green for money), with Oluso's own light-blue identity. We don't copy their layout, copy text or assets.

## Tokens
```css
:root {
  --paper:      #f7f9fd;  /* page background, cool near-white */
  --paper-dim:  #eef3fa;  /* sections, input fills */
  --card:       #ffffff;
  --line:       #e3e9f2;  /* 1px borders */
  --ink:        #0f1726;  /* headings */
  --ink-70:     rgba(15,23,38,.72); /* body */
  --ink-50:     rgba(15,23,38,.55); /* captions */

  --sky:        #38bdf8;  /* accent: buttons, highlights */
  --sky-deep:   #0369a1;  /* accent text on white (AA contrast) */
  --sky-tint:   #e6f6fe;  /* pills, selected rows */
  --sky-glow:   rgba(56,189,248,.45); /* pulse on "live" dots */

  --money:      #00a676;  /* naira received, success */
  --money-tint: #e3f7f0;
  --late:       #e08a00;  /* late payer, warnings */
  --late-tint:  #fff4e0;

  --radius:     14px;     /* cards */
  --radius-sm:  8px;      /* inputs, pills */
  --shadow:     0 1px 2px rgba(15,23,38,.04), 0 8px 24px rgba(15,23,38,.06);
}
```

## Type
- **IBM Plex Sans** (400/500/600) for everything readable.
- **JetBrains Mono** for amounts (₦15,000), addresses, block numbers, round labels ("ROUND 02"), and small caps captions (letter-spacing .08em, uppercase, 11–12px).
- Headings tight: letter-spacing -0.025em.

## Patterns
- Numbered steps and cards: `01`, `02`, `03` in mono, sky-deep.
- Balance or pot card: big mono number, a caption above, a primary button below (like a banking card).
- Pills for status: Paid (money), Late (late), Waiting (paper-dim), Your turn (sky).
- A "live" dot with a soft sky pulse for the current round.
- A subtle grid-paper background in hero areas: 1px lines in `--line` at 24px.
- Buttons: primary = sky fill, ink text, radius 10px. Secondary = white with a 1px line.
- Mobile first: 360×640 minimum (MiniPay requirement).
