# Guide

This guide is for a person, and for the AI that helps them. Do the parts in order. Parts 1 to 3 give you your own copy and your first video.

**If you are the AI:** give one step at a time and wait for the answer. Use the button names in this guide, because they are the names on the page. If the person sees something different, ask for a screenshot. Before you make anything public, or delete anything, ask the person.

## 1. Get your own copy

Pick one way. Way A needs no installs and gives you a link.

### Way A: your own link with GitHub Pages

1. Sign in to GitHub.
2. Open this repository and press **Fork**, then **Create fork**.
3. In your fork, open **Settings**, then **Pages**.
4. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
5. Set the branch to **main** and the folder to **/ (root)**, then press **Save**.
6. Wait. GitHub says that this can take up to 10 minutes.
7. Reload the **Pages** screen and open the link that it shows.

Anyone with that link can open your copy. On GitHub's free plan, your fork is public too.

### Way B: on your computer

1. On the repository page, press **Code**, then **Download ZIP**.
2. Unzip the file.
3. Open a terminal in the unzipped folder, where `index.html` is.
4. Type this and press Enter. On Windows, type `py` in place of `python3`.

```
python3 -m http.server 8000
```

5. Open `http://localhost:8000` in Chrome.

This needs Python. If your computer does not have it, use way A. A double-click on `index.html` does not work, because browsers block the code of a page that is opened that way.

### Way C: your own link with Cloudflare Pages

1. Download the ZIP and unzip it, as in way B.
2. Sign in to Cloudflare and open **Workers & Pages**.
3. Create an application and choose the option to drag and drop your files.
4. Type a project name. It becomes part of your link.
5. Drop in the unzipped folder, the one with `index.html` in it.
6. Press **Deploy**.

## 2. Make a first video

Use Chrome on a computer.

1. Open your copy. Six plain shirts hang on two rails.
2. Under **Upload your design**, press **Choose files**.
3. Pick `example-die-line.svg` from the `examples` folder. If you used way A, download that file from your fork first.
4. Look at the front, the back and the shirt colour that the page found.
5. Press **Add to the rail**.
6. Press **Make the video**. The page shows how much time is left. Keep the page open.
7. Press **Download MP4**.

On an iPad or iPhone, **Save to Photos** puts the video in your gallery.

## 3. Use your own design

A die line is a flat drawing of the shirt with the print on it. The page needs these things:

- The whole shirt, front and back, side by side. Do not crop it.
- A closed outline around each shirt.
- A plain background.

SVG gives the cleanest print. In Figma, select the frame and export it as SVG. You can also copy it as SVG and paste it on the page.

After the upload, check these:

- **The coloured frames.** Each one runs from neck to hem and side to side, without the sleeves. If an edge is off, drag it.
- **Front and Back.** If something there must not be printed, press it. Press the same spot to bring it back.
- **What gets printed.** This list shows for SVG files. If a seam line is printed, untick the lines.
- **Swap front and back.** Use this if the two sides are the wrong way round.

If you have only a print and no die line, press a shirt on the rail. Then press **Add artwork** under Front or Back. Use a PNG with a clear background.

## 4. Change the video

| You want | Go to |
|---|---|
| Another order | Shirts, then drag a shirt |
| Another colour, shape or a washed look | Press a shirt, then change it below the rail |
| A shirt that turns round | Press a shirt, then tick **This shirt turns round while it rests** |
| Only plain shirts | **Plain shirts in different colours** |
| Another size | Video, then **Size** |
| Backs on the top rail | Video, then **Top rail shows** |
| Your brand name on the wall | **Words behind the shirts** |
| Faster, slower, more swing | **Movement** |
| Your own hanger sound | **Sound** |
| Another wall colour | **Scene** |

**Times two** makes the picture twice as wide and twice as high. If a site refuses the file, make the video again at **Times one**.

Portrait post, Portrait 4:5 and Story are ready at once. Square and Landscape take longer the first time, because the browser works out how the cloth moves. A change under **Movement** does the same. Your browser keeps the result for next time.

## 5. Open with your own shirts

The page remembers your last rail in your own browser. To make it open with your shirts for everyone, change two things in your copy:

