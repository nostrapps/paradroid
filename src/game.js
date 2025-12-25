/**
 * Paradroid - A tribute to the classic C64 game
 * Navigate the spaceship, transfer into enemy droids, and clear all decks
 */

import {
  loginWithExtension,
  loginWithPrivkey,
  logout,
  getCurrentUser,
  hasExtension,
  publishScore,
  fetchLeaderboard,
  fetchMetadata,
  formatPubkey
} from './nostr.js'

// Canvas setup
const canvas = document.getElementById('game-canvas')
const ctx = canvas.getContext('2d')
const transferCanvas = document.getElementById('transfer-canvas')
const transferCtx = transferCanvas.getContext('2d')

// Game constants
const TILE_SIZE = 16
const MAP_WIDTH = 28
const MAP_HEIGHT = 20
const VIEWPORT_WIDTH = 28
const VIEWPORT_HEIGHT = 20

// Tile types
const TILE = {
  EMPTY: 0,
  FLOOR: 1,
  WALL: 2,
  DOOR: 3,
  LIFT: 4,
  CONSOLE: 5
}

// Robot classes (first digit = class, higher = stronger)
const ROBOT_CLASSES = {
  // Class 1: Maintenance droids (weak)
  '001': { name: 'Influence Device', color: '#00ff00', speed: 1.0, fireRate: 0, hp: 100, ai: 'player' },
  '123': { name: 'Disposal Droid', color: '#40ff40', speed: 0.6, fireRate: 0, hp: 20, ai: 'wander' },
  '139': { name: 'Cleaning Droid', color: '#60ff60', speed: 0.5, fireRate: 0, hp: 25, ai: 'wander' },
  // Class 2: Messenger droids
  '247': { name: 'Messenger Droid', color: '#ffff00', speed: 1.2, fireRate: 0, hp: 30, ai: 'patrol' },
  '249': { name: 'Servant Droid', color: '#ffff40', speed: 0.8, fireRate: 0, hp: 35, ai: 'wander' },
  // Class 3: Crew droids
  '302': { name: 'Crew Droid', color: '#ffa000', speed: 0.9, fireRate: 1.5, hp: 50, ai: 'guard' },
  '329': { name: 'Maintenance Droid', color: '#ff8000', speed: 0.7, fireRate: 1.0, hp: 45, ai: 'patrol' },
  // Class 4: Security droids
  '420': { name: 'Security Droid', color: '#ff6040', speed: 1.0, fireRate: 2.0, hp: 80, ai: 'chase' },
  '476': { name: 'Security Patrol', color: '#ff4020', speed: 1.1, fireRate: 2.5, hp: 90, ai: 'chase' },
  // Class 5: Battle droids
  '516': { name: 'Battle Droid', color: '#ff0000', speed: 1.2, fireRate: 3.0, hp: 120, ai: 'aggressive' },
  '571': { name: 'Heavy Battle', color: '#ff0040', speed: 0.8, fireRate: 3.5, hp: 150, ai: 'aggressive' },
  // Class 6: Command droids
  '614': { name: 'Command Droid', color: '#ff00ff', speed: 1.0, fireRate: 4.0, hp: 180, ai: 'tactical' },
  '691': { name: 'Tactical Droid', color: '#ff40ff', speed: 1.1, fireRate: 4.5, hp: 200, ai: 'tactical' },
  // Class 7: Heavy combat
  '742': { name: 'Heavy Combat', color: '#8000ff', speed: 0.7, fireRate: 5.0, hp: 250, ai: 'aggressive' },
  '799': { name: 'Elite Guard', color: '#a040ff', speed: 0.9, fireRate: 5.5, hp: 280, ai: 'tactical' },
  // Class 8: Elite
  '834': { name: 'Elite Droid', color: '#4040ff', speed: 1.0, fireRate: 6.0, hp: 350, ai: 'tactical' },
  // Class 9: Command Elite
  '999': { name: 'Command Elite', color: '#ffffff', speed: 1.2, fireRate: 8.0, hp: 500, ai: 'boss' }
}

// Audio context for sound effects
let audioCtx = null

// Game state
let gameState = {
  running: false,
  deck: 1,
  score: 0,
  best: parseInt(localStorage.getItem('paradroid-best') || '0'),
  player: null,
  robots: [],
  bullets: [],
  particles: [],
  map: [],
  viewX: 0,
  viewY: 0,
  alertLevel: 'GREEN',
  inTransfer: false,
  transferTarget: null
}

// Input state
const keys = {}
let firePressed = false

// DOM elements
const droidIdEl = document.getElementById('droid-id')
const energyEl = document.getElementById('energy')
const scoreEl = document.getElementById('score')
const deckEl = document.getElementById('deck')
const alertLevelEl = document.getElementById('alert-level')
const droidsRemainingEl = document.getElementById('droids-remaining')
const bestEl = document.getElementById('best')
const gameMessageEl = document.getElementById('game-message')
const messageTextEl = document.getElementById('message-text')
const playAgainBtn = document.getElementById('play-again')
const newGameBtn = document.getElementById('new-game')
const loginBtn = document.getElementById('login-btn')
const loginModal = document.getElementById('login-modal')
const transferModal = document.getElementById('transfer-modal')
const leaderboardList = document.getElementById('leaderboard-list')
const refreshLeaderboardBtn = document.getElementById('refresh-leaderboard')

// Initialize audio context
function initAudio() {
  if (audioCtx) return
  audioCtx = new (window.AudioContext || window.webkitAudioContext)()
}

