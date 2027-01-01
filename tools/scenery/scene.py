"""OutPost scenery: the lookout from the logo on its hill, rendered with Blender's Python module.

One scene, one camera, several times of day. Foreground and background are rendered as separate
plates so the page can slide content between them. Depth is saved too; grade.py adds the mist.

  uv run --python 3.13 --with bpy==5.3.1 --with numpy python scene.py OUT [dawn|dusk|night] [scale%] [samples]
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

OUT = Path(sys.argv[1]).resolve()
TIME = sys.argv[2] if len(sys.argv) > 2 else "dawn"
SCALE = int(sys.argv[3]) if len(sys.argv) > 3 else 40
SAMPLES = int(sys.argv[4]) if len(sys.argv) > 4 else 48
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(446634)

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene


# ---------- noise ----------
def value_noise(x, y, seed):
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    xf, yf = x - xi, y - yi
    u, v = xf * xf * xf * (xf * (xf * 6 - 15) + 10), yf * yf * yf * (yf * (yf * 6 - 15) + 10)

    def g(ix, iy, dx, dy):
        h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
        a = (h ^ (h >> 16)) / 0xFFFFFFFF * 2 * np.pi
        return np.cos(a) * dx + np.sin(a) * dy

    n00, n10 = g(xi, yi, xf, yf), g(xi + 1, yi, xf - 1, yf)
    n01, n11 = g(xi, yi + 1, xf, yf - 1), g(xi + 1, yi + 1, xf - 1, yf - 1)
    return ((n00 * (1 - u) + n10 * u) * (1 - v) + (n01 * (1 - u) + n11 * u) * v) * 1.5


def fbm(x, y, octaves=6, seed=0, ridged=False, gain=0.5):
    total, amp, f, prev = np.zeros_like(x), 0.5, 1.0, 1.0
    for o in range(octaves):
        n = value_noise(x * f, y * f, seed + o * 17)
        if ridged:
            n = np.clip(1 - np.abs(n), 0, 1) ** 2.2
            total += n * amp * prev
            prev = np.clip(n * 1.4, 0, 1)
        else:
            total += n * amp
        amp *= gain
        f *= 2.03
    return total


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


HUT = (7.1, 7.5)


def ground(x, y):
    """Near hill: low saddle in the middle, rocky shoulder left, the lookout's knoll right."""
    h = 0.35 * fbm(x * 0.16, y * 0.16, 5, 3) + 0.12 * fbm(x * 0.7, y * 0.7, 4, 9)
    h += 2.5 * np.exp(-(((x - HUT[0]) / 5.2) ** 2 + ((y - HUT[1]) / 5.0) ** 2))
    h += 2.1 * np.exp(-(((x + 11.5) / 5.0) ** 2 + ((y - 7.0) / 5.5) ** 2))
    h += 0.9 * np.exp(-(((x + 5.2) / 2.8) ** 2 + ((y - 9.0) / 4.0) ** 2))
    craggy = smooth(0.9, 2.6, h)
    h += craggy * 0.55 * (fbm(x * 0.45, y * 0.45, 6, 21, ridged=True) - 0.45)
    flat = np.exp(-(((x - HUT[0]) / 1.9) ** 2 + ((y - HUT[1]) / 1.9) ** 2))
    h = h * (1 - flat) + 2.55 * flat
    h -= 5.5 * smooth(13, 24, y)  # the crest falls away behind
    return h


def far(x, y):
    d = np.hypot(x, y)
    wx, wy = x + 60 * fbm(x * 0.004, y * 0.004, 3, 90), y + 60 * fbm(x * 0.004, y * 0.004, 3, 91)
    r = fbm(wx * 0.0036 + 3.1, wy * 0.0036, 6, 40, ridged=True, gain=0.44)
    detail = fbm(wx * 0.016, wy * 0.016, 4, 77, ridged=True, gain=0.42)
    h = (165 * r ** 1.25 + 15 * detail) * smooth(110, 620, d)
    valley = np.exp(-((x / (80 + y * 0.20)) ** 2))  # open valley under the headline
    return h * (1 - 0.62 * valley) - 30


