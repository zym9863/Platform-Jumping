import atlasUrl from '../assets/generated/atlas.png'
import backgroundUrl from '../assets/generated/background.png'
import { levels } from './levels'
import type {
  GameSnapshot,
  GameState,
  InputState,
  LevelDefinition,
  Platform,
  Rect,
  SpriteKey,
  VirtualButton,
} from './types'

const VIEW_WIDTH = 1280
const VIEW_HEIGHT = 720
const PLAYER_WIDTH = 58
const PLAYER_HEIGHT = 66
const GRAVITY = 2150
const MOVE_ACCELERATION = 2400
const MAX_RUN_SPEED = 430
const GROUND_DRAG = 0.78
const AIR_DRAG = 0.95
const JUMP_VELOCITY = -820
const SPRING_VELOCITY = -1080
const COYOTE_TIME = 0.11
const JUMP_BUFFER_TIME = 0.12
const ATLAS_WIDTH = 1536
const ATLAS_HEIGHT = 1024

const spriteSources: Record<SpriteKey, Rect> = {
  hero: { x: 34, y: 92, width: 318, height: 366 },
  tileset: { x: 424, y: 168, width: 350, height: 274 },
  gem: { x: 832, y: 162, width: 238, height: 306 },
  spike: { x: 1166, y: 214, width: 300, height: 240 },
  flag: { x: 58, y: 565, width: 286, height: 326 },
  spring: { x: 442, y: 616, width: 340, height: 254 },
  movingPlatform: { x: 790, y: 660, width: 350, height: 170 },
  sparkle: { x: 1180, y: 560, width: 278, height: 316 },
}

interface Player extends Rect {
  vx: number
  vy: number
  onGround: boolean
  facing: 1 | -1
  coyote: number
  jumpBuffer: number
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  ttl: number
  life: number
  color: string
  size: number
}

interface LoadedAssets {
  atlas: HTMLImageElement | null
  background: HTMLImageElement | null
}

const createInput = (): InputState => ({
  left: false,
  right: false,
  jump: false,
  jumpPressed: false,
})