// Sound effects
function playSound(type) {
  if (!audioCtx) return

  const osc = audioCtx.createOscillator()
  const gain = audioCtx.createGain()
  osc.connect(gain)
  gain.connect(audioCtx.destination)

  const now = audioCtx.currentTime

  switch (type) {
    case 'shoot':
      osc.type = 'square'
      osc.frequency.setValueAtTime(800, now)
      osc.frequency.exponentialRampToValueAtTime(200, now + 0.1)
      gain.gain.setValueAtTime(0.2, now)
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1)
      osc.start(now)
      osc.stop(now + 0.1)
      break
    case 'hit':
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(300, now)
      osc.frequency.exponentialRampToValueAtTime(50, now + 0.15)
      gain.gain.setValueAtTime(0.25, now)
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15)
      osc.start(now)
      osc.stop(now + 0.15)
      break
    case 'explosion':
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(200, now)
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.4)
      gain.gain.setValueAtTime(0.4, now)
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4)
      osc.start(now)
      osc.stop(now + 0.4)
      break
    case 'transfer':
      osc.type = 'sine'
      osc.frequency.setValueAtTime(400, now)
      osc.frequency.setValueAtTime(800, now + 0.1)
      osc.frequency.setValueAtTime(600, now + 0.2)
      osc.frequency.setValueAtTime(1200, now + 0.3)
      gain.gain.setValueAtTime(0.2, now)
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4)
      osc.start(now)
      osc.stop(now + 0.4)
      break
    case 'transferWin':
      osc.type = 'sine'
      osc.frequency.setValueAtTime(400, now)
      osc.frequency.setValueAtTime(600, now + 0.1)
      osc.frequency.setValueAtTime(800, now + 0.2)
      osc.frequency.setValueAtTime(1000, now + 0.3)
      gain.gain.setValueAtTime(0.3, now)
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5)
      osc.start(now)
      osc.stop(now + 0.5)
      break
    case 'transferLose':
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(400, now)
      osc.frequency.exponentialRampToValueAtTime(100, now + 0.4)
      gain.gain.setValueAtTime(0.3, now)
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4)
      osc.start(now)
      osc.stop(now + 0.4)
      break
    case 'pickup':
      osc.type = 'sine'
      osc.frequency.setValueAtTime(600, now)
      osc.frequency.setValueAtTime(900, now + 0.05)
      osc.frequency.setValueAtTime(1200, now + 0.1)
      gain.gain.setValueAtTime(0.2, now)
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15)
      osc.start(now)
      osc.stop(now + 0.15)
      break
    case 'alert':
      osc.type = 'square'
      osc.frequency.setValueAtTime(880, now)
      osc.frequency.setValueAtTime(440, now + 0.2)
      osc.frequency.setValueAtTime(880, now + 0.4)
      gain.gain.setValueAtTime(0.15, now)
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.6)
      osc.start(now)
      osc.stop(now + 0.6)
      break
  }
}

// Generate a deck map
function generateDeck(deckNum) {
  const map = []

  // Initialize with walls
  for (let y = 0; y < MAP_HEIGHT; y++) {
    map[y] = []
    for (let x = 0; x < MAP_WIDTH; x++) {
      map[y][x] = TILE.WALL
    }
  }

  // Create rooms
  const rooms = []
  const numRooms = 5 + deckNum

  for (let i = 0; i < numRooms; i++) {
    const roomWidth = 4 + Math.floor(Math.random() * 4)
    const roomHeight = 3 + Math.floor(Math.random() * 3)
    const roomX = 1 + Math.floor(Math.random() * (MAP_WIDTH - roomWidth - 2))
    const roomY = 1 + Math.floor(Math.random() * (MAP_HEIGHT - roomHeight - 2))

    rooms.push({ x: roomX, y: roomY, width: roomWidth, height: roomHeight })

    // Carve out room
    for (let y = roomY; y < roomY + roomHeight; y++) {
      for (let x = roomX; x < roomX + roomWidth; x++) {
        map[y][x] = TILE.FLOOR
      }
    }
  }

  // Connect rooms with corridors
  for (let i = 1; i < rooms.length; i++) {
    const r1 = rooms[i - 1]
    const r2 = rooms[i]
    const x1 = Math.floor(r1.x + r1.width / 2)
    const y1 = Math.floor(r1.y + r1.height / 2)
    const x2 = Math.floor(r2.x + r2.width / 2)
    const y2 = Math.floor(r2.y + r2.height / 2)

    // Horizontal then vertical corridor
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
      map[y1][x] = TILE.FLOOR
    }
    for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
      map[y][x2] = TILE.FLOOR
    }
  }

  // Add doors at room entrances (simplified)
  for (let y = 1; y < MAP_HEIGHT - 1; y++) {
    for (let x = 1; x < MAP_WIDTH - 1; x++) {
      if (map[y][x] === TILE.FLOOR) {
        // Check if this is a doorway (narrow passage)
        const horizontal = map[y][x - 1] === TILE.WALL && map[y][x + 1] === TILE.WALL
        const vertical = map[y - 1][x] === TILE.WALL && map[y + 1][x] === TILE.WALL
        if ((horizontal || vertical) && Math.random() < 0.1) {
          map[y][x] = TILE.DOOR
        }
      }
    }
  }

  // Add lifts (if not final deck)
  if (deckNum < 10) {
    let liftsPlaced = 0
    while (liftsPlaced < 2) {
      const x = 1 + Math.floor(Math.random() * (MAP_WIDTH - 2))
      const y = 1 + Math.floor(Math.random() * (MAP_HEIGHT - 2))
      if (map[y][x] === TILE.FLOOR) {
        map[y][x] = TILE.LIFT
        liftsPlaced++
      }
    }
  }

  // Add consoles
  for (const room of rooms) {
    if (Math.random() < 0.5) {
      const x = room.x + Math.floor(Math.random() * room.width)
      const y = room.y + Math.floor(Math.random() * room.height)
      if (map[y][x] === TILE.FLOOR) {
        map[y][x] = TILE.CONSOLE
      }
    }
  }

  return { map, rooms }
}