def grid(name, fn, x0, x1, y0, y1, nx, ny):
    xs, ys = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny))
    zs = fn(xs, ys)
    assert np.isfinite(zs).all(), name
    v = np.stack([xs, ys, zs], -1).reshape(-1, 3)
    i = np.arange((ny - 1) * nx).reshape(ny - 1, nx)[:, :-1].ravel()
    faces = np.stack([i, i + 1, i + nx + 1, i + nx], -1)
    return mesh(name, v, faces)


def mesh(name, v, faces, smooth_shade=True):
    me = bpy.data.meshes.new(name)
    k = faces.shape[1]
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", v.astype(np.float32).ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, k, dtype=np.int32))
    me.update(calc_edges=True)
    me.validate()
    if smooth_shade:
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    ob = bpy.data.objects.new(name, me)
    S.collection.objects.link(ob)
    return ob


# ---------- materials ----------
def principled(name, color, rough=0.9, emit=None, strength=0.0, trans=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


def terrain_material(name, rock_a, rock_b, soil, scale, slope=(0.72, 0.9), bump=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt, N = m.node_tree, m.node_tree.nodes
    b = N["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.93
    geo = N.new("ShaderNodeNewGeometry")
    sep = N.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Normal"], sep.inputs[0])
    noise = N.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 12
    noise.inputs["Roughness"].default_value = 0.68
    nt.links.new(geo.outputs["Position"], noise.inputs["Vector"])
    rock = N.new("ShaderNodeValToRGB")
    rock.color_ramp.elements[0].color = (*rock_a, 1)
    rock.color_ramp.elements[1].color = (*rock_b, 1)
    rock.color_ramp.elements[0].position = 0.36
    rock.color_ramp.elements[1].position = 0.64
    nt.links.new(noise.outputs["Fac"], rock.inputs[0])
    add = N.new("ShaderNodeMath")
    add.operation = "ADD"
    sub = N.new("ShaderNodeMath")
    sub.operation = "MULTIPLY_ADD"
    sub.inputs[1].default_value = 0.35
    sub.inputs[2].default_value = -0.175
    nt.links.new(noise.outputs["Fac"], sub.inputs[0])
    nt.links.new(sep.outputs["Z"], add.inputs[0])
    nt.links.new(sub.outputs[0], add.inputs[1])
    ramp = N.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value, ramp.inputs["From Max"].default_value = slope
    nt.links.new(add.outputs[0], ramp.inputs[0])
    mix = N.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    nt.links.new(ramp.outputs[0], mix.inputs[0])
    nt.links.new(rock.outputs[0], mix.inputs[6])
    mix.inputs[7].default_value = (*soil, 1)
    nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    bp = N.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    bp.inputs["Distance"].default_value = 0.25 if scale > 0.5 else 4
    nt.links.new(noise.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs[0], b.inputs["Normal"])
    return m


fg, bg = [], []

near = grid("near", ground, -26, 26, -13, 25, 900, 680)
near.data.materials.append(terrain_material("near", (0.13, 0.115, 0.10), (0.42, 0.37, 0.31), (0.10, 0.115, 0.045), 1.6))
fg.append(near)

mount = grid("far", far, -1100, 1100, 90, 1500, 1300, 900)
mount.data.materials.append(terrain_material("far", (0.11, 0.12, 0.15), (0.30, 0.30, 0.33), (0.10, 0.13, 0.10), 0.03, (0.62, 0.86), 0.7))
bg.append(mount)


# ---------- boulders ----------
def boulder(x, y, r, seed, squash=0.7):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1)
    ob = bpy.context.object
    n = len(ob.data.vertices)
    co = np.empty(n * 3, dtype=np.float32)
    ob.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3).astype(float)
    q = np.random.default_rng(seed)
    d = np.ones(n)
    for _ in range(13):  # cut planes give broken faces
        p = q.normal(size=3)
        p /= np.linalg.norm(p)
        t = q.uniform(0.62, 0.95)
        d = np.minimum(d, np.where(co @ p > 1e-3, t / np.maximum(co @ p, 1e-3), 9))
    d += 0.05 * fbm(co[:, 0] * 3 + seed, co[:, 1] * 3 + co[:, 2] * 2.1, 5, seed)
    co *= d[:, None]
    co *= np.array([q.uniform(0.9, 1.35), q.uniform(0.8, 1.1), squash])
    a = q.uniform(0, 6.28)
    c, s = math.cos(a), math.sin(a)
    co[:, :2] = co[:, :2] @ np.array([[c, -s], [s, c]])
    co = co * r + np.array([x, y, float(ground(np.array([x]), np.array([y]))[0]) + r * squash * 0.22])
    ob.data.vertices.foreach_set("co", co.astype(np.float32).ravel())
    ob.data.update()
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(28))
    ob.data.materials.append(ROCK)
    fg.append(ob)
    return ob


