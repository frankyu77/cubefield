import * as THREE from 'three'
import { cubeAt, type RunState } from '../sim/index.ts'

const SKY_COLOR = 0x0b1026
const GROUND_COLOR = 0x1a2350
const SHIP_COLOR = 0x5ee6d0
const CUBE_COLOR = 0xff7a59

/** How many cell rows ahead of the ship are drawn, and how many behind (still on screen past the ship). */
const ROWS_AHEAD = 60
const ROWS_BEHIND = 2
/** How many cell columns are drawn to each side of the ship. */
const COLUMNS_EACH_SIDE = 20

const CAMERA_FOV_DEGREES = 70
const CAMERA_HEIGHT = 2.2
/** How far behind the ship the camera sits. */
const CAMERA_DISTANCE_BEHIND = 6
/** How far ahead of the ship the camera looks. */
const CAMERA_LOOK_AHEAD = 20
const CAMERA_NEAR = 0.1
/** The ground is a large plane that slides sideways with the camera, so it never runs out. */
const GROUND_SIZE = 2000

/** Ship model: a flat three-sided wedge pointing down the field. */
const SHIP_LENGTH = 1.6
const SHIP_HALF_WIDTH = 0.6
const SHIP_FLATTEN = 0.35
const SHIP_HOVER_HEIGHT = 0.3

export interface View {
  /** Draws the run, blending `alpha` (0..1) of the way from `previous` to `current`. Reads state only. */
  draw(previous: RunState, current: RunState, alpha: number): void
  dispose(): void
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function createView(container: HTMLElement): View {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(SKY_COLOR)
  scene.add(new THREE.HemisphereLight(0xbfd4ff, GROUND_COLOR, 1.2))
  const sun = new THREE.DirectionalLight(0xffffff, 1.6)
  sun.position.set(-3, 8, 4)
  scene.add(sun)

  // The far limit depends on the run's cell size, so it is set on the first draw.
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEGREES, window.innerWidth / window.innerHeight, CAMERA_NEAR)
  let farLimitForCellSize: number | undefined

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), new THREE.MeshLambertMaterial({ color: GROUND_COLOR }))
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)

  const shipGeometry = new THREE.ConeGeometry(SHIP_HALF_WIDTH, SHIP_LENGTH, 3)
  shipGeometry.rotateX(-Math.PI / 2) // point the tip down the field (-z)
  shipGeometry.scale(1, SHIP_FLATTEN, 1)
  const ship = new THREE.Mesh(shipGeometry, new THREE.MeshLambertMaterial({ color: SHIP_COLOR, emissive: SHIP_COLOR, emissiveIntensity: 0.25 }))
  ship.position.y = SHIP_HOVER_HEIGHT
  scene.add(ship)

  const rows = ROWS_AHEAD + ROWS_BEHIND + 1
  const columns = COLUMNS_EACH_SIDE * 2 + 1
  // A unit box, scaled per instance to each cube's footprint, so the view needs no sizes up front.
  const cubes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: CUBE_COLOR }),
    rows * columns,
  )
  cubes.frustumCulled = false // instances span the whole field; the mesh's own bounds don't
  scene.add(cubes)
  const placement = new THREE.Matrix4()
  const cubeScale = new THREE.Vector3()
  const cubePosition = new THREE.Vector3()
  const noRotation = new THREE.Quaternion()

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  }
  window.addEventListener('resize', onResize)

  return {
    draw(previous, current, alpha) {
      const distance = lerp(previous.distance, current.distance, alpha)
      const shipX = lerp(previous.shipX, current.shipX, alpha)
      const tilt = lerp(previous.tilt, current.tilt, alpha)
      const { cellSize } = current.config

      if (farLimitForCellSize !== cellSize) {
        // The furthest drawn row's far face is at most ROWS_AHEAD + 1 cells ahead of the
        // ship; reach two cells past that, measured from the camera behind the ship.
        camera.far = (ROWS_AHEAD + 3) * cellSize + CAMERA_DISTANCE_BEHIND
        camera.updateProjectionMatrix()
        farLimitForCellSize = cellSize
      }

      // The ship sits at depth 0; a cube's distance ahead becomes depth -z on screen (ADR 0001).
      ship.position.x = shipX
      ship.rotation.z = -tilt // positive tilt (moving right) leans the ship right

      camera.position.set(shipX, CAMERA_HEIGHT, CAMERA_DISTANCE_BEHIND)
      camera.lookAt(shipX, 0, -CAMERA_LOOK_AHEAD)
      ground.position.x = shipX

      const firstRow = Math.floor(distance / cellSize) - ROWS_BEHIND
      const firstColumn = Math.floor(shipX / cellSize) - COLUMNS_EACH_SIDE
      let count = 0
      for (let cz = firstRow; cz < firstRow + rows; cz++) {
        for (let cx = firstColumn; cx < firstColumn + columns; cx++) {
          const cube = cubeAt(current.seed, cx, cz, current.config)
          if (!cube) continue
          const size = cube.halfSize * 2
          cubeScale.set(size, size, size)
          cubePosition.set(cube.x, cube.halfSize, -(cube.z - distance))
          placement.compose(cubePosition, noRotation, cubeScale)
          cubes.setMatrixAt(count++, placement)
        }
      }
      cubes.count = count
      cubes.instanceMatrix.needsUpdate = true

      renderer.render(scene, camera)
    },
    dispose() {
      window.removeEventListener('resize', onResize)
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