// Find a valid spawn point
function findSpawnPoint(map, avoidPositions = []) {
  const attempts = 100
  for (let i = 0; i < attempts; i++) {
    const x = 1 + Math.floor(Math.random() * (MAP_WIDTH - 2))
    const y = 1 + Math.floor(Math.random() * (MAP_HEIGHT - 2))
    if (map[y][x] === TILE.FLOOR) {
      const tooClose = avoidPositions.some(pos =>
        Math.abs(pos.x - x) < 3 && Math.abs(pos.y - y) < 3
      )
      if (!tooClose) {
        return { x, y }
      }
    }
  }
  // Fallback
  for (let y = 1; y < MAP_HEIGHT - 1; y++) {
    for (let x = 1; x < MAP_WIDTH - 1; x++) {
      if (map[y][x] === TILE.FLOOR) {
        return { x, y }
      }
    }
  }
  return { x: 1, y: 1 }
}

// Spawn robots based on deck number
function spawnRobots(map, deck, playerPos) {
  const robots = []
  const numRobots = 4 + deck * 2
  const positions = [playerPos]

  // Available robot types based on deck
  const availableTypes = Object.entries(ROBOT_CLASSES)
    .filter(([id]) => {
      const classNum = parseInt(id[0])
      return id !== '001' && classNum <= Math.min(9, deck + 2)
    })
    .map(([id]) => id)

  for (let i = 0; i < numRobots && availableTypes.length > 0; i++) {
    const pos = findSpawnPoint(map, positions)
    positions.push(pos)

    // Higher chance of higher class droids on higher decks
    const typeIndex = Math.min(
      availableTypes.length - 1,
      Math.floor(Math.random() * Math.min(deck + 1, availableTypes.length))
    )
    const type = availableTypes[Math.floor(Math.random() * (typeIndex + 1))]
    const robotDef = ROBOT_CLASSES[type]

    robots.push({
      id: type,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      hp: robotDef.hp,
      maxHp: robotDef.hp,
      lastFire: 0,
      patrolDir: Math.floor(Math.random() * 4),
      patrolTimer: 0,
      alertTimer: 0,
      seenPlayer: false
    })
  }

  return robots
}

// Initialize new game
function initGame() {
  initAudio()

  const { map, rooms } = generateDeck(1)
  const playerPos = findSpawnPoint(map)

  gameState = {
    running: true,
    deck: 1,
    score: 0,
    best: parseInt(localStorage.getItem('paradroid-best') || '0'),
    player: {
      id: '001',
      x: playerPos.x,
      y: playerPos.y,
      vx: 0,
      vy: 0,
      hp: 100,
      maxHp: 100,
      lastFire: 0,
      facing: 0 // 0=right, 1=down, 2=left, 3=up
    },
    robots: spawnRobots(map, 1, playerPos),
    bullets: [],
    particles: [],
    map,
    viewX: 0,
    viewY: 0,
    alertLevel: 'GREEN',
    inTransfer: false,
    transferTarget: null
  }

  updateUI()
  hideMessage()
}

// Go to next deck
function nextDeck() {
  gameState.deck++
  playSound('pickup')

  const { map, rooms } = generateDeck(gameState.deck)
  const playerPos = findSpawnPoint(map)

  gameState.map = map
  gameState.player.x = playerPos.x
  gameState.player.y = playerPos.y
  gameState.robots = spawnRobots(map, gameState.deck, playerPos)
  gameState.bullets = []
  gameState.particles = []
  gameState.alertLevel = 'GREEN'

  updateUI()
}

// Update UI elements
function updateUI() {
  droidIdEl.textContent = gameState.player.id
  energyEl.textContent = Math.max(0, Math.floor(gameState.player.hp))
  scoreEl.textContent = gameState.score
  deckEl.textContent = gameState.deck
  alertLevelEl.textContent = gameState.alertLevel
  alertLevelEl.className = gameState.alertLevel.toLowerCase()
  droidsRemainingEl.textContent = gameState.robots.length
  bestEl.textContent = gameState.best
}

// Show message overlay
function showMessage(text) {
  messageTextEl.textContent = text
  gameMessageEl.classList.add('active')
}

// Hide message overlay
function hideMessage() {
  gameMessageEl.classList.remove('active')
}

// Check collision with walls
function canMoveTo(x, y) {
  const tileX = Math.floor(x)
  const tileY = Math.floor(y)

  if (tileX < 0 || tileX >= MAP_WIDTH || tileY < 0 || tileY >= MAP_HEIGHT) {
    return false
  }

  const tile = gameState.map[tileY][tileX]
  return tile !== TILE.WALL
}

// Get robot at position
function getRobotAt(x, y, excludeId = null) {
  const px = Math.floor(x)
  const py = Math.floor(y)
  return gameState.robots.find(r =>
    Math.floor(r.x) === px && Math.floor(r.y) === py && r.id !== excludeId
  )
}

// Player movement
function updatePlayer(dt) {
  const player = gameState.player
  const robotDef = ROBOT_CLASSES[player.id]
  const speed = robotDef.speed * 4

  let dx = 0, dy = 0

  if (keys['ArrowUp'] || keys['KeyW']) { dy = -1; player.facing = 3 }
  if (keys['ArrowDown'] || keys['KeyS']) { dy = 1; player.facing = 1 }
  if (keys['ArrowLeft'] || keys['KeyA']) { dx = -1; player.facing = 2 }
  if (keys['ArrowRight'] || keys['KeyD']) { dx = 1; player.facing = 0 }

  // Normalize diagonal movement
  if (dx !== 0 && dy !== 0) {
    dx *= 0.707
    dy *= 0.707
  }

  const newX = player.x + dx * speed * dt
  const newY = player.y + dy * speed * dt

  // Check for collision with robots (for transfer)
  const collidingRobot = getRobotAt(newX + 0.5, newY + 0.5)
  if (collidingRobot && firePressed) {
    startTransfer(collidingRobot)
    return
  }

  // Move if valid
  if (canMoveTo(newX + 0.5, player.y + 0.5)) {
    player.x = newX
  }
  if (canMoveTo(player.x + 0.5, newY + 0.5)) {
    player.y = newY
  }

  // Check for lift
  const tileX = Math.floor(player.x + 0.5)
  const tileY = Math.floor(player.y + 0.5)
  if (gameState.map[tileY][tileX] === TILE.LIFT) {
    if (keys['Space'] || keys['Enter']) {
      nextDeck()
    }
  }

  // Fire weapon
  if (firePressed && robotDef.fireRate > 0) {
    const now = performance.now()
    if (now - player.lastFire > 1000 / robotDef.fireRate) {
      player.lastFire = now
      fireBullet(player)
    }
  }

  // Energy drain for higher class droids
  const classNum = parseInt(player.id[0])
  if (classNum > 1) {
    player.hp -= classNum * 0.5 * dt
    if (player.hp <= 0) {
      // Revert to 001 if taken over droid dies
      player.id = '001'
      player.hp = 50
      player.maxHp = 100
    }
  }
}

