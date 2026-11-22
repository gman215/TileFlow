/**
 * 020 AC-1.4 — can this browser draw 3D? Asked once, without loading three.js:
 * a throwaway canvas and a WebGL context, released straight away. Old
 * devices, a disabled GPU or a blocked context all answer false, and the
 * wall view stays flat.
 */
let cached: boolean | null = null;

export function hasWebGL(): boolean {
  if (cached !== null) return cached;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    cached = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cached = false;
  }
  return cached;
}
