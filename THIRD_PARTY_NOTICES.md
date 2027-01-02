# Third-Party Notices

Endless Road incorporates or adapts open-source software under the licenses below.
Runtime asset credits and additional library licenses are also shipped in
[public/CREDITS.txt](public/CREDITS.txt) and [public/THIRD-PARTY.txt](public/THIRD-PARTY.txt).

---

## Rallybench

Source: https://github.com/matthewthedude/rallybench

Ported / adapted MIT-licensed code in this repository:
- `src/realism-math.js` — deterministic IEEE-754 transcendental math ported from `src/physics/num.ts` (fdlibm coefficients, Sun Microsystems public-use algorithms).
- `src/realism-physics.js` — combined-slip tire force (`combinedTyreForce`), tread-depth hydroplaning (`swim`), low-speed soft-ground dig-in (`DIG`), implicit carcass deflection relaxation (`bendX`/`bendY`), velocity-digressive/deep-travel hydraulic dampers & asymmetric bump-stop hysteresis, and warm-started Projected Gauss-Seidel (PGS) wheel/LSD/brake coupling solver adapted from `src/physics/tyre.ts`, `src/physics/car.ts`, `src/physics/powertrain.ts`, and `src/physics/params.ts`.

No CC BY 4.0 assets (models, textures, or audio) from Rallybench are used.

```text
MIT License

Copyright (c) 2026 @matthewabides (https://x.com/matthewabides)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