// Fire bullet from entity
function fireBullet(entity) {
  const dirs = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: -1 }
  ]
  const dir = dirs[entity.facing || 0]

  gameState.bullets.push({
    x: entity.x + 0.5,
    y: entity.y + 0.5,
    vx: dir.x * 15,
    vy: dir.y * 15,
    owner: entity === gameState.player ? 'player' : 'robot',
    damage: 10 + parseInt(entity.id[0]) * 5
  })

  playSound('shoot')
}

// Update bullets
function updateBullets(dt) {
  for (let i = gameState.bullets.length - 1; i >= 0; i--) {
    const bullet = gameState.bullets[i]

    bullet.x += bullet.vx * dt
    bullet.y += bullet.vy * dt

    // Check wall collision
    if (!canMoveTo(bullet.x, bullet.y)) {
      gameState.bullets.splice(i, 1)
      createParticles(bullet.x, bullet.y, '#ffff00', 5)
      continue
    }

    // Check robot collision
    if (bullet.owner === 'player') {
      const robot = gameState.robots.find(r =>
        Math.abs(r.x + 0.5 - bullet.x) < 0.5 && Math.abs(r.y + 0.5 - bullet.y) < 0.5
      )
      if (robot) {
        robot.hp -= bullet.damage
        gameState.bullets.splice(i, 1)
        playSound('hit')
        createParticles(bullet.x, bullet.y, ROBOT_CLASSES[robot.id].color, 8)

        if (robot.hp <= 0) {
          destroyRobot(robot)
        } else {
          robot.seenPlayer = true
          robot.alertTimer = 10
        }
        continue
      }
    }

    // Check player collision
    if (bullet.owner === 'robot') {
      const player = gameState.player
      if (Math.abs(player.x + 0.5 - bullet.x) < 0.5 && Math.abs(player.y + 0.5 - bullet.y) < 0.5) {
        player.hp -= bullet.damage
        gameState.bullets.splice(i, 1)
        playSound('hit')
        createParticles(bullet.x, bullet.y, '#ff0000', 8)

        if (player.hp <= 0) {
          gameOver()
        }
        continue
      }
    }

    // Remove if out of bounds
    if (bullet.x < 0 || bullet.x >= MAP_WIDTH || bullet.y < 0 || bullet.y >= MAP_HEIGHT) {
      gameState.bullets.splice(i, 1)
    }
  }
}

// Destroy a robot
function destroyRobot(robot) {
  const index = gameState.robots.indexOf(robot)
  if (index !== -1) {
    gameState.robots.splice(index, 1)
  }

  const classNum = parseInt(robot.id[0])
  gameState.score += classNum * 100

  playSound('explosion')
  createParticles(robot.x + 0.5, robot.y + 0.5, ROBOT_CLASSES[robot.id].color, 20)

  // Check deck clear
  if (gameState.robots.length === 0) {
    gameState.score += gameState.deck * 500
    if (gameState.deck >= 10) {
      victory()
    } else {
      // Auto advance to next deck
      setTimeout(() => {
        if (gameState.running) {
          nextDeck()
        }
      }, 1500)
    }
  }

  updateUI()
}

// Create particles
function createParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2
    const speed = 2 + Math.random() * 4
    gameState.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      color
    })
  }
}

// Update particles
function updateParticles(dt) {
  for (let i = gameState.particles.length - 1; i >= 0; i--) {
    const p = gameState.particles[i]
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.life -= dt * 2
    if (p.life <= 0) {
      gameState.particles.splice(i, 1)
    }
  }
}

