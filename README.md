# Ciaramella website

Serve the repository over HTTPS or localhost. No build step is needed.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the site](http://127.0.0.1:8000/) or [the Playground](http://127.0.0.1:8000/webide.html).
Run `npm test` with Node.js 18 or later to check the examples, plots and graph layouts.

## Playground

On phones, switch between Code, Graph and Plot. Open Controls to change the audio
input or adjust the knobs. Pinch to zoom. Touch the plot to read a value.

The browser remembers open files, block settings and cursor positions locally.
Each file keeps its own undo history until you close it or reload.

**Share** packs the active source, local includes, settings, loop and plot into
a link. Local audio stays on your device. Edits to a shared project stay in
that browser tab. Copy a new link to share them.

Edit while playing. Each valid edit fades in over the same loop. On a compile
error the last working version keeps playing. Click the error to jump to its line.
Switching between a generator and an effect stops playback.

Press Play and open **Spectrum** or **Waveform** to compare the block's input
and output. **Bypass** lets you hear the input while both traces keep running.
Generators also have a preview with playback stopped.

**Compiler** sets the entry block, controls, initial input values, include paths
and optimizations. The editor underlines the entry block and colors its audio
inputs orange and controls blue.

**Export** keeps bindings and headers separate for each target.
**Download all** creates a ZIP with the active source, its local includes and
the generated files under `build/<target>/`. Use **Copy command** to rebuild
from the extracted folder with the same options and knob values.

Drag a knob up or down, holding Shift for finer adjustment. Click the value
to type a number. Double-click or double-tap the knob to reset it.
Use ▶ beside a control to animate it.

Zoom a plot with Ctrl + wheel or the zoom buttons. Drag to pan.
Double-click to resume automatic scaling. In Frequency, switch between
magnitude, phase and group delay without losing the selected band.
**Hold** keeps a dashed reference in Frequency, Impulse, Spectrum and live
Waveform. Press it again to clear it. Frequency holds all three curves together.
In Spectrum, toggle **Log** to spread out the low frequencies.
The linear view includes DC.

Signal plots use [canvasPlot.js](https://github.com/sdangelo/canvasPlot.js) by Stefano D’Angelo.

## Keyboard

Tab and Shift+Tab indent and outdent the current line or selection.
Press Esc then Tab to leave the editor. Ctrl+/ toggles line comments.
In the Playground, F2 renames the active file and Ctrl+S downloads its source.
Use Cmd on macOS.

## Signal graph

Open [Three RC stages](http://127.0.0.1:8000/webide.html#example=rc_lowpass3).
In **Flat**, click `pow` in the source and choose **Show all**. Switch to
**Optimized** to see the three calls share one calculation.

Select an expression to highlight its nodes. Hover over a node to see its
source, or click to keep it highlighted. Included files open read-only.
Use the arrow above the code to return to the original file.

Click a block to open it in place. Click its title to fold it back up.
Choose **then** or **else** to inspect a branch. Click a node to highlight its
connections. Double-click or double-tap it to trace its inputs. Drag to pan.
Zoom with Ctrl + wheel or the zoom buttons.

**Blocks** preserves the call hierarchy. **Flat** expands calls.
**Pre-optimization** shows how the compiler initializes state (**Init**) and
computes each sample (**Process**). **Optimized** shows the result of the selected passes.

## Embed a runnable block

```html
<script type="module" src="/js/ciaramella-example.js"></script>

<ciaramella-example entry="lowpass" controls="a" values="a=0.1"
                    ranges="a=0.001:1:0.001" input="drums" plot="frequency">
y = lowpass(x, a) {
    y = a * x + (1 - a) * delay1(y)
    @y = 0
}
</ciaramella-example>
```

Escape angle brackets in HTML, e.g. `include &lt;filters.crm&gt;`. For a built-in
example use `<ciaramella-example example="saw"></ciaramella-example>`.

| Attribute | Meaning |
| --- | --- |
| `entry` | Block to run |
| `controls` | Comma-separated control names |
| `values` | Initial settings, e.g. `fc=800,q=1` |
| `ranges` | `min:max:step[:unit[:log]]`, e.g. `fc=30:12000:1:Hz:log,gate=0:1:1`. Use a positive minimum for log scales and `0:1:1` for switches. |
| `input` | [Loop ID](js/loops.js), e.g. `sky-guide`, `guitar-di` or `drums` (default) |
| `plot` | frequency, impulse, waveform, spectrum, tone, level, burst, samples, step, transfer (Input/Output for memoryless blocks), envelope, graph or code |
| `response` | Initial curve in Frequency. Choose `magnitude` (default), `phase` or `groupDelay` |
| `hide` | Space-separated parts to omit, e.g. `audio link` or `plot` |

The [music credits](music.html) list the source and terms for each loop.

The component loads its assets relative to the module. To self-host it, copy
`js/`, `assets/audio/`, `assets/fonts/`, `css/example.css` and `css/diagram.css` together.
Include the Playground page and styles or set `hide="link"`. Cross-origin
hosting needs CORS for these files. The compiler uses dynamic JavaScript and
the preview uses blob URLs for the analysis worker and audio worklet.

Several knobs can run together, even with audio off. Drag a knob to take over.

Only one example plays at a time. The test signal menu runs measurements
at 48 kHz. Live plots use the playback sample rate.

## Sync Zampogna

```sh
npm run sync -- ../Zampogna
npm test
```

Use a clean checkout. On a release tag, sync copies its browser bundle.
For development, run `npm ci` in Zampogna first. Sync builds the compiler
in memory and writes only to this site's `js/vendor/`. The snapshot includes
the example sources, block presets from Zampogna's `examples/index.js` and
the commit ID. Knob ranges, tracks and views live in [js/catalog.js](js/catalog.js).

Use `npm run sync -- --preview` to try uncommitted examples with the current browser compiler.
Run the regular sync after committing them to restore links to the source revision.

## Link previews

Share a gallery example at `/examples/buchla/`. Older links such as
`/examples.html#buchla` open the same demo but share the gallery preview.

Run `npm run previews` after changing the gallery, its graphs or the page descriptions
in [scripts/previews.js](scripts/previews.js). It uses Chromium (`CHROME` overrides
the executable) to render the images. Publish `examples/` and `assets/previews/`
alongside the main pages.
