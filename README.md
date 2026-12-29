<h1 align="center">Spin Lab</h1>

<p align="center">Measures a table tennis swing from a video, and shows how it makes the ball spin.</p>

<p align="center">
  <b><a href="https://spin-lab-table-tennis.pages.dev">Open the online demo</a></b>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <b><a href="#measure-your-own-video">Measure your own video</a></b>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <b><a href="#how-it-works">How it works</a></b>
</p>

---

Spin Lab has two parts. The **video analysis** finds the arm, racket and ball in an ordinary video and works out the speed, racket angle, timing and spin of every swing. The **simulation** works out what that swing does to the ball, from the hit to the bounce.

## Start here

| What you want | What to do | Time |
|---|---|---|
| See it working | Open the [online demo](https://spin-lab-table-tennis.pages.dev). Nothing to install. | 1 minute |
| Test the video analysis | [Install it](#measure-your-own-video), then run `draw_on_video.py` | The install, then about 1 minute |
| Test the physics | [Install it](#measure-your-own-video), then run `simulation.py` | A few seconds |

> The online demo shows two videos that are already measured. To measure a new one, run the Python code, because the models are too big for a free website.

## What is in this repo

| File or folder | What it does | Run it? |
|---|---|---|
| `draw_on_video.py` | Measures a video and saves a copy with the arm, racket, ball and numbers drawn on it | **Yes, start with this one** |
| `simulation.py` | The physics: the hit, the spin, the flight, the bounce and the net | Yes, it prints four shots and checks the physics |
| `video_analysis.py` | Finds the arm, racket and ball and measures every swing | You can. It prints the numbers but draws nothing |
| `swing_tips.py` | Turns the measurements into tips | No, `video_analysis.py` uses it |
| `requirements.txt` | The Python packages the code needs | No, it is a list for the install step |
| `V1_first_simulation/` | The first simulation | Yes, run `run_first_simulation.py` |
| `V2_demo_website_code/` | The code of the online demo | No, just [open the demo](https://spin-lab-table-tennis.pages.dev) |
| `sample_results/` | Pictures of what you should see when you run the code | No, just look at them |

## Measure your own video

You need [Python](https://www.python.org/downloads/) 3.11 or newer, about 3 GB of free memory and about 2 GB of disk space.

**1. Get the code.** Press the green **Code** button above, choose **Download ZIP** and unzip it.

**2. Open a terminal in that folder.** On a Mac, open Terminal, type `cd` and a space, drag the unzipped folder onto the window and press Enter. On Windows, open the folder, right-click and choose **Open in Terminal**.

**3. Install what it needs.** Run these one at a time. You only do this once.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

On Windows, the first line is `python -m venv .venv` and the second is `.venv\Scripts\activate`.

**4. Test it** with the forehand video that comes with the demo (from [Mixkit](https://mixkit.co/free-stock-video/adult-man-playing-table-tennis-17109/)):

```bash
python draw_on_video.py V2_demo_website_code/data/forehand/clip.mp4
```

You should see three swings, at about 1.1, 1.1 and 0.8 m/s, and then the tips. The online demo shows six swings for this video, because it was measured for the full 19 seconds and not just the first 10. The first run also downloads the three models (about 80 MB).

**5. Use your own video.** Change `my_swing.mp4` to where your video is. Add `left` at the end for a left-handed player.

```bash
python draw_on_video.py my_swing.mp4
```

It measures the first 10 seconds, which takes about a minute on a laptop.

**What you get**, in `results/<video name>/`:

- `overlay.mp4`, your video with the arm, racket, ball and numbers drawn on it
- `measurements.csv`, every measurement for every frame
- `result.json`, the swings and the tips

**Filming tips:** film from the side, level with the racket, in bright light, with the whole arm in the picture. Slow motion at 120 or 240 frames per second works best.

### In Spyder

1. Do steps 1 to 3 above, then also run `pip install spyder-kernels`.
2. In Spyder, open **Preferences**, then **Python interpreter**, and choose the Python inside the `.venv` folder.
3. Open `draw_on_video.py` and press Run. It asks where your video is and which hand you use. For the test video, type `V2_demo_website_code/data/forehand/clip.mp4` and `right`.

## How it works

1. Three ready-made models look at every frame. Two YOLO11 models find the body and the ball, and MobileSAM outlines the objects near the hand. (`video_analysis.py`)
2. The code throws away every outline with the wrong size, place or colour. The best one left is the racket. (`video_analysis.py`)
3. A racket blade is about 15.5 cm long, so it works as a ruler that turns pixels into metres. (`video_analysis.py`)
4. The physics turns the swing into ball speed and spin, then follows the ball until it lands. (`simulation.py`)

## Limits

- The spin is an estimate, because one camera can't see movement towards it.
- If a swing is too blurry, the tips say "Not sure".
- It was tested on a Mac, not on Windows.

**Spin Lab is for educational purposes only.** Please don't use the numbers for coaching, matches or injuries.

The backhand video in the demo is [by KNSU](https://www.youtube.com/watch?v=TtaA6Cusa7E) (CC BY, shortened).