// Robot AI
function updateRobots(dt) {
  const player = gameState.player

  for (const robot of gameState.robots) {
    const robotDef = ROBOT_CLASSES[robot.id]
    const speed = robotDef.speed * 2

    // Distance to player
    const dx = player.x - robot.x
    const dy = player.y - robot.y
    const dist = Math.sqrt(dx * dx + dy * dy)

    // Line of sight check (simplified)
    const canSeePlayer = dist < 8 && hasLineOfSight(robot.x, robot.y, player.x, player.y)

    if (canSeePlayer) {
      robot.seenPlayer = true
      robot.alertTimer = 5

      // Update alert level
      if (gameState.alertLevel === 'GREEN') {
        gameState.alertLevel = 'YELLOW'
        playSound('alert')
      }
    }

    robot.alertTimer -= dt
    if (robot.alertTimer <= 0) {
      robot.seenPlayer = false
    }

    // AI behavior
    let moveX = 0, moveY = 0

    switch (robotDef.ai) {
      case 'wander':
        robot.patrolTimer -= dt
        if (robot.patrolTimer <= 0) {
          robot.patrolDir = Math.floor(Math.random() * 4)
          robot.patrolTimer = 2 + Math.random() * 3
        }
        const wanderDirs = [[1, 0], [0, 1], [-1, 0], [0, -1]]
        moveX = wanderDirs[robot.patrolDir][0]
        moveY = wanderDirs[robot.patrolDir][1]
        break

      case 'patrol':
        robot.patrolTimer -= dt
        if (robot.patrolTimer <= 0 || !canMoveTo(robot.x + moveX + 0.5, robot.y + moveY + 0.5)) {
          robot.patrolDir = (robot.patrolDir + 1) % 4
          robot.patrolTimer = 3
        }
        const patrolDirs = [[1, 0], [0, 1], [-1, 0], [0, -1]]
        moveX = patrolDirs[robot.patrolDir][0]
        moveY = patrolDirs[robot.patrolDir][1]
        break

      case 'guard':
      case 'chase':
      case 'aggressive':
      case 'tactical':
      case 'boss':
        if (robot.seenPlayer || robotDef.ai === 'boss') {
          // Move toward player
          if (Math.abs(dx) > 0.5) moveX = dx > 0 ? 1 : -1
          if (Math.abs(dy) > 0.5) moveY = dy > 0 ? 1 : -1

          // Face player
          if (Math.abs(dx) > Math.abs(dy)) {
            robot.facing = dx > 0 ? 0 : 2
          } else {
            robot.facing = dy > 0 ? 1 : 3
          }

          // Fire if can see player
          if (canSeePlayer && robotDef.fireRate > 0) {
            const now = performance.now()
            if (now - robot.lastFire > 1000 / robotDef.fireRate) {
              robot.lastFire = now
              fireBullet(robot)
            }
          }

          // Set red alert for aggressive robots
          if (robotDef.ai === 'aggressive' || robotDef.ai === 'boss') {
            if (gameState.alertLevel !== 'RED') {
              gameState.alertLevel = 'RED'
            }
          }
        } else {
          // Patrol when not chasing
          robot.patrolTimer -= dt
          if (robot.patrolTimer <= 0) {
            robot.patrolDir = Math.floor(Math.random() * 4)
            robot.patrolTimer = 2
          }
          const idleDirs = [[1, 0], [0, 1], [-1, 0], [0, -1]]
          moveX = idleDirs[robot.patrolDir][0]
          moveY = idleDirs[robot.patrolDir][1]
        }
        break
    }

    // Move robot
    const newX = robot.x + moveX * speed * dt
    const newY = robot.y + moveY * speed * dt

    if (canMoveTo(newX + 0.5, robot.y + 0.5) && !getRobotAt(newX, robot.y, robot.id)) {
      robot.x = newX
    }
    if (canMoveTo(robot.x + 0.5, newY + 0.5) && !getRobotAt(robot.x, newY, robot.id)) {
      robot.y = newY
    }
  }

  // Decay alert level
  if (gameState.alertLevel !== 'GREEN') {
    const anyAlert = gameState.robots.some(r => r.seenPlayer)
    if (!anyAlert) {
      gameState.alertLevel = 'GREEN'
    }
  }
}

// Check line of sight
function hasLineOfSight(x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2

  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = x1 + dx * t
    const y = y1 + dy * t
    if (!canMoveTo(x, y)) {
      return false
    }
  }
  return true
}

// ============================================
// TRANSFER MINIGAME
// ============================================

let transferState = null

function startTransfer(robot) {
  if (gameState.inTransfer) return

  gameState.inTransfer = true
  gameState.transferTarget = robot
  gameState.running = false

  playSound('transfer')

  // Initialize transfer game
  const playerClass = parseInt(gameState.player.id[0])
  const robotClass = parseInt(robot.id[0])

  // Generate circuit layout
  const numWires = 6 + Math.max(playerClass, robotClass)
  const wires = []

  for (let i = 0; i < numWires; i++) {
    const side = Math.random() < 0.5 ? 'left' : 'right'
    const pulse = Math.random() < 0.4
    wires.push({
      side,
      y: (i + 1) / (numWires + 1),
      active: false,
      pulse,
      pulsePos: pulse ? Math.random() : 0,
      pulseDir: Math.random() < 0.5 ? 1 : -1,
      speed: 0.5 + Math.random() * 0.5
    })
  }

  transferState = {
    wires,
    playerLights: 0,
    enemyLights: 0,
    timer: 5.0,
    playerCursor: 0.5,
    enemyCursor: 0.5,
    playerSide: 'left',
    phase: 'playing' // 'playing', 'won', 'lost'
  }

  // Update modal display
  document.getElementById('your-droid').textContent = gameState.player.id
  document.getElementById('enemy-droid').textContent = robot.id
  transferModal.classList.add('active')

  // Start transfer game loop
  requestAnimationFrame(updateTransfer)
}

function updateTransfer(timestamp) {
  if (!gameState.inTransfer || !transferState) return

  const dt = 1/60

  // Update timer
  transferState.timer -= dt
  document.getElementById('transfer-timer').textContent = transferState.timer.toFixed(1)

  // Update pulses on wires
  for (const wire of transferState.wires) {
    if (wire.pulse) {
      wire.pulsePos += wire.pulseDir * wire.speed * dt
      if (wire.pulsePos <= 0 || wire.pulsePos >= 1) {
        wire.pulseDir *= -1
        wire.pulsePos = Math.max(0, Math.min(1, wire.pulsePos))
      }
    }
  }

  // Player input
  if (keys['ArrowUp'] || keys['KeyW']) {
    transferState.playerCursor -= 2 * dt
  }
  if (keys['ArrowDown'] || keys['KeyS']) {
    transferState.playerCursor += 2 * dt
  }
  transferState.playerCursor = Math.max(0, Math.min(1, transferState.playerCursor))

  // Enemy AI movement
  const targetWire = transferState.wires.find(w => w.side === 'right' && !w.active)
  if (targetWire) {
    const diff = targetWire.y - transferState.enemyCursor
    transferState.enemyCursor += Math.sign(diff) * 1.5 * dt * (parseInt(gameState.transferTarget.id[0]) / 5)
  }

  // Check wire activation
  if (firePressed || keys['Space']) {
    for (const wire of transferState.wires) {
      if (!wire.active) {
        const playerDist = Math.abs(wire.y - transferState.playerCursor)
        if (playerDist < 0.08 && wire.side === 'left') {
          wire.active = true
          wire.side = 'player'
          transferState.playerLights++
          playSound('pickup')
        }
      }
    }
  }

  // Enemy activates wires
  for (const wire of transferState.wires) {
    if (!wire.active && wire.side === 'right') {
      const enemyDist = Math.abs(wire.y - transferState.enemyCursor)
      if (enemyDist < 0.08 && Math.random() < 0.02 * parseInt(gameState.transferTarget.id[0])) {
        wire.active = true
        wire.side = 'enemy'
        transferState.enemyLights++
      }
    }
  }

  // Update display
  document.getElementById('your-lights').textContent = transferState.playerLights
  document.getElementById('enemy-lights').textContent = transferState.enemyLights

  // Draw transfer game
  drawTransfer()

  // Check end conditions
  if (transferState.timer <= 0) {
    endTransfer()
    return
  }

  requestAnimationFrame(updateTransfer)
}

