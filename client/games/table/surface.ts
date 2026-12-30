import {
  CanvasTexture, CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, TorusGeometry, type Object3D,
} from 'three'
import { createTea } from './props'
import { Parts } from './interior'

export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function plaque(map: CanvasTexture, w: number, h: number) {
  return new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, alphaTest: .35 }))
}

export function place<T extends Object3D>(parent: Object3D, item: T, x: number, y: number, z: number) {
  parent.add(item)
  item.position.set(x, y, z)
  return item
}

export function clearGroup(group: Object3D) {
  group.traverse(obj => {
    if (!(obj instanceof Mesh)) return
    obj.geometry.dispose()
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const material of materials) {
      material.map?.dispose()
      material.dispose()
    }
  })
  group.clear()
}

// 桌面的软阴影只需一张小贴图，不渲染额外的阴影通道。
function shadowTexture() {
  return paint(64, 64, c => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, '#230f0d')
    g.addColorStop(.48, '#230f0d95')
    g.addColorStop(1, '#230f0d00')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
}

// 只复用离屏画布。不同桌面组可独立释放贴图，Three.js 会按相同的 source 合并上传。
let shadow: CanvasTexture | undefined
export function shade(parent: Object3D, x: number, z: number, width: number, depth: number, opacity = .45) {
  shadow ??= shadowTexture()
  const mat = new MeshBasicMaterial({ map: shadow.clone(), transparent: true, opacity, depthWrite: false })
  const mesh = place(parent, new Mesh(new PlaneGeometry(width, depth), mat), x, .009, z)
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

function surface(poker: boolean) {
  return paint(1024, 1024, c => {
    // 木板和毛毡纹理由一次离屏绘制生成。圆形桌布上留出绣线和花纹的位置。
    const light = c.createRadialGradient(445, 410, 50, 470, 485, 550)
    light.addColorStop(0, poker ? '#347665' : '#e2ac78')
    light.addColorStop(.84, poker ? '#1b5147' : '#c18553')
    light.addColorStop(1, poker ? '#10302f' : '#92533a')
    c.fillStyle = light
    c.fillRect(0, 0, 1024, 1024)
    if (!poker) {
      for (let i = 0; i < 12; i++) {
        const y = i * 92
        c.fillStyle = '#67301838'
        c.fillRect(0, y, 1024, 2)
        c.fillStyle = '#ffeacc40'
        c.fillRect(0, y + 2, 1024, 2)
        for (let j = 0; j < 10; j++) {
          const a = (i * 83 + j * 333) % 1050, b = y + 12 + 7 * j
          c.strokeStyle = j % 2 ? '#97543127' : '#ffddb429'
          c.lineWidth = 2
          c.beginPath()
          c.moveTo(a - 140, b)
          c.bezierCurveTo(a - 55, b + 6, a + 35, b - 11, a + 122, b)
          c.stroke()
        }
      }
    }
    c.translate(512, 512)
    for (const r of (poker ? [473, 466, 376, 370] : [489, 479, 340, 332, 323])) {
      c.beginPath()
      c.arc(0, 0, r, 0, Math.PI * 2)
      if (!poker && r === 340) {
        c.fillStyle = '#3f201946'
        c.fill()
      }
      if (!poker && r === 332) {
        const cloth = c.createRadialGradient(-45, -65, 50, 0, 0, 350)
        cloth.addColorStop(0, '#a8b789')
        cloth.addColorStop(1, '#748d6a')
        c.fillStyle = cloth
        c.fill()
      }
      c.setLineDash(r === 323 || r === 376 ? [7, 6] : [])
      c.lineWidth = r === 340 ? 4 : 2.6
      c.strokeStyle = poker ? '#e3bc7785' : '#ffedb995'
      c.stroke()
    }
    for (let i = 0; i < 32; i++) {
      c.rotate(Math.PI / 16)
      c.fillStyle = poker ? '#efd8966b' : '#ffefbe8a'
      c.font = 'bold 22px "Segoe UI Symbol",sans-serif'
      c.textAlign = 'center'
      c.fillText(poker ? '♠♥♣♦'[i % 4] : '✦', 0, poker ? -414 : -292)
    }
    // 稀疏的纤维纹理能柔化大块纯色，避免高频重复图案产生摩尔纹。
    for (let i = 0; i < 20000; i++) {
      c.fillStyle = i % 2 ? '#270e0910' : '#fffae519'
      c.fillRect(Math.random() * 1024 - 512, Math.random() * 1024 - 512, 2, 1)
    }
  })
}

export function tabletop(poker: boolean) {
  const group = new Group()
  const wood = new Parts()
  wood.add(new CylinderGeometry(3.05, 2.94, .27, 64), poker ? 0x5e3531 : 0x9f572e, 0, -.15, 0, 1, 1, 1)
  wood.add(new CylinderGeometry(3.065, 3.065, .038, 64), poker ? 0xdfa556 : 0xffce81, 0, -.079, 0, 1, 1, 1)
  group.add(wood.mesh())
  const cloth = new Mesh(new CircleGeometry(3.04, 80), new MeshBasicMaterial({ map: surface(poker) }))
  cloth.rotation.x = -Math.PI / 2
  group.add(cloth)
  const rail = new Mesh(new TorusGeometry(3.02, poker ? .087 : .04, 8, 72),
    new MeshLambertMaterial({ color: poker ? 0x633539 : 0xb07448 }))
  rail.rotation.x = -Math.PI / 2
  group.add(rail)
  const tea = place(group, createTea(poker), poker ? -2.03 : -1.88, 0, .86)
  tea.rotation.y = .29
  tea.scale.setScalar(1.2)
  shade(group, tea.position.x, .9, 1.55, .94)
  return group
}
