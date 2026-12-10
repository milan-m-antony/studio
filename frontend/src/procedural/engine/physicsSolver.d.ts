export function enforceBiomeWeather(
  sceneTheme: string,
  requestedWeather: string,
  storyText?: string
): string;

export interface PhysicsBodySnapshot {
  kind: 'weapon' | 'debris';
  x: number;
  y: number;
  angleRad: number;
  w: number;
  h: number;
  active: boolean;
}

export function evaluateScenePhysicsAt(
  shot: Record<string, any> | null | undefined,
  localTimeSec: number,
  W: number,
  H: number,
  groundY: number,
  scale?: number
): {
  droppedWeapons: PhysicsBodySnapshot[];
  debrisBodies: PhysicsBodySnapshot[];
}
