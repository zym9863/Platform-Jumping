export type GameStatus =
  | 'loading'
  | 'menu'
  | 'playing'
  | 'paused'
  | 'levelComplete'
  | 'won'
  | 'lost'

export type SpriteKey =
  | 'hero'
  | 'tileset'
  | 'gem'
  | 'spike'
  | 'flag'
  | 'spring'
  | 'movingPlatform'
  | 'sparkle'

export type VirtualButton = 'left' | 'right' | 'jump'

export interface Vector {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface GameObject extends Rect {
  id: string
  sprite: SpriteKey
}

export interface Platform extends GameObject {
  kind: 'solid' | 'moving' | 'spring'
  movement?: {
    axis: 'x' | 'y'
    range: number
    speed: number
    phase?: number
  }
}

export interface Collectible extends GameObject {
  value: number
}

export interface Hazard extends GameObject {
  damage: number
}

export interface LevelDefinition {
  id: string
  name: string
  width: number
  height: number
  spawn: Vector
  platforms: Platform[]
  collectibles: Collectible[]
  hazards: Hazard[]
  exit: GameObject
  parallaxTint: string
}

export interface InputState {
  left: boolean
  right: boolean
  jump: boolean
  jumpPressed: boolean
}

export interface GameState {
  status: GameStatus
  levelIndex: number
  lives: number
  score: number
  elapsed: number
  collectedIds: Set<string>
}

export interface GameSnapshot {
  status: GameStatus
  levelIndex: number
  levelCount: number
  levelName: string
  lives: number
  score: number
  collected: number
  totalCollectibles: number
  elapsed: number
  message: string
}
