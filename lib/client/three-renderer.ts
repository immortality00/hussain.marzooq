import { WebGLRenderer, type WebGLRendererParameters } from "three";

/**
 * A 3D scene's renderer, or null in a browser without WebGL: an iPhone in Lockdown Mode, some company computers, search
 * engines' own browsers. three throws there, and an error thrown while a page starts replaces the whole page.
 */
export function createRenderer(options: WebGLRendererParameters): WebGLRenderer | null {
  try {
    return new WebGLRenderer(options);
  } catch {
    return null;
  }
}
