# LUT Builder brand

<p align="center"><img src="png/social-github.png" width="640" height="320" alt="The LUT Builder logo on near-black: a circle cut into blue, green and orange bands beside the name, above the words Create diagnostic false-color exposure LUTs in your browser."></p>

The symbol is a lens cut into three exposure bands. Each band is wider than the last, as light builds from shadow to highlight. Blue is under, green is right and orange is over, the order false color usually runs.

Show the symbol beside the name. Use it alone only where the name does not fit, such as an avatar or a browser tab. In text, write "LUT Builder" with both capitals.

## Choose a file

| Use | File |
| --- | --- |
| README, website or document on a light background | [lockup-color.svg](svg/lockup-color.svg) or [PNG](png/lockup-color.png) |
| The same on a dark background | [lockup-reverse.svg](svg/lockup-reverse.svg) or [PNG](png/lockup-reverse.png) |
| Narrow or square spaces | [stacked-color.svg](svg/stacked-color.svg), [stacked-reverse.svg](svg/stacked-reverse.svg) |
| One color only | [lockup-black.svg](svg/lockup-black.svg), [lockup-white.svg](svg/lockup-white.svg), [stacked-black.svg](svg/stacked-black.svg), [stacked-white.svg](svg/stacked-white.svg) |
| Symbol alone, above 24 px | [color](svg/symbol-color.svg), [reverse](svg/symbol-reverse.svg), [black](svg/symbol-black.svg), [white](svg/symbol-white.svg) |
| Symbol alone, 24 px and smaller | [color](svg/symbol-small-color.svg), [reverse](svg/symbol-small-reverse.svg), [black](svg/symbol-small-black.svg), [white](svg/symbol-small-white.svg) |
| Name alone, when the symbol is already close by | [color](svg/wordmark-color.svg), [reverse](svg/wordmark-reverse.svg), [black](svg/wordmark-black.svg), [white](svg/wordmark-white.svg) |
| Avatar | [avatar.png](png/avatar.png), 1024 × 1024, safe to crop to a circle |
| GitHub social preview | [social-github.png](png/social-github.png), 1280 × 640 |
| Link preview for a website | [social.png](png/social.png), 1200 × 630 |
| Browser tab | [favicon.svg](icons/favicon.svg), which follows light and dark themes, and [favicon.ico](icons/favicon.ico) |
| Web app and home screen | [192 px](icons/icon-192.png), [512 px](icons/icon-512.png), [maskable](icons/icon-maskable-512.png), [Apple touch icon](icons/apple-touch-icon.png) |
| iOS app | [ios-1024.png](icons/ios-1024.png) |
| Android app | [foreground](icons/android-foreground.svg), [background](icons/android-background.svg), [monochrome](icons/android-monochrome.svg), each also as a 432 px PNG |

Every logo in `svg/` except the small symbol also has a transparent PNG in [png](png/). The small symbol has a wider blue band and clearer gaps, so the bands stay separate in a browser tab.

## Color

| Role | Light background | Dark background |
| --- | --- | --- |
| Shadow band | `#2F55D4` | `#7C9BFF` |
| Middle band | `#128A62` | `#3CCB97` |
| Highlight band | `#DB7A06` | `#FFB545` |
| Lettering | `#17191E` | `#F5F6F8` |
| Links | `#2F55D4` | `#8FAAFF` |

Icons, avatars and social images use the dark background colors on `#17191E`.

Orange on white is for shapes, not text. Keep red and purple out of the brand, because the app uses them for signal warnings. These colors belong to the logo. The app's own interface stays neutral so people can judge their exposure colors.

## Type

The name is drawn from Rubik SemiBold with slightly tighter spacing. The line on the social images is Rubik Medium. [Rubik](https://fonts.google.com/specimen/Rubik) uses the SIL Open Font License. All lettering here is saved as shapes, so nobody needs to install a font. The app's interface uses Roboto.

## Placement

- Leave clear space around the logo of at least half the height of the symbol.
- Keep the symbol beside the name at least 100 px wide, and the symbol alone at least 16 px.
- Keep the shapes, band order, colors and spacing as they are in the files. Do not rotate or mirror the symbol.
- On photos or busy backgrounds, use the black or white version.

## Change it

Edit the colors or symbol in [build.py](build.py), then run this from the repository root. It rewrites every file in `svg/`, `png/` and `icons/`, and copies the browser and home screen icons into `frontend/public/` and `frontend/manual/public/`. The app header draws the small symbol in [BrandSymbol.tsx](../frontend/src/BrandSymbol.tsx); if its shape or colors change, update that file and the `.brand-symbol` colors in `frontend/src/index.css`.

```sh
uv run brand/build.py
```

The lettering is stored in [paths.json](paths.json), written by [outline.py](explorations/outline.py). The options we looked at first are in [explorations](explorations/).
