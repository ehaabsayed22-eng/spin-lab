# The demo website

This is the full code of the [online demo](https://spin-lab-table-tennis.pages.dev). To run it on your computer:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in your browser. It has to be opened this way, because browsers block parts of it if you double-click the file.

| File or folder | What it is for |
|---|---|
| `index.html` | The home page |
| `simulator.html`, `analyzer.html`, `compare.html`, `physics.html` | The four tools |
| `scripts/` | The code. Each page has its own file, such as `simulator_page.js` |
| `scripts/physics_simulation.js` | The same physics as `simulation.py`, so it works without Python |
| `scripts/table_and_racket.js` | Draws the table, racket, ball and ball paths in 3D |
| `styles/` | How the pages look |
| `data/` | The two measured videos and their measurements |
| `pictures/` | Pictures used on the pages |
| `three_js/`, `fonts/` | The 3D library and the font, made by other people |
| `_headers` | Security settings for the website host |

The demo can't measure a new video. The main README explains why, and how to do it on your own computer.