function drawTransfer() {
  const width = transferCanvas.width
  const height = transferCanvas.height

  transferCtx.fillStyle = '#000'
  transferCtx.fillRect(0, 0, width, height)

  // Draw wires
  for (const wire of transferState.wires) {
    const y = wire.y * height

    // Wire color based on state
    if (wire.active) {
      transferCtx.strokeStyle = wire.side === 'player' ? '#00ff00' : '#ff0000'
    } else {
      transferCtx.strokeStyle = wire.side === 'left' ? '#004400' : '#440000'
    }

    transferCtx.lineWidth = 3
    transferCtx.beginPath()
    transferCtx.moveTo(0, y)
    transferCtx.lineTo(width, y)
    transferCtx.stroke()

    // Draw pulse if active
    if (wire.pulse && !wire.active) {
      const pulseX = wire.pulsePos * width
      transferCtx.fillStyle = wire.side === 'left' ? '#00ff00' : '#ff0000'
      transferCtx.beginPath()
      transferCtx.arc(pulseX, y, 5, 0, Math.PI * 2)
      transferCtx.fill()
    }
  }

  // Draw center divider
  transferCtx.strokeStyle = '#444'
  transferCtx.lineWidth = 2
  transferCtx.beginPath()
  transferCtx.moveTo(width / 2, 0)
  transferCtx.lineTo(width / 2, height)
  transferCtx.stroke()

  // Draw player cursor (left side)
  const playerY = transferState.playerCursor * height
  transferCtx.fillStyle = '#00ff00'
  transferCtx.beginPath()
  transferCtx.moveTo(20, playerY - 10)
  transferCtx.lineTo(40, playerY)
  transferCtx.lineTo(20, playerY + 10)
  transferCtx.closePath()
  transferCtx.fill()

  // Draw enemy cursor (right side)
  const enemyY = transferState.enemyCursor * height
  transferCtx.fillStyle = '#ff0000'
  transferCtx.beginPath()
  transferCtx.moveTo(width - 20, enemyY - 10)
  transferCtx.lineTo(width - 40, enemyY)
  transferCtx.lineTo(width - 20, enemyY + 10)
  transferCtx.closePath()
  transferCtx.fill()
}

function endTransfer() {
  const won = transferState.playerLights > transferState.enemyLights

  if (won) {
    playSound('transferWin')

    // Take over the robot!
    const robot = gameState.transferTarget
    gameState.player.id = robot.id
    gameState.player.hp = robot.hp
    gameState.player.maxHp = robot.maxHp

    // Remove the robot
    const index = gameState.robots.indexOf(robot)
    if (index !== -1) {
      gameState.robots.splice(index, 1)
    }

    gameState.score += parseInt(robot.id[0]) * 200
  } else {
    playSound('transferLose')

    // Take damage on failed transfer
    gameState.player.hp -= 30
    if (gameState.player.hp <= 0) {
      gameOver()
      return
    }
  }

  // Clean up transfer state
  gameState.inTransfer = false
  gameState.transferTarget = null
  transferState = null
  transferModal.classList.remove('active')
  gameState.running = true

  updateUI()
}

// ============================================
// RENDERING
// ============================================