const emptyAssets: LoadedAssets = {
  atlas: null,
  background: null,
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  a.x + a.width > b.x &&
  a.y < b.y + b.height &&
  a.y + a.height > b.y

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Unable to load ${src}`))
    image.src = src
  })

export class PlatformGame {
  private readonly ctx: CanvasRenderingContext2D
  private readonly updateSnapshot: (snapshot: GameSnapshot) => void
  private readonly canvas: HTMLCanvasElement
  private assets: LoadedAssets = emptyAssets
  private state: GameState = {
    status: 'loading',
    levelIndex: 0,
    lives: 3,
    score: 0,
    elapsed: 0,
    collectedIds: new Set<string>(),
  }
  private input = createInput()
  private player: Player = this.createPlayer(levels[0])
  private particles: Particle[] = []
  private rafId = 0
  private lastFrameAt = 0
  private lastSnapshotAt = 0
  private levelElapsed = 0
  private levelStartScore = 0
  private disposed = false
  private message = '像素资源载入中'

  constructor(canvas: HTMLCanvasElement, updateSnapshot: (snapshot: GameSnapshot) => void) {
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Canvas 2D context is unavailable')
    }

    this.canvas = canvas
    this.ctx = context
    this.updateSnapshot = updateSnapshot
  }

  async boot() {
    this.canvas.width = VIEW_WIDTH
    this.canvas.height = VIEW_HEIGHT
    this.attachKeyboard()
    this.emitSnapshot(true)

    const [atlasResult, backgroundResult] = await Promise.allSettled([
      loadImage(atlasUrl),
      loadImage(backgroundUrl),
    ])

    if (this.disposed) return

    this.assets = {
      atlas: atlasResult.status === 'fulfilled' ? atlasResult.value : null,
      background: backgroundResult.status === 'fulfilled' ? backgroundResult.value : null,
    }
    this.state.status = 'menu'
    this.message = '三关闯关挑战'
    this.resetPlayerToSpawn()
    this.emitSnapshot(true)
    this.rafId = requestAnimationFrame(this.loop)
  }

  destroy() {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
  }

  startNewGame() {
    if (this.state.status === 'loading') return

    this.state = {
      status: 'playing',
      levelIndex: 0,
      lives: 3,
      score: 0,
      elapsed: 0,
      collectedIds: new Set<string>(),
    }
    this.levelElapsed = 0
    this.levelStartScore = 0
    this.particles = []
    this.input = createInput()
    this.message = '向终点旗帜冲刺'
    this.resetPlayerToSpawn()
    this.emitSnapshot(true)
  }

  restartLevel() {
    if (this.state.status === 'loading' || this.state.status === 'menu') return

    this.clearCurrentLevelCollections()
    this.state.score = this.levelStartScore
    this.state.status = 'playing'
    this.levelElapsed = 0
    this.particles = []
    this.input = createInput()
    this.message = '本关重新开始'
    this.resetPlayerToSpawn()
    this.emitSnapshot(true)
  }

  nextLevel() {
    if (this.state.status !== 'levelComplete') return

    this.state.levelIndex += 1
    this.state.status = 'playing'
    this.levelElapsed = 0
    this.levelStartScore = this.state.score
    this.input = createInput()
    this.message = '下一段云路'
    this.resetPlayerToSpawn()
    this.emitSnapshot(true)
  }

  resume() {
    if (this.state.status !== 'paused') return

    this.state.status = 'playing'
    this.message = '继续闯关'
    this.emitSnapshot(true)
  }

  togglePause() {
    if (this.state.status === 'playing') {
      this.state.status = 'paused'
      this.message = '节奏先停一下'
      this.emitSnapshot(true)
      return
    }

    if (this.state.status === 'paused') {
      this.resume()
    }
  }

  setVirtualButton(button: VirtualButton, active: boolean) {
    if (button === 'left') this.input.left = active
    if (button === 'right') this.input.right = active
    if (button === 'jump') {
      if (active && !this.input.jump) {
        this.input.jumpPressed = true
      }
      this.input.jump = active
    }
  }

  private readonly loop = (time: number) => {
    if (this.disposed) return

    const delta = this.lastFrameAt === 0 ? 0 : Math.min((time - this.lastFrameAt) / 1000, 0.033)
    this.lastFrameAt = time

    if (this.state.status === 'playing') {
      this.update(delta)
    } else {
      this.updateParticles(delta * 0.45)
    }

    this.render()
    this.emitSnapshot(false)
    this.rafId = requestAnimationFrame(this.loop)
  }

  private update(delta: number) {
    this.state.elapsed += delta
    this.levelElapsed += delta
    this.updatePlayer(delta)
    this.updateCollectibles()
    this.updateHazards()
    this.updateExit()
    this.updateParticles(delta)
    this.input.jumpPressed = false
  }

  private updatePlayer(delta: number) {
    const level = this.currentLevel()
    const previousY = this.player.y
    const moveIntent = Number(this.input.right) - Number(this.input.left)

    if (moveIntent !== 0) {
      this.player.vx += moveIntent * MOVE_ACCELERATION * delta
      this.player.facing = moveIntent > 0 ? 1 : -1
    } else {
      const drag = this.player.onGround ? GROUND_DRAG : AIR_DRAG
      this.player.vx *= Math.pow(drag, delta * 60)
      if (Math.abs(this.player.vx) < 6) this.player.vx = 0
    }

    this.player.vx = clamp(this.player.vx, -MAX_RUN_SPEED, MAX_RUN_SPEED)
    this.player.vy += GRAVITY * delta

    if (this.input.jumpPressed) {
      this.player.jumpBuffer = JUMP_BUFFER_TIME
    } else {
      this.player.jumpBuffer = Math.max(0, this.player.jumpBuffer - delta)
    }

    if (this.player.onGround) {
      this.player.coyote = COYOTE_TIME
    } else {
      this.player.coyote = Math.max(0, this.player.coyote - delta)
    }

    if (this.player.jumpBuffer > 0 && this.player.coyote > 0) {
      this.player.vy = JUMP_VELOCITY
      this.player.onGround = false
      this.player.coyote = 0
      this.player.jumpBuffer = 0
      this.spawnParticles(this.player.x + this.player.width / 2, this.player.y + this.player.height, 10, [
        '#fff7b8',
        '#52d1ff',
      ])
    }

    if (!this.input.jump && this.player.vy < -260) {
      this.player.vy += GRAVITY * delta * 0.62
    }

    this.player.x += this.player.vx * delta
    this.resolveHorizontalCollisions()

    this.player.y += this.player.vy * delta
    this.resolveVerticalCollisions(previousY)

    this.player.x = clamp(this.player.x, 0, level.width - this.player.width)

    if (this.player.y > level.height + 240) {
      this.loseLife()
    }
  }

  private resolveHorizontalCollisions() {
    const playerRect = this.playerRect()

    for (const platform of this.currentPlatforms()) {
      if (!intersects(playerRect, platform)) continue

      if (this.player.vx > 0) {
        this.player.x = platform.x - this.player.width
      } else if (this.player.vx < 0) {
        this.player.x = platform.x + platform.width
      }
      this.player.vx = 0
      playerRect.x = this.player.x
    }
  }

  private resolveVerticalCollisions(previousY: number) {
    const playerRect = this.playerRect()
    this.player.onGround = false

    for (const platform of this.currentPlatforms()) {
      if (!intersects(playerRect, platform)) continue

      const previousBottom = previousY + this.player.height
      const platformBottom = platform.y + platform.height

      if (this.player.vy >= 0 && previousBottom <= platform.y + 12) {
        this.player.y = platform.y - this.player.height
        this.player.vy = platform.kind === 'spring' ? SPRING_VELOCITY : 0
        this.player.onGround = platform.kind !== 'spring'

        if (platform.kind === 'spring') {
          this.spawnParticles(this.player.x + this.player.width / 2, platform.y, 16, ['#ffef5c', '#ff6b56'])
        }
      } else if (this.player.vy < 0 && previousY >= platformBottom - 8) {
        this.player.y = platformBottom
        this.player.vy = 0
      }

      playerRect.y = this.player.y
    }
  }

  private updateCollectibles() {
    const level = this.currentLevel()
    const playerRect = this.playerRect()

    for (const collectible of level.collectibles) {
      if (this.state.collectedIds.has(collectible.id)) continue

      if (intersects(playerRect, collectible)) {
        this.state.collectedIds.add(collectible.id)
        this.state.score += collectible.value
        this.spawnParticles(
          collectible.x + collectible.width / 2,
          collectible.y + collectible.height / 2,
          18,
          ['#fff7a8', '#ffc43d', '#56d9ff'],
        )
        this.emitSnapshot(true)
      }
    }
  }

  private updateHazards() {
    const playerRect = this.playerRect()

    for (const hazard of this.currentLevel().hazards) {
      if (intersects(playerRect, hazard)) {
        this.loseLife()
        return
      }
    }
  }

  private updateExit() {
    const level = this.currentLevel()

    if (!intersects(this.playerRect(), level.exit)) return

    const timeBonus = Math.max(100, 550 - Math.floor(this.levelElapsed * 5))
    this.state.score += timeBonus

    if (this.state.levelIndex === levels.length - 1) {
      this.state.status = 'won'
      this.message = `总分 ${this.state.score}`
    } else {
      this.state.status = 'levelComplete'
      this.message = `奖励 ${timeBonus} 分`
    }

    this.spawnParticles(level.exit.x + 44, level.exit.y + 70, 36, ['#ffffff', '#ffd94a', '#38d9ff'])
    this.emitSnapshot(true)
  }

  private loseLife() {
    if (this.state.status !== 'playing') return

    this.state.lives -= 1
    this.spawnParticles(this.player.x + this.player.width / 2, this.player.y + this.player.height / 2, 22, [
      '#ff5d5d',
      '#ffd36c',
    ])

    if (this.state.lives <= 0) {
      this.state.status = 'lost'
      this.message = `最终得分 ${this.state.score}`
      this.emitSnapshot(true)
      return
    }

    this.message = '小心落脚点'
    this.input = createInput()
    this.resetPlayerToSpawn()
    this.emitSnapshot(true)
  }

  private updateParticles(delta: number) {
    this.particles = this.particles
      .map((particle) => ({
        ...particle,
        x: particle.x + particle.vx * delta,
        y: particle.y + particle.vy * delta,
        vy: particle.vy + 680 * delta,
        ttl: particle.ttl - delta,
      }))
      .filter((particle) => particle.ttl > 0)
  }

  private render() {
    const ctx = this.ctx
    const level = this.currentLevel()
    const camera = this.camera()

    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT)
    this.renderBackground(level, camera.x, camera.y)

    ctx.save()
    ctx.translate(-camera.x, -camera.y)

    for (const platform of this.currentPlatforms()) {
      this.drawSprite(platform.sprite, platform.x, platform.y, platform.width, platform.height)
    }

    for (const collectible of level.collectibles) {
      if (this.state.collectedIds.has(collectible.id)) continue

      const bob = Math.sin(this.levelElapsed * 4 + collectible.x * 0.01) * 7
      this.drawSprite(collectible.sprite, collectible.x, collectible.y + bob, collectible.width, collectible.height)
    }

    for (const hazard of level.hazards) {
      this.drawSprite(hazard.sprite, hazard.x, hazard.y, hazard.width, hazard.height)
    }

    this.drawSprite(level.exit.sprite, level.exit.x, level.exit.y, level.exit.width, level.exit.height)
    this.renderPlayer()
    this.renderParticles()

    ctx.restore()
  }

  private renderBackground(level: LevelDefinition, cameraX: number, cameraY: number) {
    const ctx = this.ctx
    const gradient = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT)
    gradient.addColorStop(0, '#37b8ff')
    gradient.addColorStop(0.58, '#bdf1ff')
    gradient.addColorStop(1, '#f8f0be')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT)

    if (this.assets.background) {
      const image = this.assets.background
      const scale = Math.max(VIEW_HEIGHT / image.height, VIEW_WIDTH / image.width)
      const drawWidth = image.width * scale
      const drawHeight = image.height * scale
      const offset = -((cameraX * 0.16) % drawWidth)

      for (let x = offset - drawWidth; x < VIEW_WIDTH + drawWidth; x += drawWidth) {
        ctx.drawImage(image, x, VIEW_HEIGHT - drawHeight - cameraY * 0.03, drawWidth, drawHeight)
      }
    }

    ctx.globalAlpha = 0.12
    ctx.fillStyle = level.parallaxTint
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT)
    ctx.globalAlpha = 1

    ctx.fillStyle = 'rgba(255,255,255,0.46)'
    for (let i = 0; i < 8; i += 1) {
      const x = (i * 260 - cameraX * 0.24) % 1800
      const y = 90 + (i % 3) * 72
      this.drawPixelCloud((x + 1800) % 1800 - 220, y, 0.82 + (i % 2) * 0.2)
    }
  }

  private drawPixelCloud(x: number, y: number, scale: number) {
    const ctx = this.ctx
    const blocks = [
      [0, 18, 70, 24],
      [42, 0, 84, 42],
      [108, 18, 74, 24],
      [160, 31, 58, 18],
    ]

    for (const [bx, by, width, height] of blocks) {
      ctx.fillRect(x + bx * scale, y + by * scale, width * scale, height * scale)
    }
  }

  private renderPlayer() {
    const breathe = this.player.onGround ? Math.sin(this.levelElapsed * 8) * 2 : 0
    this.drawSprite(
      'hero',
      this.player.x - 11,
      this.player.y - 8 + breathe,
      this.player.width + 22,
      this.player.height + 15,
      this.player.facing === -1,
    )
  }

  private renderParticles() {
    const ctx = this.ctx

    for (const particle of this.particles) {
      ctx.globalAlpha = clamp(particle.ttl / particle.life, 0, 1)
      ctx.fillStyle = particle.color
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size)
    }

    ctx.globalAlpha = 1
  }

  private drawSprite(sprite: SpriteKey, x: number, y: number, width: number, height: number, flip = false) {
    const atlas = this.assets.atlas

    if (!atlas) {
      this.drawFallbackSprite(sprite, x, y, width, height)
      return
    }

    const source = spriteSources[sprite]
    const sx = (source.x / ATLAS_WIDTH) * atlas.width
    const sy = (source.y / ATLAS_HEIGHT) * atlas.height
    const sw = (source.width / ATLAS_WIDTH) * atlas.width
    const sh = (source.height / ATLAS_HEIGHT) * atlas.height

    this.ctx.save()
    if (flip) {
      this.ctx.translate(x + width, y)
      this.ctx.scale(-1, 1)
      this.ctx.drawImage(atlas, sx, sy, sw, sh, 0, 0, width, height)
    } else {
      this.ctx.drawImage(atlas, sx, sy, sw, sh, x, y, width, height)
    }
    this.ctx.restore()
  }

  private drawFallbackSprite(sprite: SpriteKey, x: number, y: number, width: number, height: number) {
    const colors: Record<SpriteKey, string> = {
      hero: '#246bfe',
      tileset: '#7cc94f',
      gem: '#ffc43d',
      spike: '#ff514f',
      flag: '#ffffff',
      spring: '#ff514f',
      movingPlatform: '#d79b3d',
      sparkle: '#ffffff',
    }

    this.ctx.fillStyle = colors[sprite]
    this.ctx.fillRect(x, y, width, height)
    this.ctx.strokeStyle = '#172033'
    this.ctx.lineWidth = 4
    this.ctx.strokeRect(x, y, width, height)
  }

  private spawnParticles(x: number, y: number, count: number, colors: string[]) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2
      const speed = 80 + Math.random() * 260
      const life = 0.35 + Math.random() * 0.45
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 80,
        ttl: life,
        life,
        color: colors[i % colors.length],
        size: 4 + Math.random() * 5,
      })
    }
  }

  private camera() {
    const level = this.currentLevel()
    const cameraX = clamp(this.player.x + this.player.width / 2 - VIEW_WIDTH * 0.42, 0, level.width - VIEW_WIDTH)
    const cameraY = clamp(this.player.y + this.player.height / 2 - VIEW_HEIGHT * 0.56, 0, level.height - VIEW_HEIGHT)

    return { x: cameraX, y: cameraY }
  }

  private currentLevel() {
    return levels[this.state.levelIndex]
  }

  private currentPlatforms(): Platform[] {
    return this.currentLevel().platforms.map((platform) => {
      if (!platform.movement) return platform

      const phase = platform.movement.phase ?? 0
      const offset = Math.sin(this.levelElapsed * platform.movement.speed + phase) * platform.movement.range

      if (platform.movement.axis === 'x') {
        return { ...platform, x: platform.x + offset }
      }

      return { ...platform, y: platform.y + offset }
    })
  }

  private playerRect(): Rect {
    return {
      x: this.player.x,
      y: this.player.y,
      width: this.player.width,
      height: this.player.height,
    }
  }

  private resetPlayerToSpawn() {
    this.player = this.createPlayer(this.currentLevel())
  }

  private createPlayer(level: LevelDefinition): Player {
    return {
      x: level.spawn.x,
      y: level.spawn.y,
      width: PLAYER_WIDTH,
      height: PLAYER_HEIGHT,
      vx: 0,
      vy: 0,
      onGround: false,
      facing: 1,
      coyote: 0,
      jumpBuffer: 0,
    }
  }

  private clearCurrentLevelCollections() {
    for (const collectible of this.currentLevel().collectibles) {
      this.state.collectedIds.delete(collectible.id)
    }
  }

  private emitSnapshot(force: boolean) {
    const now = performance.now()
    if (!force && now - this.lastSnapshotAt < 150) return

    const level = this.currentLevel()
    const collected = level.collectibles.filter((collectible) => this.state.collectedIds.has(collectible.id)).length
    this.lastSnapshotAt = now
    this.updateSnapshot({
      status: this.state.status,
      levelIndex: this.state.levelIndex,
      levelCount: levels.length,
      levelName: level.name,
      lives: this.state.lives,
      score: this.state.score,
      collected,
      totalCollectibles: level.collectibles.length,
      elapsed: this.state.elapsed,
      message: this.message,
    })
  }

  private attachKeyboard() {
    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('keyup', this.handleKeyUp)
  }

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (this.applyKey(event.code, true)) {
      event.preventDefault()
    }

    if (event.code === 'Escape') {
      this.togglePause()
      event.preventDefault()
    }

    if (event.code === 'KeyR') {
      if (this.state.status === 'won' || this.state.status === 'lost' || this.state.status === 'menu') {
        this.startNewGame()
      } else {
        this.restartLevel()
      }
      event.preventDefault()
    }

    if (event.code === 'Enter') {
      this.activatePrimaryAction()
      event.preventDefault()
    }
  }

  private readonly handleKeyUp = (event: KeyboardEvent) => {
    if (this.applyKey(event.code, false)) {
      event.preventDefault()
    }
  }

  private applyKey(code: string, active: boolean) {
    if (code === 'ArrowLeft' || code === 'KeyA') {
      this.input.left = active
      return true
    }

    if (code === 'ArrowRight' || code === 'KeyD') {
      this.input.right = active
      return true
    }

    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      if (active && !this.input.jump) {
        this.input.jumpPressed = true
      }
      this.input.jump = active
      return true
    }

    return false
  }

  private activatePrimaryAction() {
    if (this.state.status === 'menu' || this.state.status === 'won' || this.state.status === 'lost') {
      this.startNewGame()
      return
    }

    if (this.state.status === 'paused') {
      this.resume()
      return
    }

    if (this.state.status === 'levelComplete') {
      this.nextLevel()
    }
  }
}