ROCK = terrain_material("rock", (0.17, 0.145, 0.12), (0.50, 0.44, 0.37), (0.24, 0.22, 0.14), 2.3, (0.93, 1.15), 0.65)
ROCKS = [
    (-9.4, 3.2, 1.9), (-12.2, 4.6, 2.5), (-7.0, 4.6, 1.15), (-5.4, 3.4, 0.7), (-10.8, 1.2, 1.0),
    (4.3, 5.0, 0.8), (10.9, 4.2, 1.45), (12.9, 2.3, 1.15), (7.5, 2.9, 0.6), (9.4, 2.0, 0.78),
    (-3.4, 5.6, 0.5), (3.2, 5.4, 0.42), (1.5, 3.4, 0.3), (-1.6, 2.6, 0.26), (4.6, 1.4, 0.34),
    (-14.5, 7.0, 2.0), (14.8, 6.0, 1.7), (-6.6, 0.4, 0.45),
]
for k, (x, y, r) in enumerate(ROCKS):
    boulder(x, y, r, 100 + k, 0.62 + 0.18 * ((k * 7) % 5) / 5)


# ---------- grass and flowers, as merged blades ----------
def blades(name, n, hmin, hmax, width, mat, density_seed, flower=None):
    x, y = rng.uniform(-22, 22, n), rng.uniform(-11, 16, n)
    e = 0.05
    z = ground(x, y)
    nz = 1 / np.sqrt(1 + ((ground(x + e, y) - z) / e) ** 2 + ((ground(x, y + e) - z) / e) ** 2)
    patch = fbm(x * 0.35, y * 0.35, 4, density_seed)
    keep = (nz > 0.80) & (patch > rng.uniform(-0.42, 0.22, n)) & (np.hypot(x - HUT[0], y - HUT[1]) > 1.5)
    for rx, ry, r in ROCKS:
        keep &= np.hypot(x - rx, y - ry) > r * 0.95
    x, y, z, patch = x[keep], y[keep], z[keep], patch[keep]
    m = len(x)
    h = rng.uniform(hmin, hmax, m) * (0.75 + 0.9 * np.clip(patch + 0.3, 0, 1))
    a = rng.uniform(0, 2 * np.pi, m)
    lean = rng.uniform(0.1, 0.55, m) * h
    la = rng.normal(0.5, 0.9, m)  # wind mostly one way
    dx, dy = np.cos(a) * width, np.sin(a) * width
    lx, ly = np.cos(la) * lean, np.sin(la) * lean
    base = np.stack([x, y, z - 0.03], -1)

    def p(t, s, bend):
        return base + np.stack([dx * s + lx * bend, dy * s + ly * bend, h * t], -1)

    v = np.stack([p(0, -1, 0), p(0, 1, 0), p(0.55, 0.75, 0.32), p(0.55, -0.75, 0.32), p(1, 0.12, 1), p(1, -0.12, 1)], 1).reshape(-1, 3)
    i = np.arange(m)[:, None] * 6
    f = np.concatenate([i + np.array([[0, 1, 2, 3]]), i + np.array([[3, 2, 4, 5]])])
    ob = mesh(name, v, f)
    ob.data.materials.append(mat)
    fg.append(ob)
    if flower:
        top = base + np.stack([lx, ly, h], -1)
        vs, fs = [], []
        for lvl in range(7):  # little spikes of petals down the stem
            c = top - np.stack([lx * 0.09 * lvl, ly * 0.09 * lvl, h * 0.06 * lvl], -1)
            r = 0.018 + 0.0035 * lvl
            b = rng.uniform(0, 6.28, m)
            for q in range(2):
                ca, sa = np.cos(b + q * 1.57) * r, np.sin(b + q * 1.57) * r
                up = r * 0.95
                vs.append(np.stack([c + np.stack([-ca, -sa, -up * np.ones(m)], -1), c + np.stack([ca, sa, -up * np.ones(m)], -1),
                                    c + np.stack([ca, sa, up * np.ones(m)], -1), c + np.stack([-ca, -sa, up * np.ones(m)], -1)], 1).reshape(-1, 3))
        for j in range(len(vs)):
            fs.append(np.arange(m * 4).reshape(-1, 4) + j * m * 4)
        ob = mesh(name + "-petals", np.concatenate(vs), np.concatenate(fs), False)
        ob.data.materials.append(flower)
        fg.append(ob)


