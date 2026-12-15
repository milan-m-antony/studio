export interface ThreeStageActorRender {
  screenX: number;
  elevPx?: number;
  z3d?: number;
  scaleMul?: number;
  drawIntoCanvas: (ctx2d: CanvasRenderingContext2D, cw: number, ch: number) => void;
}

export interface ThreeStageCameraParams {
  shotZoom?: number;
  pivotX?: number;
  pivotY?: number;
  shakeX?: number;
  shakeY?: number;
  camTiltRad?: number;
  shotCam?: string;
  dof?: number;
  whipPanOffset?: number;
  orbitDriftX?: number;
  orbitDriftY?: number;
}

export function resolveShotDofParams(
  shotCam?: string,
  explicitDof?: number | null,
  distZ?: number,
  H?: number
): {
  dofPx: number;
  focusDist: number;
  maxblur: number;
  aperture: number;
};

export function renderThreeStageFrame(opts: {
  width: number;
  height: number;
  t?: number;
  sceneTheme?: string;
  mood?: string;
  cameraParams?: ThreeStageCameraParams | null;
  actors?: ThreeStageActorRender[];
}): HTMLCanvasElement | null;
