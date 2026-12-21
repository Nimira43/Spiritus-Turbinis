// Vehicle shapes for the chase view. Each part is a side profile (u along the car,
// rear to front; z up) extruded across a width, which gives sloping bonnets, raked
// windscreens and rooflines from a handful of numbers. Profiles are drawn for a car
// 11 long and 6 wide, then scaled to the vehicle's real size.
//
// Profiles go anticlockwise (rear-bottom → front-bottom → up the front → back over the top).
// `roles` names what each profile edge is (body, glass...); missing entries are body.

const BASE_LENGTH = 11
const BASE_WIDTH = 6

const WHEEL_RADIUS = 0.95

function wheelProfile(u) {
  const points = []
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 4 + Math.PI / 8
    points.push([u + Math.cos(a) * WHEEL_RADIUS, WHEEL_RADIUS + Math.sin(a) * WHEEL_RADIUS])
  }
  return points
}

const wheels = (front, rear, halfTrack) =>
  [front, rear].flatMap((u) =>
    [-1, 1].map((side) => ({
      profile: wheelProfile(u),
      halfWidth: 0.45,
      centreS: side * halfTrack,
      role: 'tyre'
    }))
  )

const rearLights = (u, z0, z1) => [
  { u, facing: -1, s0: -2.8, s1: -1.8, z0, z1, role: 'tail' },
  { u, facing: -1, s0: 1.8, s1: 2.8, z0, z1, role: 'tail' },
  { u, facing: -1, s0: -1.0, s1: 1.0, z0: z0 - 0.75, z1: z0 - 0.1, role: 'plateRear' }
]

const headLights = (u, z0, z1) => [
  { u, facing: 1, s0: -2.7, s1: -1.7, z0, z1, role: 'head' },
  { u, facing: 1, s0: 1.7, s1: 2.7, z0, z1, role: 'head' },
  { u, facing: 1, s0: -0.9, s1: 0.9, z0: z0 - 0.7, z1: z0 - 0.1, role: 'plateFront' }
]

export const VEHICLE_MODELS = {
  saloon: {
    parts: [
      {
        profile: [[-5.5, 0.8], [5.5, 0.8], [5.5, 2.0], [5.2, 2.5], [2.2, 2.7], [-4.2, 2.7], [-5.3, 2.6], [-5.5, 2.2]],
        halfWidth: 3
      },
      {
        profile: [[-3.8, 2.7], [1.9, 2.7], [0.5, 4.4], [-2.6, 4.4]],
        halfWidth: 2.5,
        roles: [null, 'glass', null, 'glass'],
        sideRole: 'glass'
      },
      ...wheels(3.4, -3.4, 2.75)
    ],
    decals: [...rearLights(-5.5, 1.7, 2.3), ...headLights(5.5, 1.5, 1.95)]
  },

  hatchback: {
    parts: [
      {
        profile: [[-5.5, 0.8], [5.5, 0.8], [5.5, 2.0], [5.1, 2.5], [2.4, 2.7], [-5.3, 2.7], [-5.5, 2.4]],
        halfWidth: 3
      },
      {
        profile: [[-5.2, 2.7], [2.1, 2.7], [0.7, 4.5], [-4.6, 4.5]],
        halfWidth: 2.55,
        roles: [null, 'glass', null, 'glass'],
        sideRole: 'glass'
      },
      ...wheels(3.5, -3.6, 2.75)
    ],
    decals: [...rearLights(-5.5, 1.8, 2.4), ...headLights(5.5, 1.5, 1.95)]
  },

  estate: {
    parts: [
      {
        profile: [[-5.5, 0.8], [5.5, 0.8], [5.5, 2.0], [5.2, 2.5], [2.2, 2.7], [-5.4, 2.7], [-5.5, 2.5]],
        halfWidth: 3
      },
      {
        profile: [[-5.3, 2.7], [1.9, 2.7], [0.5, 4.4], [-5.1, 4.4]],
        halfWidth: 2.55,
        roles: [null, 'glass', null, 'glass'],
        sideRole: 'glass'
      },
      ...wheels(3.4, -3.5, 2.75)
    ],
    decals: [...rearLights(-5.5, 1.8, 2.5), ...headLights(5.5, 1.5, 1.95)]
  },

  van: {
    parts: [
      {
        profile: [[-5.5, 0.8], [5.5, 0.8], [5.5, 2.4], [4.7, 2.9], [3.5, 5.4], [-5.5, 5.4]],
        halfWidth: 3,
        roles: [null, null, null, 'glass']
      },
      ...wheels(3.7, -3.7, 2.75)
    ],
    decals: [...rearLights(-5.5, 1.6, 2.4), ...headLights(5.5, 1.6, 2.1)]
  },

  // The player's car: a low wedge, nose down, with a steep screen and a short tail
  wedge: {
    parts: [
      {
        profile: [[-5.5, 0.55], [5.5, 0.55], [5.6, 1.15], [1.0, 2.05], [-5.3, 2.45], [-5.5, 2.3]],
        halfWidth: 3.05
      },
      {
        profile: [[-3.4, 2.35], [1.2, 2.0], [-0.5, 3.55], [-2.3, 3.55]],
        halfWidth: 2.35,
        roles: [null, 'glass', null, 'glass'],
        sideRole: 'glass'
      },
      ...wheels(3.5, -3.5, 2.85)
    ],
    decals: [
      { u: -5.5, facing: -1, s0: -2.9, s1: -1.7, z0: 1.6, z1: 2.2, role: 'tail' },
      { u: -5.5, facing: -1, s0: 1.7, s1: 2.9, z0: 1.6, z1: 2.2, role: 'tail' },
      { u: -5.5, facing: -1, s0: -1.0, s1: 1.0, z0: 0.85, z1: 1.45, role: 'plateRear' },
      { u: 5.6, facing: 1, s0: -0.9, s1: 0.9, z0: 0.65, z1: 1.05, role: 'plateFront' }
    ]
  }
}