def leaf(name, a, b):
    m = principled(name, a, 0.75)
    nt, N = m.node_tree, m.node_tree.nodes
    info = N.new("ShaderNodeNewGeometry")
    ramp = N.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*a, 1)
    ramp.color_ramp.elements[1].color = (*b, 1)
    nt.links.new(info.outputs["Random Per Island"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], N["Principled BSDF"].inputs["Base Color"])
    tr = N.new("ShaderNodeBsdfTranslucent")
    nt.links.new(ramp.outputs[0], tr.inputs[0])
    mx = N.new("ShaderNodeMixShader")
    mx.inputs[0].default_value = 0.42
    nt.links.new(N["Principled BSDF"].outputs[0], mx.inputs[1])
    nt.links.new(tr.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], N["Material Output"].inputs[0])
    return m


blades("grass", 620000, 0.14, 0.42, 0.0085, leaf("grass", (0.13, 0.17, 0.045), (0.42, 0.37, 0.14)), 5)
blades("straw", 90000, 0.35, 0.72, 0.005, leaf("straw", (0.42, 0.34, 0.17), (0.66, 0.55, 0.32)), 31)
blades("bloom", 25000, 0.30, 0.62, 0.005, leaf("stem", (0.12, 0.18, 0.07), (0.2, 0.25, 0.1)), 52,
       leaf("petal", (0.05, 0.085, 0.42), (0.34, 0.40, 0.86)))


# ---------- the lookout ----------
WALL = principled("wall", (0.72, 0.70, 0.66), 0.7)
DARK = principled("dark", (0.045, 0.05, 0.065), 0.55)
ROOF = principled("roof", (0.06, 0.075, 0.12), 0.45)
lit = {"dawn": 0.9, "dusk": 1.7, "night": 2.1}[TIME]
GLASS = principled("glass", (0.9, 0.6, 0.3), 0.3, (1.0, 0.50, 0.16), lit)
hz = float(ground(np.array([HUT[0]]), np.array([HUT[1]]))[0])
root = bpy.data.objects.new("hut", None)
root.location = (HUT[0], HUT[1], hz - 0.05)
root.rotation_euler = (0, 0, math.radians(24))
root.scale = (1.06,) * 3
S.collection.objects.link(root)


