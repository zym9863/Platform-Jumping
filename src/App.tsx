import { useEffect, useRef, useState } from 'react'
import './App.css'
import { PlatformGame } from './game/engine'
import type { GameSnapshot, VirtualButton } from './game/types'

const initialSnapshot: GameSnapshot = {
  status: 'loading',
  levelIndex: 0,
  levelCount: 3,
  levelName: 'Loading',
  lives: 3,
  score: 0,
  collected: 0,
  totalCollectibles: 0,
  elapsed: 0,
  message: 'Loading assets',
}

const formatTime = (seconds: number) => {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(safeSeconds / 60)
  const remainder = safeSeconds % 60
  return `${minutes}:${remainder.toString().padStart(2, '0')}`
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<PlatformGame | null>(null)
  const [snapshot, setSnapshot] = useState<GameSnapshot>(initialSnapshot)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const game = new PlatformGame(canvas, setSnapshot)
    gameRef.current = game
    game.boot()

    return () => {
      game.destroy()
      if (gameRef.current === game) {
        gameRef.current = null
      }
    }
  }, [])

  const press = (button: VirtualButton, active: boolean) => {
    gameRef.current?.setVirtualButton(button, active)
  }

  const overlayTitle =
    snapshot.status === 'won'
      ? '通关完成'
      : snapshot.status === 'lost'
        ? '挑战失败'
        : snapshot.status === 'paused'
          ? '暂停'
          : snapshot.status === 'levelComplete'
            ? '关卡完成'
            : 'Skyline Dash'

  const showOverlay =
    snapshot.status === 'menu' ||
    snapshot.status === 'paused' ||
    snapshot.status === 'levelComplete' ||
    snapshot.status === 'won' ||
    snapshot.status === 'lost' ||
    snapshot.status === 'loading'

  return (
    <main className="game-shell">
      <section className="game-header" aria-label="Game status">
        <div>
          <span className="eyebrow">Platform Jumping</span>
          <h1>Skyline Dash</h1>
        </div>
        <div className="hud-strip">
          <span>关卡 {snapshot.levelIndex + 1}/{snapshot.levelCount}</span>
          <span>生命 {snapshot.lives}</span>
          <span>宝石 {snapshot.collected}/{snapshot.totalCollectibles}</span>
          <span>分数 {snapshot.score}</span>
          <span>{formatTime(snapshot.elapsed)}</span>
        </div>
      </section>

      <section className="game-stage" aria-label="Platform jumping game">
        <canvas
          ref={canvasRef}
          className="game-canvas"
          width="1280"
          height="720"
          aria-label="Skyline Dash canvas"
        />

        {snapshot.status === 'playing' || snapshot.status === 'paused' ? (
          <button
            type="button"
            className="icon-button pause-button"
            aria-label={snapshot.status === 'paused' ? 'Resume' : 'Pause'}
            onClick={() => gameRef.current?.togglePause()}
          >
            {snapshot.status === 'paused' ? '▶' : 'Ⅱ'}
          </button>
        ) : null}

        {showOverlay && (
          <div className="game-overlay" role="status" aria-live="polite">
            <div className="overlay-panel">
              <span className="level-name">{snapshot.levelName}</span>
              <h2>{overlayTitle}</h2>
              <p>{snapshot.message}</p>
              <div className="overlay-actions">
                {snapshot.status === 'menu' || snapshot.status === 'loading' ? (
                  <button
                    type="button"
                    className="primary-action"
                    onClick={() => gameRef.current?.startNewGame()}
                    disabled={snapshot.status === 'loading'}
                  >
                    开始
                  </button>
                ) : null}
                {snapshot.status === 'paused' ? (
                  <button
                    type="button"
                    className="primary-action"
                    onClick={() => gameRef.current?.resume()}
                  >
                    继续
                  </button>
                ) : null}
                {snapshot.status === 'levelComplete' ? (
                  <button
                    type="button"
                    className="primary-action"
                    onClick={() => gameRef.current?.nextLevel()}
                  >
                    下一关
                  </button>
                ) : null}
                {snapshot.status === 'lost' || snapshot.status === 'won' ? (
                  <button
                    type="button"
                    className="primary-action"
                    onClick={() => gameRef.current?.startNewGame()}
                  >
                    再来一次
                  </button>
                ) : null}
                {snapshot.status === 'playing' || snapshot.status === 'paused' ? (
                  <button
                    type="button"
                    className="secondary-action"
                    onClick={() => gameRef.current?.restartLevel()}
                  >
                    重开本关
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {snapshot.status === 'playing' ? (
          <div className="touch-controls" aria-label="Touch controls">
            <button
              type="button"
              className="control-button"
              aria-label="Move left"
              onPointerDown={() => press('left', true)}
              onPointerUp={() => press('left', false)}
              onPointerCancel={() => press('left', false)}
              onPointerLeave={() => press('left', false)}
            >
              ←
            </button>
            <button
              type="button"
              className="control-button"
              aria-label="Move right"
              onPointerDown={() => press('right', true)}
              onPointerUp={() => press('right', false)}
              onPointerCancel={() => press('right', false)}
              onPointerLeave={() => press('right', false)}
            >
              →
            </button>
            <button
              type="button"
              className="control-button jump-button"
              aria-label="Jump"
              onPointerDown={() => press('jump', true)}
              onPointerUp={() => press('jump', false)}
              onPointerCancel={() => press('jump', false)}
              onPointerLeave={() => press('jump', false)}
            >
              ↑
            </button>
          </div>
        ) : null}
      </section>
    </main>
  )
}

export default App
