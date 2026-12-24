import { FrostyTargetRush3D } from './game';

function boot(): void {
  const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Missing #gl-canvas element');
  }
  new FrostyTargetRush3D(canvas);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