def part(ob, mat, bevel=0.0):
    ob.parent = root
    ob.data.materials.append(mat)
    if bevel:
        md = ob.modifiers.new("b", "BEVEL")
        md.width, md.segments = bevel, 3
    fg.append(ob)
    return ob


def box(cx, cy, cz, sx, sy, sz, mat, bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz))
    ob = bpy.context.object
    ob.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return part(ob, mat, bevel)


def frustum(z0, r0, z1, r1, mat, inset=None, bevel=0.01):
    a = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    v = np.array([(x * r0, y * r0, z0) for x, y in a] + [(x * r1, y * r1, z1) for x, y in a])
    f = np.array([(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    return part(mesh("fr", v, f, False), mat, bevel)


for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):  # splayed legs
    a = np.array([(-.13, -.13), (.13, -.13), (.13, .13), (-.13, .13)])
    lo, hi = a * 1.15 + np.array([sx, sy]) * 1.02, a + np.array([sx, sy]) * 0.60
    v = np.array([(*p, -0.5) for p in lo] + [(*p, 1.25) for p in hi])
    f = np.array([(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    part(mesh("leg", v, f, False), WALL, 0.015)
for q in (-0.80, 0.80):
    box(0, q, 0.62, 1.6, 0.06, 0.06, DARK)
    box(q, 0, 0.62, 0.06, 1.6, 0.06, DARK)
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=1.62, depth=0.13, location=(0, 0, 1.28))  # the ring, as a round deck
part(bpy.context.object, WALL, 0.02)
for z, r in ((1.78, 0.022), (1.58, 0.012)):
    bpy.ops.mesh.primitive_torus_add(major_radius=1.55, minor_radius=r, major_segments=96, location=(0, 0, z))
    part(bpy.context.object, DARK)
for k in range(20):
    a = k / 20 * 2 * math.pi
    box(math.cos(a) * 1.55, math.sin(a) * 1.55, 1.56, 0.026, 0.026, 0.46, DARK, 0)
frustum(1.34, 0.86, 1.72, 0.78, WALL)
box(0, 0, 2.06, 1.44, 1.44, 0.74, GLASS, 0)
for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
    box(sx * 0.72, sy * 0.72, 2.06, 0.17, 0.17, 0.78, WALL)
for s in (-1, 1):
    for o in (-0.27, 0.27):
        box(o, s * 0.735, 2.06, 0.055, 0.05, 0.76, DARK)
        box(s * 0.735, o, 2.06, 0.05, 0.055, 0.76, DARK)
frustum(2.43, 0.82, 2.55, 0.86, WALL)
n = 24  # pyramid roof with lifted eaves
g = np.linspace(-1, 1, n)
X, Y = np.meshgrid(g, g)
d = np.maximum(np.abs(X), np.abs(Y))
corner = (np.abs(X) * np.abs(Y)) ** 3
Z = 2.58 + 0.82 * (1 - d) ** 1.25 + 0.16 * corner
top = np.stack([X * 1.36, Y * 1.36, Z], -1).reshape(-1, 3)
i = np.arange((n - 1) * n).reshape(n - 1, n)[:, :-1].ravel()
ro = mesh("roof", top, np.stack([i, i + 1, i + n + 1, i + n], -1), False)
md = ro.modifiers.new("t", "SOLIDIFY")
md.thickness = 0.075
part(ro, ROOF)
bpy.ops.mesh.primitive_cylinder_add(radius=0.022, depth=1.15, location=(0, 0, 3.85))
part(bpy.context.object, DARK)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.055, location=(0, 0, 4.45))
part(bpy.context.object, principled("beacon", (0.3, 0.45, 1), 0.3, (0.25, 0.42, 1.0), 3 if TIME == "dawn" else 60))

if TIME != "dawn":
    L = bpy.data.lights.new("lamp", "POINT")
    L.color, L.energy, L.shadow_soft_size = (1.0, 0.62, 0.3), 130 if TIME == "night" else 60, 0.4
    lo = bpy.data.objects.new("lamp", L)
    lo.location = (HUT[0] - 1.2, HUT[1] - 2.6, hz + 2.0)
    S.collection.objects.link(lo)

# ---------- light ----------
W = bpy.data.worlds.new("w")
S.world = W
W.use_nodes = True
back = W.node_tree.nodes["Background"]
sun = bpy.data.lights.new("sun", "SUN")
so = bpy.data.objects.new("sun", sun)
S.collection.objects.link(so)
look = {
    # sky fill colour, fill strength, sun colour, strength, elevation, azimuth (0 = behind the scene, + right)
    "dawn": ((0.56, 0.70, 0.95), 0.95, (1.0, 0.74, 0.50), 5.2, 17, -58),
    "dusk": ((0.36, 0.40, 0.72), 0.55, (1.0, 0.50, 0.30), 3.0, 7, -46),
    "night": ((0.10, 0.17, 0.42), 0.34, (0.55, 0.70, 1.0), 0.85, 38, 30),
}[TIME]
back.inputs[0].default_value = (*look[0], 1)
back.inputs[1].default_value = look[1]
sun.color, sun.energy, sun.angle = look[2], look[3], math.radians(1.2 if TIME != "night" else 2.5)
el, az = math.radians(look[4]), math.radians(look[5])
toward = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
if TIME == "dawn":  # low side light from the front left, so the hill reads
    toward = Vector((-0.86, -0.30, 0.34))
so.rotation_euler = toward.to_track_quat("Z", "Y").to_euler()

# ---------- camera and render ----------
cam = bpy.data.cameras.new("cam")
cam.lens, cam.clip_end = 33, 4000
co = bpy.data.objects.new("cam", cam)
co.location = (0, -12.5, 3.35)
co.rotation_euler = (math.radians(91.2), 0, 0)
S.collection.objects.link(co)
S.camera = co

S.render.engine = "CYCLES"
pr = bpy.context.preferences.addons["cycles"].preferences
try:
    pr.compute_device_type = "METAL"
    pr.get_devices()
    for dv in pr.devices:
        dv.use = True
    S.cycles.device = "GPU"
except Exception as e:  # noqa: BLE001
    print("CPU render:", e)
S.cycles.samples = SAMPLES
S.cycles.use_denoising = True
S.cycles.max_bounces = 6
S.render.resolution_x, S.render.resolution_y = 2880, 1620
S.render.resolution_percentage = SCALE
S.render.film_transparent = True
S.view_settings.view_transform = "Raw"
S.render.image_settings.file_format = "OPEN_EXR"
S.render.image_settings.color_mode = "RGBA"
S.render.image_settings.color_depth = "32"


depth = bpy.data.materials.new("depth")  # colour = distance from the camera
depth.use_nodes = True
dn = depth.node_tree
dn.nodes.clear()
cd, em, mo = dn.nodes.new("ShaderNodeCameraData"), dn.nodes.new("ShaderNodeEmission"), dn.nodes.new("ShaderNodeOutputMaterial")
dn.links.new(cd.outputs["View Z Depth"], em.inputs[0])
dn.links.new(em.outputs[0], mo.inputs[0])


def shoot(name, hide):
    for ob in fg + bg:
        ob.hide_render = ob in hide
    S.render.filepath = str(OUT / f"{TIME}-{name}.exr")
    bpy.ops.render.render(write_still=True)
    print("PLATE", S.render.filepath)
    vl = S.view_layers[0]
    vl.material_override, S.cycles.samples, S.cycles.use_denoising = depth, 8, False
    S.render.filepath = str(OUT / f"{TIME}-{name}-z.exr")
    bpy.ops.render.render(write_still=True)
    vl.material_override, S.cycles.samples, S.cycles.use_denoising = None, SAMPLES, True


shoot("fg", bg)
shoot("bg", fg)
print("SCENE DONE")