// Which models civilian traffic uses, and how often
const TRAFFIC_MIX = [
  ['saloon', 35],
  ['hatchback', 30],
  ['estate', 20],
  ['van', 15]
]
const MIX_TOTAL = TRAFFIC_MIX.reduce((sum, [, weight]) => sum + weight, 0)

export function trafficModelFor(id) {
  let roll = (Math.imul(id, 2654435761) >>> 0) % MIX_TOTAL
  for (const [name, weight] of TRAFFIC_MIX) {
    roll -= weight
    if (roll < 0) return name
  }
  return TRAFFIC_MIX[0][0]
}

// --- turning profiles into faces (done once per model and size) --------------

const faceCache = new Map()

function signedArea(profile) {
  let area = 0
  for (let i = 0; i < profile.length; i++) {
    const [u0, z0] = profile[i]
    const [u1, z1] = profile[(i + 1) % profile.length]
    area += u0 * z1 - u1 * z0
  }
  return area / 2
}

// Faces in local space: points are [u, s, z] (s = to the car's right); normal is [nu, ns, nz]
export function modelFaces(name, length, width) {
  const key = `${name}|${length}|${width}`
  const cached = faceCache.get(key)
  if (cached) return cached

  const model = VEHICLE_MODELS[name]
  const su = length / BASE_LENGTH
  const ss = width / BASE_WIDTH
  const faces = []

  for (const part of model.parts) {
    const profile = part.profile.map(([u, z]) => [u * su, z])
    const roles = part.roles ?? []
    if (signedArea(profile) < 0) throw new Error(`Vehicle profile in "${name}" must run anticlockwise`)
    const centre = (part.centreS ?? 0) * ss
    const hw = part.halfWidth * ss
    const sideRole = part.sideRole ?? part.role ?? 'body'

    // The two flat sides
    faces.push({ points: profile.map(([u, z]) => [u, centre + hw, z]), normal: [0, 1, 0], role: sideRole })
    faces.push({ points: profile.map(([u, z]) => [u, centre - hw, z]).reverse(), normal: [0, -1, 0], role: sideRole })

    // The band around the profile
    for (let i = 0; i < profile.length; i++) {
      const [u0, z0] = profile[i]
      const [u1, z1] = profile[(i + 1) % profile.length]
      const du = u1 - u0
      const dz = z1 - z0
      const len = Math.hypot(du, dz) || 1
      faces.push({
        points: [
          [u0, centre - hw, z0],
          [u1, centre - hw, z1],
          [u1, centre + hw, z1],
          [u0, centre + hw, z0]
        ],
        normal: [dz / len, 0, -du / len],
        role: roles[i] ?? part.role ?? 'body'
      })
    }
  }

  for (const decal of model.decals) {
    const u = decal.u * su + decal.facing * 0.06
    const s0 = decal.s0 * ss
    const s1 = decal.s1 * ss
    faces.push({
      points: [
        [u, s0, decal.z0],
        [u, s1, decal.z0],
        [u, s1, decal.z1],
        [u, s0, decal.z1]
      ],
      normal: [decal.facing, 0, 0],
      role: decal.role,
      decal: true
    })
  }

  faceCache.set(key, faces)
  return faces
}