function render() {
  // Set canvas size
  canvas.width = VIEWPORT_WIDTH * TILE_SIZE
  canvas.height = VIEWPORT_HEIGHT * TILE_SIZE

  // Clear
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  // Calculate view offset (center on player)
  const viewX = Math.max(0, Math.min(MAP_WIDTH - VIEWPORT_WIDTH,
    Math.floor(gameState.player.x - VIEWPORT_WIDTH / 2)))
  const viewY = Math.max(0, Math.min(MAP_HEIGHT - VIEWPORT_HEIGHT,
    Math.floor(gameState.player.y - VIEWPORT_HEIGHT / 2)))

  // Draw map
  for (let y = 0; y < VIEWPORT_HEIGHT; y++) {
    for (let x = 0; x < VIEWPORT_WIDTH; x++) {
      const mapX = x + viewX
      const mapY = y + viewY

      if (mapX >= MAP_WIDTH || mapY >= MAP_HEIGHT) continue

      const tile = gameState.map[mapY][mapX]
      const screenX = x * TILE_SIZE
      const screenY = y * TILE_SIZE

      switch (tile) {
        case TILE.FLOOR:
          ctx.fillStyle = '#1a1a2e'
          ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE)
          // Grid pattern
          ctx.strokeStyle = '#2a2a4e'
          ctx.strokeRect(screenX, screenY, TILE_SIZE, TILE_SIZE)
          break
        case TILE.WALL:
          ctx.fillStyle = '#4a4a6e'
          ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE)
          // 3D effect
          ctx.fillStyle = '#6a6a8e'
          ctx.fillRect(screenX, screenY, TILE_SIZE - 2, 2)
          ctx.fillRect(screenX, screenY, 2, TILE_SIZE - 2)
          ctx.fillStyle = '#2a2a4e'
          ctx.fillRect(screenX + TILE_SIZE - 2, screenY + 2, 2, TILE_SIZE - 2)
          ctx.fillRect(screenX + 2, screenY + TILE_SIZE - 2, TILE_SIZE - 2, 2)
          break
        case TILE.DOOR:
          ctx.fillStyle = '#1a1a2e'
          ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE)
          ctx.fillStyle = '#8080a0'
          ctx.fillRect(screenX + 6, screenY + 2, 4, TILE_SIZE - 4)
          break
        case TILE.LIFT:
          ctx.fillStyle = '#1a1a2e'
          ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE)
          // Lift indicator
          ctx.fillStyle = '#ffff00'
          ctx.beginPath()
          ctx.moveTo(screenX + TILE_SIZE / 2, screenY + 2)
          ctx.lineTo(screenX + TILE_SIZE - 2, screenY + TILE_SIZE - 2)
          ctx.lineTo(screenX + 2, screenY + TILE_SIZE - 2)
          ctx.closePath()
          ctx.fill()
          break
        case TILE.CONSOLE:
          ctx.fillStyle = '#1a1a2e'
          ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE)
          // Console screen
          ctx.fillStyle = '#004400'
          ctx.fillRect(screenX + 2, screenY + 2, TILE_SIZE - 4, TILE_SIZE - 6)
          ctx.fillStyle = '#00ff00'
          ctx.fillRect(screenX + 4, screenY + 4, TILE_SIZE - 8, 2)
          break
      }
    }
  }

  // Draw robots
  for (const robot of gameState.robots) {
    const screenX = (robot.x - viewX) * TILE_SIZE
    const screenY = (robot.y - viewY) * TILE_SIZE

    if (screenX < -TILE_SIZE || screenX >= canvas.width + TILE_SIZE ||
        screenY < -TILE_SIZE || screenY >= canvas.height + TILE_SIZE) {
      continue
    }

    const robotDef = ROBOT_CLASSES[robot.id]

    // Robot body
    ctx.fillStyle = robotDef.color
    ctx.beginPath()
    ctx.arc(screenX + TILE_SIZE / 2, screenY + TILE_SIZE / 2, TILE_SIZE / 2 - 2, 0, Math.PI * 2)
    ctx.fill()

    // Robot ID
    ctx.fillStyle = '#000'
    ctx.font = 'bold 8px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(robot.id, screenX + TILE_SIZE / 2, screenY + TILE_SIZE / 2)

    // Health bar
    const hpPercent = robot.hp / robot.maxHp
    ctx.fillStyle = '#400'
    ctx.fillRect(screenX, screenY - 4, TILE_SIZE, 3)
    ctx.fillStyle = hpPercent > 0.5 ? '#0f0' : hpPercent > 0.25 ? '#ff0' : '#f00'
    ctx.fillRect(screenX, screenY - 4, TILE_SIZE * hpPercent, 3)
  }

  // Draw player
  const player = gameState.player
  const playerScreenX = (player.x - viewX) * TILE_SIZE
  const playerScreenY = (player.y - viewY) * TILE_SIZE
  const playerDef = ROBOT_CLASSES[player.id]

  // Player body with glow
  ctx.shadowColor = playerDef.color
  ctx.shadowBlur = 10
  ctx.fillStyle = playerDef.color
  ctx.beginPath()
  ctx.arc(playerScreenX + TILE_SIZE / 2, playerScreenY + TILE_SIZE / 2, TILE_SIZE / 2 - 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.shadowBlur = 0

  // Player ID
  ctx.fillStyle = '#000'
  ctx.font = 'bold 8px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(player.id, playerScreenX + TILE_SIZE / 2, playerScreenY + TILE_SIZE / 2)

  // Direction indicator
  const dirOffsets = [
    { x: TILE_SIZE / 2 + 4, y: 0 },
    { x: 0, y: TILE_SIZE / 2 + 4 },
    { x: -TILE_SIZE / 2 - 4, y: 0 },
    { x: 0, y: -TILE_SIZE / 2 - 4 }
  ]
  const dir = dirOffsets[player.facing]
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(playerScreenX + TILE_SIZE / 2 + dir.x, playerScreenY + TILE_SIZE / 2 + dir.y, 2, 0, Math.PI * 2)
  ctx.fill()

  // Draw bullets
  for (const bullet of gameState.bullets) {
    const screenX = (bullet.x - viewX) * TILE_SIZE
    const screenY = (bullet.y - viewY) * TILE_SIZE

    ctx.fillStyle = bullet.owner === 'player' ? '#00ffff' : '#ff6060'
    ctx.beginPath()
    ctx.arc(screenX, screenY, 3, 0, Math.PI * 2)
    ctx.fill()
  }

  // Draw particles
  for (const p of gameState.particles) {
    const screenX = (p.x - viewX) * TILE_SIZE
    const screenY = (p.y - viewY) * TILE_SIZE

    ctx.globalAlpha = p.life
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(screenX, screenY, 2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

// ============================================
// GAME LOOP
// ============================================

let lastTime = 0

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - lastTime) / 1000, 0.1)
  lastTime = timestamp

  if (gameState.running && !gameState.inTransfer) {
    updatePlayer(dt)
    updateRobots(dt)
    updateBullets(dt)
    updateParticles(dt)
    updateUI()
  }

  render()
  requestAnimationFrame(gameLoop)
}

