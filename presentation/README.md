# Carkaroo Interactive Web Presentation

A standalone, zero-dependency **Night Race** web presentation for **Team 12328** (Alexandria STEM School, Grade 12 Capstone 2026/2027), featuring a giant animated **Roo** driving along the poster agenda track between every slide.

## Open Locally

Open `presentation/index.html` directly in any modern browser, or serve it locally:

```bash
python -m http.server 8077 --directory presentation
```

Then visit `http://localhost:8077/`.

On Vercel deployments, the deck is also published at `/presentation/`.

## Keyboard Controls

| Key | Action |
|---|---|
| `Right` / `Space` / `Enter` | Next slide (triggers Roo track transition) |
| `Left` / `Backspace` | Previous slide |
| `F` | Toggle clean fullscreen mode (hides all HUD controls except the enlarged Carkaroo logo) |
| `Esc` | Exit fullscreen mode |
| `M` | Jump to the interactive Race Agenda Map |
| `R` | Replay race from the Start Grid |
| `B` | Toggle Roo transition speed (`NORMAL` / `TURBO`), or boop Roo on Slide 0 |
| `0`–`9` / `Home` / `End` | Jump directly to a checkpoint |
