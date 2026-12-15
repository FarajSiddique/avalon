import type { SceneSettings } from "../scene-settings";

export const BASE_LIGHT = {
  hemisphere: 1.6,
  moon: 1.56,
  rim: 1.05,
  fill: 0.55,
  fillAtTable: 1.1,
  mist: 0.31,
  fog: 0.012,
  bloom: 0.51,
} as const;

export interface LightLevels {
  hemisphere: number;
  moon: number;
  rim: number;
  fill: number;
  mist: number;
  fog: number;
  bloom: number;
}

export function lightLevels(
  settings: Readonly<SceneSettings>,
  night: number,
  blend: number,
  out: LightLevels = {
    hemisphere: 0,
    moon: 0,
    rim: 0,
    fill: 0,
    mist: 0,
    fog: 0,
    bloom: 0,
  },
): LightLevels {
  out.hemisphere = BASE_LIGHT.hemisphere * night;
  out.moon = BASE_LIGHT.moon * settings.moon * night;
  out.rim = BASE_LIGHT.rim * night;
  out.fill = (BASE_LIGHT.fill + BASE_LIGHT.fillAtTable * blend) * settings.fill;
  out.mist = BASE_LIGHT.mist * settings.mist;
  out.fog = BASE_LIGHT.fog * settings.fog;
  out.bloom = BASE_LIGHT.bloom * settings.bloom;

  return out;
}
