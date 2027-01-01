// HUD overlay styles, injected so Node tests can import createHud without a CSS loader.
export const HUD_CSS = `.dz-hud-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 8;
  font-family: "Avenir Next", "Segoe UI", sans-serif;
  color: #e8f6ff;
  overflow: hidden;
}
.dz-hud-root * { box-sizing: border-box; }
.dz-hud-still {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: 12;
  pointer-events: none;
  transition: opacity 700ms ease;
  background: #05070c;
}
.dz-hud-still.is-gone { opacity: 0; pointer-events: none; }
.dz-hud-visor {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 9;
}
.dz-hud-globe {
  position: absolute;
  left: 50%;
  top: auto;
  bottom: 18px;
  transform: translate(-50%, 0);
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  pointer-events: auto;
  z-index: 13;
}
.dz-hud-globe-screen {
  position: relative;
  width: min(280px, 46vw);
  height: min(280px, 46vw);
  border-radius: 50%;
  border: 1px solid rgba(158, 220, 255, 0.4);
  background:
    radial-gradient(circle at 38% 32%, rgba(120, 190, 230, 0.28), rgba(6, 16, 28, 0.82) 62%),
    rgba(4, 10, 18, 0.7);
  display: grid;
  place-items: center;
  box-shadow: 0 0 40px rgba(80, 160, 220, 0.18) inset;
}
.dz-hud-globe-disk {
  width: 58%;
  height: 58%;
  border-radius: 50%;
  background:
    radial-gradient(circle at 35% 30%, #7ec8ea, #1d4f86 55%, #0b2744 100%);
  box-shadow: 0 0 0 8px rgba(8, 20, 34, 0.55);
}
.dz-hud-globe-screen p {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 18%;
  margin: 0;
  text-align: center;
  letter-spacing: 0.22em;
  font-size: 11px;
  opacity: 0.8;
}
.dz-hud-dest-row {
  display: flex;
  gap: 12px;
}
.dz-hud-globe[hidden] { display: none; }
.dz-hud-globe-screen[hidden] { display: none; }
.dz-hud-dest {
  min-width: 148px;
  padding: 12px 14px;
  border: 1px solid rgba(158, 220, 255, 0.45);
  background: rgba(6, 16, 28, 0.72);
  color: #e8f6ff;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-size: 12px;
  cursor: pointer;
}
.dz-hud-dest small { display: block; opacity: 0.7; letter-spacing: 0.04em; margin-top: 4px; }
.dz-hud-dest.is-hot, .dz-hud-dest:hover { border-color: #ffe08a; color: #ffe08a; }
.dz-hud-touch {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: none;
}
.dz-hud-root.is-touch .dz-hud-touch { display: block; }
.dz-hud-pad {
  position: absolute;
  bottom: 28px;
  width: 38%;
  height: 34%;
  border: 1px solid rgba(180, 220, 255, 0.28);
  border-radius: 18px;
  display: grid;
  place-items: end center;
  padding-bottom: 10px;
  letter-spacing: 0.18em;
  font-size: 12px;
  color: rgba(220, 240, 255, 0.8);
  pointer-events: auto;
  background: rgba(4, 10, 18, 0.18);
}
.dz-hud-pad.steer { left: 16px; }
.dz-hud-pad.look { right: 16px; }
.dz-hud-end {
  position: absolute;
  right: 24px;
  top: 24px;
  width: min(320px, calc(100% - 48px));
  padding: 14px 16px;
  background: rgba(6, 12, 20, 0.82);
  border: 1px solid rgba(158, 220, 255, 0.35);
  pointer-events: auto;
  z-index: 13;
}
.dz-hud-end[hidden] { display: none; }
.dz-hud-end h2 { margin: 0 0 8px; font-size: 16px; letter-spacing: 0.12em; }
.dz-hud-end p { margin: 0 0 12px; font-size: 13px; line-height: 1.45; opacity: 0.9; }
.dz-hud-end .row { display: flex; flex-wrap: wrap; gap: 8px; }
.dz-hud-end button {
  pointer-events: auto;
  border: 1px solid rgba(158, 220, 255, 0.45);
  background: rgba(12, 28, 44, 0.9);
  color: #e8f6ff;
  padding: 8px 10px;
  cursor: pointer;
}
.dz-hud-sub {
  position: absolute;
  left: 50%;
  bottom: 9%;
  transform: translateX(-50%);
  max-width: 70%;
  padding: 8px 14px;
  background: rgba(0, 0, 0, 0.45);
  font-size: 16px;
  text-align: center;
  z-index: 11;
}
.dz-hud-sub[hidden] { display: none; }
.dz-hud-hint {
  position: absolute;
  left: 50%;
  top: 18%;
  transform: translateX(-50%);
  letter-spacing: 0.14em;
  font-size: 13px;
  color: #ffe08a;
  z-index: 11;
}
.dz-hud-hint[hidden] { display: none; }
.dz-hud-root.is-driving .dz-hud-visor,
.dz-hud-root.is-driving .dz-hud-touch,
.dz-hud-root.is-driving .dz-hud-hint,
.dz-hud-root.is-driving .dz-hud-still,
.dz-hud-root.is-driving .dz-hud-globe { display: none; }
`
