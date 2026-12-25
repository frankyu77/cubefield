import * as THREE from 'three'
import { cubeAt, stageAt, type RunState } from '../sim/index.ts'
import { STAGE_PALETTES } from './palettes.ts'
import { COLUMNS_EACH_SIDE, ROWS_AHEAD, ROWS_BEHIND, SIDE_FADE_START_FRACTION } from './visible-window.ts'

const SHIP_COLOR = 0x5ee6d0

const CAMERA_FOV_DEGREES = 70
/** Extra field of view at top speed, scaled by how far speed has risen from the start speed. */
const CAMERA_FOV_WIDEN_DEGREES = 8
const CAMERA_HEIGHT = 2.2
/** How far behind the ship the camera sits. */
const CAMERA_DISTANCE_BEHIND = 6
/** How far ahead of the ship the camera looks. */
const CAMERA_LOOK_AHEAD = 20

/**
 * Tilt as drawn, visual only (the simulation is untouched): the ship tilts and the view tilts
 * the horizon with sideways velocity, eased in and out so motion looks fluid even though the
 * ship's velocity stops in a few hundredths of a second.
 */
const SHIP_TILT_RADIANS = 0.6 // at full sideways velocity
const HORIZON_TILT_RADIANS = 0.12
/** Time constant of the easing: the drawn tilt covers about 63% of a change in this long. */
const TILT_EASE_SECONDS = 0.12
const CAMERA_NEAR = 0.1
/** The ground is a large plane that slides sideways with the camera, so it never runs out. */
const GROUND_SIZE = 2000


/** Fog starts at this fraction of its far limit, where it becomes fully opaque. */
const FOG_NEAR_FRACTION = 0.35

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
const smoothstep = (t: number) => t * t * (3 - 2 * t)

/** Uniforms shared by every material the sideways fade applies to. */
interface SideFade {
  readonly centerX: { value: number }
  readonly start: { value: number }
  readonly end: { value: number }
  readonly color: { value: THREE.Color }
}

/** Blends a material toward the fade colour by its world-space sideways distance from the fade centre. */
function applySideFade(material: THREE.Material, fade: SideFade): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sideFadeCenterX = fade.centerX
    shader.uniforms.sideFadeStart = fade.start
    shader.uniforms.sideFadeEnd = fade.end
    shader.uniforms.sideFadeColor = fade.color
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSideFadeWorldX;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 sideFadeWorld = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          sideFadeWorld = instanceMatrix * sideFadeWorld;
        #endif
        vSideFadeWorldX = ( modelMatrix * sideFadeWorld ).x;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vSideFadeWorldX;
        uniform float sideFadeCenterX;
        uniform float sideFadeStart;
        uniform float sideFadeEnd;
        uniform vec3 sideFadeColor;`,
      )
      .replace(
        '#include <colorspace_fragment>',
        `gl_FragColor.rgb = mix( gl_FragColor.rgb, sideFadeColor, smoothstep( sideFadeStart, sideFadeEnd, abs( vSideFadeWorldX - sideFadeCenterX ) ) );
        #include <colorspace_fragment>`,
      )
  }
}