1. Put your prints in the `art` folder, as PNG, WebP or SVG files with a clear background.
2. Change the list in `js/shirts.js`.

```js
export const SHIRTS = [
  { name: 'Drop one', cut: 'drop', col: '#131313', front: 'logo.png', back: { file: 'back.png', size: 80, y: 6 } },
  { name: 'Drop one, washed', cut: 'boxy', col: '#5c5f3e', wash: 0.6, front: 'logo.png', flip: true },
];
```

The notes at the top of that file explain every setting. If the page still shows your old rail, press **Start again**.

Files in a public repository are public. Put a design there only when you are ready to show it.

## 6. Change the tool with your AI

There is nothing to build or install. The page is plain JavaScript modules. Change a file, reload the page and look.

| File | What it does |
|---|---|
| `index.html`, `style.css` | The page and how it looks |
| `js/app.js` | Every button and setting, the preview, the downloads |
| `js/shirts.js` | The shirts it opens with |
| `js/die-files.js`, `js/svgparts.js`, `js/dieline.js`, `js/die-panel.js` | Read a die line and take the prints off it |
| `js/garment.js` | Cuts the two shirt shapes |
| `js/cloth.js`, `js/sim.js` | Work out how the cloth moves |
| `js/motion.js` | How the hangers travel, and the video sizes |
| `js/mesh.js`, `js/cotton.js`, `js/fabric.js`, `js/render.js` | Draw the cotton, the light and the shadows |
| `js/hanger.js`, `js/stage.js` | The hangers, the rails and what is where |
| `tools/make-rests.mjs` | Works out both shirts at rest, after a change to the cut or the cloth |
| `js/sound.js` | Makes the hanger sound |
| `js/export.js`, `js/mp4.js`, `js/yuv.js` | Make the MP4 |
| `js/ready.js`, `js/tight.js`, `js/cloth-list.js`, `cloth/` | Cloth movements that are worked out already |

Good things to ask for: new colours in the plain shirt list, another video size, your own font as the default, another opening rail.

**Before you change the cloth:** the files in `cloth/` match the shapes and the movement as they are now. If you change `garment.js`, `cloth.js`, `sim.js` or the numbers in `STANDARD` in `motion.js`, do these three things:

1. Empty the `runs` list in `js/cloth-list.js`.
2. Change `VERSION` in `js/worker.js` to a new word.
3. If you changed `garment.js` or `cloth.js`, run `node tools/make-rests.mjs`. It writes `js/rests.js`, which holds both shirts at rest. It needs Node.js 18 or newer. The folds look a little different after this.

The page works out every movement by itself after that. It takes longer to start.

## 7. How it works

This part helps you, or your AI, build something like it.

1. **Cut.** Each shirt is cut from flat pattern pieces, a front, a back, two sleeves and a collar. The pieces are sewn into one mesh of triangles.
2. **Hang.** The shirt is put on a hanger and left to fall until it stops.
3. **Move.** The hanger slides, stops and rocks on its hook. A cloth solver works out where every point of the shirt goes, 60 times a second.
4. **Print.** The page finds the shirts on the die line, leaves out the outlines and seams, and keeps the print in place.
5. **Draw.** WebGL draws the cotton. The knit, seams and hems are drawn from numbers, with no photographs.
6. **Record.** The browser draws the video frame by frame, so a slow computer skips nothing. Then the page packs the frames and the sound into an MP4.

## 8. If something goes wrong

| You see | Do this |
|---|---|
| A page with no shirts, opened from a file | Use way A or way B. A double-click does not work. |
| "This browser cannot draw the shirts" | Open the page in Chrome on a computer. |
| "This browser cannot make an MP4 that Instagram takes" | Open the page in Chrome on a computer. If your copy is on a link, the link must start with `https`. |
| "I could not find a whole shirt" | Export the whole die line, with a closed outline and a plain background. |
| Lines from the drawing on the shirt | Untick them under **What gets printed**, or tick **Leave out drawn outlines, seams and folds**. |
| "This print could not be read" | Check that the file name in `js/shirts.js` matches the file in `art`, capital letters included. |
| GitHub shows "404" on your link | Wait 10 minutes and reload. Then check the branch and the folder in **Settings**, **Pages**. |
