import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { bounds, materials, type Room, type Simulation } from '../engine/model'
import { heatCanvas, type HeatBand } from './heatmap'
import type { Selection } from './Floorplan'
import { useLocale } from '../locale'

type Props = { room: Room; result?: Simulation; heat: boolean; rays: boolean; band: HeatBand; zoom: number; select: (s: Selection) => void }
type Runtime = { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; orbit: OrbitControls; group: THREE.Group; walls: THREE.Mesh[]; center: THREE.Vector3 }

function dispose(group: THREE.Group) {
  group.traverse(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments || object instanceof THREE.GridHelper) {
      object.geometry.dispose()
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material instanceof THREE.MeshBasicMaterial || material instanceof THREE.MeshStandardMaterial) material.map?.dispose()
        material.dispose()
      }
    }
  })
  group.clear()
}
export default function Room3D({ room, result, heat, rays, band, zoom, select }: Props) {
  const { t } = useLocale()
  const ref = useRef<HTMLDivElement>(null), runtime = useRef<Runtime | null>(null), choose = useRef(select)
  const [failed, setFailed] = useState(false)
  choose.current = select
  const box = bounds(room.points)
  const dimension = Math.max(box[2] - box[0], box[3] - box[1], room.height)
  useEffect(() => {
    const container = ref.current
    if (!container) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) } catch { setFailed(true); return }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.append(renderer.domElement)
    const scene = new THREE.Scene(), group = new THREE.Group()
    scene.add(group, new THREE.HemisphereLight(0xe5dafa, 0x403951, 2.25))
    const sun = new THREE.DirectionalLight(0xf4e8ff, 2.2)
    sun.position.set(4, 9, 3)
    scene.add(sun)
    const camera = new THREE.PerspectiveCamera(38, 1, .05, 150)
    const orbit = new OrbitControls(camera, renderer.domElement)
    orbit.enableDamping = true
    orbit.maxPolarAngle = Math.PI * .49
    orbit.minDistance = 1
    orbit.maxDistance = 65
    runtime.current = { renderer, scene, camera, orbit, group, walls: [], center: new THREE.Vector3() }
    const resize = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = container
      renderer.setSize(w, h)
      camera.aspect = w / Math.max(1, h)
      camera.updateProjectionMatrix()
    })
    resize.observe(container)
    let start: [number, number] = [0, 0]
    const down = (e: globalThis.PointerEvent) => { start = [e.clientX, e.clientY] }
    const up = (e: globalThis.PointerEvent) => {
      if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) return
      const r = renderer.domElement.getBoundingClientRect()
      const caster = new THREE.Raycaster()
      caster.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera)
      const hit = caster.intersectObjects(group.children, true).find(i => i.object.visible && i.object.userData.selection !== undefined && (e.shiftKey || i.object.userData.selection !== 'ceiling'))
      if (hit) choose.current(hit.object.userData.selection)
    }
    renderer.domElement.addEventListener('pointerdown', down)
    renderer.domElement.addEventListener('pointerup', up)
    renderer.setAnimationLoop(() => {
      orbit.update()
      for (const wall of runtime.current?.walls ?? []) {
        const { inward, midpoint } = wall.userData
        wall.visible = inward.dot(camera.position.clone().sub(midpoint)) >= -.02
      }
      renderer.render(scene, camera)
    })
    return () => {
      resize.disconnect()
      renderer.setAnimationLoop(null)
      orbit.dispose()
      dispose(group)
      renderer.dispose()
      renderer.domElement.remove()
      runtime.current = null
    }
  }, [])

  useEffect(() => {
    const state = runtime.current
    if (!state) return
    state.center.set((box[0] + box[2]) / 2, room.height * .27, (box[1] + box[3]) / 2)
    state.orbit.target.copy(state.center)
    state.camera.position.copy(state.center).add(new THREE.Vector3(.95, .93, 1.16).multiplyScalar(dimension))
    state.orbit.update()
  }, [box[0], box[1], box[2], box[3], room.height, dimension])

  useEffect(() => {
    const camera = runtime.current?.camera
    if (camera) { camera.zoom = zoom; camera.updateProjectionMatrix() }
  }, [zoom])

  useEffect(() => {
    const state = runtime.current
    if (!state) return
    const { group } = state
    dispose(group)
    state.walls = []
    const grid = new THREE.GridHelper(Math.ceil(dimension * 4), 56, 0x3b324f, 0x292438)
    grid.position.set((box[0] + box[2]) / 2, -.015, (box[1] + box[3]) / 2)
    group.add(grid)
    const shape = new THREE.Shape(room.points.map(([x, y]) => new THREE.Vector2(x, y)))
    const plane = new THREE.ShapeGeometry(shape)
    const floor = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ color: materials[room.floor].color, side: THREE.DoubleSide, roughness: .9 }))
    floor.rotation.x = Math.PI / 2
    floor.userData.selection = 'floor'
    group.add(floor)

    if (heat && result) {
      const [x0, y0, x1, y1] = result.grid.bounds
      const map = new THREE.CanvasTexture(heatCanvas(result.grid, room.points, band))
      map.flipY = false
      map.colorSpace = THREE.SRGBColorSpace
      const heatGeometry = plane.clone(), positions = heatGeometry.attributes.position, uv = heatGeometry.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (positions.getX(i) - x0) / (x1 - x0), (positions.getY(i) - y0) / (y1 - y0))
      const overlay = new THREE.Mesh(heatGeometry, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, transparent: true, opacity: .91 }))
      overlay.rotation.x = Math.PI / 2
      overlay.position.y = .014
      group.add(overlay)
    }

    const rim: number[] = []
    const inwardOffset = .08
    room.points.forEach(([x, y], i) => {
      const [bx, by] = room.points[(i + 1) % room.points.length]
      const length = Math.hypot(bx - x, by - y)
      const wall = new THREE.Mesh(new THREE.BoxGeometry(length, room.height, .075),
        new THREE.MeshStandardMaterial({ color: materials[room.walls[i]].color, roughness: .85 }))
      wall.rotation.y = -Math.atan2(by - y, bx - x)
      wall.position.set((x + bx) / 2, room.height / 2, (y + by) / 2)
      const inward = new THREE.Vector3(-(by - y) / length, 0, (bx - x) / length)
      wall.userData = { inward, midpoint: wall.position.clone(), selection: i }
      state.walls.push(wall)
      group.add(wall)
      rim.push(x, room.height, y, bx, room.height, by, x, 0, y, bx, 0, by, x, 0, y, x, room.height, y)
      for (const patch of room.treatments.filter(p => p.wall === i)) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry((patch.u1 - patch.u0) * length, (patch.z1 - patch.z0) * room.height, .11),
          new THREE.MeshStandardMaterial({ color: materials[patch.material].color, roughness: 1 }))
        mesh.position.set(((patch.u0 + patch.u1) / 2 - .5) * length, ((patch.z0 + patch.z1) / 2 - .5) * room.height, inwardOffset)
        wall.add(mesh)
      }
    })
    const edges = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rim, 3))
    group.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xb6a5ef, transparent: true, opacity: .46 })))
    const ceiling = new THREE.Mesh(plane.clone(), new THREE.MeshBasicMaterial({ color: materials[room.ceiling].color, side: THREE.DoubleSide, transparent: true, opacity: .06, depthWrite: false }))
    ceiling.rotation.x = Math.PI / 2
    ceiling.position.y = room.height
    ceiling.userData.selection = 'ceiling'
    group.add(ceiling)
    if (room.cloud) {
      const { cloud } = room
      const color = materials[cloud.material].color
      const width = box[2] - box[0], depth = box[3] - box[1]
      const cloudMesh = new THREE.Mesh(plane.clone(), new THREE.MeshBasicMaterial({
        color, side: THREE.DoubleSide, transparent: true, opacity: .20, depthWrite: false,
      }))
      // Cut the cloud rectangle against the actual ceiling mesh in the shader.
      const region = new THREE.Vector4(box[0] + cloud.x0 * width, box[1] + cloud.y0 * depth,
        box[0] + cloud.x1 * width, box[1] + cloud.y1 * depth)
      cloudMesh.material.onBeforeCompile = shader => {
        shader.uniforms.cloudRegion = { value: region }
        shader.vertexShader = 'varying vec2 roomPosition;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nroomPosition = position.xy;')
        shader.fragmentShader = 'varying vec2 roomPosition; uniform vec4 cloudRegion;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\nif (roomPosition.x < cloudRegion.x || roomPosition.y < cloudRegion.y || roomPosition.x > cloudRegion.z || roomPosition.y > cloudRegion.w) discard;')
      }
      cloudMesh.rotation.x = Math.PI / 2
      cloudMesh.position.y = room.height - .018
      group.add(cloudMesh)
    }

    for (const key of ['source', 'receiver'] as const) {
      const [x, y, z] = room[key], isSpeaker = key === 'source'
      const color = isSpeaker ? 0xf4b0f7 : 0x75f4d2
      const device = new THREE.Mesh(isSpeaker ? new THREE.BoxGeometry(.31, .45, .23) : new THREE.CapsuleGeometry(.085, .17),
        new THREE.MeshStandardMaterial({ color: 0x242034, emissive: color, emissiveIntensity: .21, roughness: .55 }))
      device.position.set(x, z, y)
      device.userData.selection = key
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(.018, .025, z), new THREE.MeshStandardMaterial({ color }))
      rod.position.set(x, z / 2, y)
      const marker = new THREE.Mesh(new THREE.TorusGeometry(.23, .018, 8, 28), new THREE.MeshBasicMaterial({ color }))
      marker.rotation.x = Math.PI / 2
      marker.position.set(x, .035, y)
      if (isSpeaker) {
        device.rotation.y = Math.atan2(room.receiver[0] - x, room.receiver[1] - y)
        for (const [dy, radius] of [[-.075, .09], [.09, .047]]) {
          const cone = new THREE.Mesh(new THREE.CircleGeometry(radius, 22), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))
          cone.position.set(0, dy, .118)
          device.add(cone)
        }
      }
      group.add(device, rod, marker)
    }
    if (rays && result) {
      const lines: number[] = []
      for (const path of result.paths) for (let i = 3; i < path.length; i += 3) lines.push(path[i - 3], path[i - 1], path[i - 2], path[i], path[i + 2], path[i + 1])
      const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
      group.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xe5acf9, transparent: true, opacity: .16, depthWrite: false })))
    }
  }, [room, heat, band, result, rays, dimension])

  return <div ref={ref} className="three-view" aria-label={t("Interactive 3D room view", "Interaktiv 3D xona ko‘rinishi")}>{failed && <div className="webgl-error">{t("WebGL is unavailable in this browser. Switch to Floor plan to continue editing.", "Bu brauzerda WebGL mavjud emas. Tahrirlash uchun xona rejasiga o‘ting.")}</div>}</div>
}