export function createView(container: HTMLElement): View {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const sky = new THREE.Color(STAGE_PALETTES[0].sky)
  scene.background = sky
  // Fog in the sky colour hides where the drawn field ends ahead; its distances follow the cell size.
  const fog = new THREE.Fog(sky)
  fog.color = sky // Fog copies its colour; share the sky's instead so the fog follows the blend
  scene.fog = fog
  // The light's ground colour follows the stage's ground colour (set each draw).
  const hemisphere = new THREE.HemisphereLight(0xbfd4ff, STAGE_PALETTES[0].ground, 1.2)
  scene.add(hemisphere)
  const sun = new THREE.DirectionalLight(0xffffff, 1.6)
  sun.position.set(-3, 8, 4)
  scene.add(sun)

  // The far limit depends on the run's cell size, so it is set on the first draw.
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEGREES, window.innerWidth / window.innerHeight, CAMERA_NEAR)
  let farLimitForCellSize: number | undefined
  /** Eased sideways velocity as a fraction of the maximum (-1..1): render-only state. */
  let easedTilt = 0
  let lastDrawAt: number | undefined

  const sideFade: SideFade = {
    centerX: { value: 0 },
    start: { value: 0 },
    end: { value: 0 },
    color: { value: sky }, // the same Color object, so the fade follows the sky as it blends
  }

  const groundMaterial = new THREE.MeshLambertMaterial({ color: STAGE_PALETTES[0].ground })
  applySideFade(groundMaterial, sideFade)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), groundMaterial)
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
  const cubeMaterial = new THREE.MeshLambertMaterial({ color: STAGE_PALETTES[0].cube })
  applySideFade(cubeMaterial, sideFade)
  const cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cubeMaterial, rows * columns)
  cubes.frustumCulled = false // instances span the whole field; the mesh's own bounds don't
  scene.add(cubes)
  const fromColor = new THREE.Color()
  const toColor = new THREE.Color()
  /** Sets `target` to the stage's colour, blending in from the previous stage's over its blend window. */
  const blendStageColor = (target: THREE.Color, key: 'sky' | 'ground' | 'cube', distance: number, current: RunState) => {
    const stage = stageAt(distance, current.config)
    // One palette per hand-picked stage (checked by palettes.test.ts), so stageAt's palette index applies directly.
    const count = current.config.stageDensities.length
    const to = STAGE_PALETTES[stage.palette]
    // The first stage has nothing to blend from.
    const from = stage.index === 0 ? to : STAGE_PALETTES[(stage.palette + count - 1) % count]
    target.lerpColors(fromColor.setHex(from[key]), toColor.setHex(to[key]), smoothstep(stage.progress))
  }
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
      const velocityX = lerp(previous.shipVelocityX, current.shipVelocityX, alpha)
      const { cellSize, startSpeed, topSpeed, maxLateralVelocity } = current.config

      // Ease the drawn tilt toward the current sideways velocity, frame-rate independently.
      const now = performance.now()
      const elapsed = lastDrawAt === undefined ? 0 : Math.min(0.1, (now - lastDrawAt) / 1000)
      lastDrawAt = now
      const target = Math.max(-1, Math.min(1, velocityX / maxLateralVelocity))
      easedTilt += (target - easedTilt) * (1 - Math.exp(-elapsed / TILT_EASE_SECONDS))

      if (farLimitForCellSize !== cellSize) {
        // The furthest drawn row's far face is at most ROWS_AHEAD + 1 cells ahead of the
        // ship; reach two cells past that, measured from the camera behind the ship.
        camera.far = (ROWS_AHEAD + 3) * cellSize + CAMERA_DISTANCE_BEHIND
        camera.updateProjectionMatrix()
        // Every row up to ROWS_AHEAD - 1 cells ahead is always drawn; the fog is opaque by there.
        fog.far = (ROWS_AHEAD - 1) * cellSize + CAMERA_DISTANCE_BEHIND
        fog.near = FOG_NEAR_FRACTION * fog.far
        farLimitForCellSize = cellSize
      }

      blendStageColor(sky, 'sky', distance, current)
      blendStageColor(groundMaterial.color, 'ground', distance, current)
      hemisphere.groundColor.copy(groundMaterial.color)
      blendStageColor(cubeMaterial.color, 'cube', distance, current)

      // The view widens a little as speed rises, which makes the speed felt.
      const speed = lerp(previous.speed, current.speed, alpha)
      const rise = topSpeed > startSpeed ? (speed - startSpeed) / (topSpeed - startSpeed) : 0
      const fov = CAMERA_FOV_DEGREES + CAMERA_FOV_WIDEN_DEGREES * Math.min(1, Math.max(0, rise))
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }

      // The ship sits at depth 0; a cube's distance ahead becomes depth -z on screen (ADR 0001).
      ship.position.x = shipX
      ship.rotation.z = -SHIP_TILT_RADIANS * easedTilt // moving right tilts the ship right

      camera.position.set(shipX, CAMERA_HEIGHT, CAMERA_DISTANCE_BEHIND)
      camera.lookAt(shipX, 0, -CAMERA_LOOK_AHEAD)
      camera.rotateZ(-HORIZON_TILT_RADIANS * easedTilt) // tilt the horizon the same way, more gently
      ground.position.x = shipX

      // The drawn columns always reach at least COLUMNS_EACH_SIDE cells from the ship on each
      // side, so fading out by that distance hides the edge of the drawn field.
      sideFade.centerX.value = shipX
      sideFade.end.value = COLUMNS_EACH_SIDE * cellSize
      sideFade.start.value = SIDE_FADE_START_FRACTION * sideFade.end.value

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