// Game over
function gameOver() {
  gameState.running = false

  // Update best score
  if (gameState.score > gameState.best) {
    gameState.best = gameState.score
    localStorage.setItem('paradroid-best', gameState.best)
  }

  // Try to publish score
  const user = getCurrentUser()
  if (user) {
    publishScore(gameState.score).catch(err => {
      console.error('Failed to publish score:', err)
    })
  }

  showMessage(`Game Over! Score: ${gameState.score}`)
  updateLeaderboard()
}

// Victory
function victory() {
  gameState.running = false
  gameState.score += 10000 // Bonus for completing all decks

  // Update best score
  if (gameState.score > gameState.best) {
    gameState.best = gameState.score
    localStorage.setItem('paradroid-best', gameState.best)
  }

  // Try to publish score
  const user = getCurrentUser()
  if (user) {
    publishScore(gameState.score).catch(err => {
      console.error('Failed to publish score:', err)
    })
  }

  showMessage(`Victory! All decks cleared! Score: ${gameState.score}`)
  updateLeaderboard()
}

// ============================================
// LEADERBOARD
// ============================================

async function updateLeaderboard() {
  leaderboardList.innerHTML = '<li class="loading">Loading...</li>'

  try {
    const scores = await fetchLeaderboard(10)

    if (scores.length === 0) {
      leaderboardList.innerHTML = '<li class="empty">No scores yet</li>'
      return
    }

    // Fetch metadata for all pubkeys
    const pubkeys = scores.map(s => s.pubkey)
    const metadata = await fetchMetadata(pubkeys)

    leaderboardList.innerHTML = scores.map((entry, i) => {
      const meta = metadata.get(entry.pubkey)
      const displayName = meta?.name || formatPubkey(entry.pubkey)
      const profileUrl = `https://nostr.rocks/users/${entry.pubkey}`

      return `
        <li>
          <span class="rank">${i + 1}.</span>
          <a href="${profileUrl}" target="_blank" class="player">${displayName}</a>
          <span class="score">${entry.score}</span>
        </li>
      `
    }).join('')
  } catch (err) {
    console.error('Failed to fetch leaderboard:', err)
    leaderboardList.innerHTML = '<li class="error">Failed to load</li>'
  }
}

// ============================================
// LOGIN
// ============================================

function updateLoginButton() {
  const user = getCurrentUser()
  if (user) {
    loginBtn.textContent = formatPubkey(user.pubkey)
    loginBtn.classList.add('logged-in')
  } else {
    loginBtn.textContent = 'Login'
    loginBtn.classList.remove('logged-in')
  }
}

// ============================================
// EVENT LISTENERS
// ============================================

// Keyboard
document.addEventListener('keydown', e => {
  keys[e.code] = true
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault()
  }
  if (e.code === 'Space' || e.code === 'KeyF') {
    firePressed = true
  }
})

document.addEventListener('keyup', e => {
  keys[e.code] = false
  if (e.code === 'Space' || e.code === 'KeyF') {
    firePressed = false
  }
})

// Mobile controls
const btnUp = document.getElementById('btn-up')
const btnDown = document.getElementById('btn-down')
const btnLeft = document.getElementById('btn-left')
const btnRight = document.getElementById('btn-right')
const btnFire = document.getElementById('btn-fire')

function setupMobileButton(btn, keyCode) {
  btn.addEventListener('touchstart', e => {
    e.preventDefault()
    keys[keyCode] = true
    initAudio()
  })
  btn.addEventListener('touchend', e => {
    e.preventDefault()
    keys[keyCode] = false
  })
  btn.addEventListener('mousedown', () => { keys[keyCode] = true; initAudio() })
  btn.addEventListener('mouseup', () => { keys[keyCode] = false })
  btn.addEventListener('mouseleave', () => { keys[keyCode] = false })
}

setupMobileButton(btnUp, 'ArrowUp')
setupMobileButton(btnDown, 'ArrowDown')
setupMobileButton(btnLeft, 'ArrowLeft')
setupMobileButton(btnRight, 'ArrowRight')

btnFire.addEventListener('touchstart', e => {
  e.preventDefault()
  firePressed = true
  initAudio()
})
btnFire.addEventListener('touchend', e => {
  e.preventDefault()
  firePressed = false
})
btnFire.addEventListener('mousedown', () => { firePressed = true; initAudio() })
btnFire.addEventListener('mouseup', () => { firePressed = false })
btnFire.addEventListener('mouseleave', () => { firePressed = false })

// Prevent pull-to-refresh
document.body.addEventListener('touchmove', e => {
  if (e.target.closest('.game-wrapper')) {
    e.preventDefault()
  }
}, { passive: false })

// Game buttons
newGameBtn.addEventListener('click', () => {
  initAudio()
  initGame()
})

playAgainBtn.addEventListener('click', () => {
  initGame()
})

// Login
loginBtn.addEventListener('click', () => {
  const user = getCurrentUser()
  if (user) {
    logout()
    updateLoginButton()
  } else {
    loginModal.classList.add('active')
  }
})

document.getElementById('close-modal').addEventListener('click', () => {
  loginModal.classList.remove('active')
})

document.getElementById('login-extension').addEventListener('click', async () => {
  try {
    await loginWithExtension()
    loginModal.classList.remove('active')
    updateLoginButton()
    updateLeaderboard()
  } catch (err) {
    alert(err.message)
  }
})

document.getElementById('login-privkey').addEventListener('click', async () => {
  const key = document.getElementById('privkey-input').value
  try {
    await loginWithPrivkey(key)
    loginModal.classList.remove('active')
    document.getElementById('privkey-input').value = ''
    updateLoginButton()
    updateLeaderboard()
  } catch (err) {
    alert(err.message)
  }
})

refreshLeaderboardBtn.addEventListener('click', updateLeaderboard)

// ============================================
// INIT
// ============================================

// Set transfer canvas size
transferCanvas.width = 300
transferCanvas.height = 200

// Initialize
bestEl.textContent = gameState.best
updateLoginButton()
updateLeaderboard()
initGame()
requestAnimationFrame(gameLoop)
