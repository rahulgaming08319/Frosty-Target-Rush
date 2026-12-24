import bpy
import bmesh
import math
import os
import random

OUTPUT_PATH = "/workspace/assets/models/yeti_boss.glb"
os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_vertex_color_material(name, roughness=0.65, metallic=0.0, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    vcol = nodes.new(type="ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    if emission_strength > 0.0:
        links.new(vcol.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def apply_uv_and_vcol(obj, base_rgb, top_rgb=None, bottom_rgb=None, noise_amt=0.035, seed=42):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    vcol_layer = bm.loops.layers.color.get("Col") or bm.loops.layers.color.new("Col")

    zs = [v.co.z for v in bm.verts]
    min_z = min(zs) if zs else 0.0
    max_z = max(zs) if zs else 1.0
    span_z = max(1e-4, max_z - min_z)

    rng = random.Random(seed)
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * 0.5 + 0.5, co.y * 0.5 + 0.5
            elif ax >= ay:
                u, v = co.y * 0.5 + 0.5, co.z * 0.5 + 0.5
            else:
                u, v = co.x * 0.5 + 0.5, co.z * 0.5 + 0.5
            loop[uv_layer].uv = (u, v)

            t = (co.z - min_z) / span_z
            r, g, b = base_rgb
            if top_rgb is not None and t > 0.5:
                k = (t - 0.5) * 2.0
                r = r * (1 - k) + top_rgb[0] * k
                g = g * (1 - k) + top_rgb[1] * k
                b = b * (1 - k) + top_rgb[2] * k
            elif bottom_rgb is not None and t < 0.5:
                k = (0.5 - t) * 2.0
                r = r * (1 - k) + bottom_rgb[0] * k
                g = g * (1 - k) + bottom_rgb[1] * k
                b = b * (1 - k) + bottom_rgb[2] * k
            ao = 0.80 + 0.20 * min(1.0, t * 1.35)
            nval = (rng.random() - 0.5) * noise_amt
            loop[vcol_layer] = (
                max(0.0, min(1.0, r * ao + nval)),
                max(0.0, min(1.0, g * ao + nval)),
                max(0.0, min(1.0, b * ao + nval)),
                1.0,
            )
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True


def displace_fur(obj, amp=0.06, freq=5.0, seed=1):
    for v in obj.data.vertices:
        ang = math.atan2(v.co.y, v.co.x)
        tuft = math.sin(ang * freq + v.co.z * 4.0 + seed) * amp
        tuft += math.cos(v.co.z * 7.5 - ang * 3.0 + seed) * (amp * 0.45)
        n = v.co.normalized() if v.co.length > 1e-4 else v.co
        v.co += n * tuft


def join_parts_with_origin(parts, name, pivot_world):
    """Apply transforms on parts, join into one mesh, and place object origin at pivot_world."""
    for p in parts:
        bpy.ops.object.select_all(action='DESELECT')
        p.select_set(True)
        bpy.context.view_layer.objects.active = p
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name

    # Shift vertices so object origin sits cleanly at pivot_world
    px, py, pz = pivot_world
    for v in obj.data.vertices:
        v.co.x -= px
        v.co.y -= py
        v.co.z -= pz
    obj.location = (px, py, pz)
    return obj


def build_yeti_boss():
    clear_scene()

    fur_mat = make_vertex_color_material("YetiFur", roughness=0.78, metallic=0.02)
    skin_mat = make_vertex_color_material("YetiSkin", roughness=0.58, metallic=0.04)
    horn_mat = make_vertex_color_material("YetiHorn", roughness=0.32, metallic=0.12)
    ice_mat = make_vertex_color_material("YetiIceCrystal", roughness=0.14, metallic=0.22, emission_strength=0.45)
    eye_mat = make_vertex_color_material("YetiEyes", roughness=0.1, metallic=0.0, emission_strength=2.2)

    # Note: In Blender Z is up, -Y is forward (which exports to +Z forward in glTF).
    # We'll face the Yeti toward +Y in Blender? Wait: let's check glTF export convention.
    # Blender +Y -> glTF -Z; Blender -Y -> glTF +Z.
    # In Three.js, the player camera is at (0, 2.35, 0) looking toward -Z.
    # So a Yeti at z = -24 facing the player (+Z in Three.js) should face -Y in Blender!

    # 1. TORSO (origin at hip center z=1.35)
    torso_parts = []
    # Broad muscular upper chest
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=14, radius=1.08, location=(0, 0, 2.35))
    chest = bpy.context.active_object
    chest.scale = (1.18, 0.88, 1.05)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    displace_fur(chest, amp=0.065, freq=6.0, seed=11)
    apply_uv_and_vcol(chest, (0.86, 0.93, 0.99), top_rgb=(0.96, 0.99, 1.0), bottom_rgb=(0.56, 0.72, 0.88), seed=11)
    chest.data.materials.append(fur_mat)
    torso_parts.append(chest)

    # Lower belly / pelvis
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.88, location=(0, -0.06, 1.48))
    belly = bpy.context.active_object
    belly.scale = (1.05, 0.92, 0.82)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    displace_fur(belly, amp=0.05, freq=5.0, seed=12)
    apply_uv_and_vcol(belly, (0.78, 0.88, 0.96), bottom_rgb=(0.48, 0.64, 0.82), seed=12)
    belly.data.materials.append(fur_mat)
    torso_parts.append(belly)

    # Fluffy shoulder ruff / mane
    bpy.ops.mesh.primitive_torus_add(major_radius=0.86, minor_radius=0.34, major_segments=18, minor_segments=10, location=(0, 0.04, 3.05))
    ruff = bpy.context.active_object
    ruff.scale = (1.28, 0.92, 0.85)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    displace_fur(ruff, amp=0.075, freq=8.0, seed=13)
    apply_uv_and_vcol(ruff, (0.93, 0.97, 1.0), bottom_rgb=(0.66, 0.82, 0.96), seed=13)
    ruff.data.materials.append(fur_mat)
    torso_parts.append(ruff)

    # Glowing ice crystal shoulder spikes (left & right)
    for side in (-1, 1):
        for idx, (ox, oy, oz, rz, rx, s) in enumerate([
            (side * 1.18, 0.08, 3.12, side * -0.45, 0.15, 0.34),
            (side * 0.95, 0.25, 3.32, side * -0.22, -0.25, 0.26),
        ]):
            bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=s * 0.55, radius2=0.02, depth=s * 2.1, location=(ox, oy, oz))
            spike = bpy.context.active_object
            spike.rotation_euler = (rx, side * 0.48, rz)
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
            apply_uv_and_vcol(spike, (0.36, 0.88, 1.0), top_rgb=(0.82, 0.99, 1.0), bottom_rgb=(0.12, 0.52, 0.88), seed=20 + idx)
            spike.data.materials.append(ice_mat)
            torso_parts.append(spike)

    torso = join_parts_with_origin(torso_parts, "YetiTorso", (0.0, 0.0, 1.35))

    # 2. HEAD (origin at neck pivot z=3.22, facing -Y)
    head_parts = []
    # Furry cranium
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.62, location=(0, -0.14, 3.58))
    cranium = bpy.context.active_object
    cranium.scale = (1.02, 0.98, 1.08)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    displace_fur(cranium, amp=0.045, freq=7.0, seed=31)
    apply_uv_and_vcol(cranium, (0.90, 0.96, 1.0), bottom_rgb=(0.62, 0.78, 0.92), seed=31)
    cranium.data.materials.append(fur_mat)
    head_parts.append(cranium)

    # Frost-blue face mask / muzzle
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.44, location=(0, -0.48, 3.48))
    face = bpy.context.active_object
    face.scale = (1.05, 0.66, 0.88)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    apply_uv_and_vcol(face, (0.32, 0.54, 0.74), top_rgb=(0.45, 0.68, 0.86), bottom_rgb=(0.20, 0.38, 0.58), seed=32)
    face.data.materials.append(skin_mat)
    head_parts.append(face)

    # Heavy expressive brow ridge
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.60, 3.74))
    brow = bpy.context.active_object
    brow.scale = (0.76, 0.24, 0.16)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    apply_uv_and_vcol(brow, (0.86, 0.94, 1.0), bottom_rgb=(0.54, 0.72, 0.88), seed=33)
    brow.data.materials.append(fur_mat)
    head_parts.append(brow)

    # Glowing icy-amber/cyan eyes
    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.095, location=(side * 0.20, -0.71, 3.62))
        eye = bpy.context.active_object
        eye.scale = (1.1, 0.6, 0.8)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        apply_uv_and_vcol(eye, (0.38, 0.98, 1.0), top_rgb=(0.85, 1.0, 1.0), seed=34)
        eye.data.materials.append(eye_mat)
        head_parts.append(eye)

    # Roaring mouth & fangs
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.22, location=(0, -0.68, 3.30))
    mouth = bpy.context.active_object
    mouth.scale = (1.35, 0.45, 0.68)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    apply_uv_and_vcol(mouth, (0.12, 0.16, 0.28), seed=35)
    mouth.data.materials.append(skin_mat)
    head_parts.append(mouth)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.05, radius2=0.01, depth=0.16, location=(side * 0.15, -0.76, 3.34))
        fang = bpy.context.active_object
        fang.rotation_euler = (math.pi, 0, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        apply_uv_and_vcol(fang, (0.98, 0.98, 0.94), seed=36)
        fang.data.materials.append(horn_mat)
        head_parts.append(fang)

    # Curved alpine Yeti horns
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.14, radius2=0.03, depth=0.68, location=(side * 0.56, -0.10, 4.02))
        horn = bpy.context.active_object
        horn.rotation_euler = (0.28, side * -0.78, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        apply_uv_and_vcol(horn, (0.48, 0.78, 0.95), top_rgb=(0.86, 0.97, 1.0), bottom_rgb=(0.24, 0.46, 0.68), seed=37)
        horn.data.materials.append(horn_mat)
        head_parts.append(horn)

    head = join_parts_with_origin(head_parts, "YetiHead", (0.0, -0.05, 3.22))

    # 3. ARMS (Left & Right, origin at shoulder joint so right arm winds up & hurls snowballs!)
    def build_arm(side, name):
        arm_parts = []
        sx = side * 1.24
        sz = 2.80
        # Upper arm
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.34, depth=1.05, location=(sx + side * 0.14, -0.04, sz - 0.45))
        upper = bpy.context.active_object
        upper.rotation_euler = (0.12, side * 0.18, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        displace_fur(upper, amp=0.045, freq=5.0, seed=40 + side)
        apply_uv_and_vcol(upper, (0.86, 0.93, 0.99), bottom_rgb=(0.56, 0.72, 0.88), seed=40 + side)
        upper.data.materials.append(fur_mat)
        arm_parts.append(upper)

        # Massive yeti forearm
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.40, depth=1.05, location=(sx + side * 0.24, -0.26, sz - 1.25))
        fore = bpy.context.active_object
        fore.rotation_euler = (0.34, side * 0.08, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        displace_fur(fore, amp=0.05, freq=6.0, seed=45 + side)
        apply_uv_and_vcol(fore, (0.90, 0.96, 1.0), bottom_rgb=(0.54, 0.72, 0.88), seed=45 + side)
        fore.data.materials.append(fur_mat)
        arm_parts.append(fore)

        # Giant frost-blue fist
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=0.38, location=(sx + side * 0.26, -0.44, sz - 1.76))
        fist = bpy.context.active_object
        fist.scale = (1.05, 1.12, 0.95)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        apply_uv_and_vcol(fist, (0.34, 0.56, 0.76), bottom_rgb=(0.22, 0.40, 0.62), seed=48 + side)
        fist.data.materials.append(skin_mat)
        arm_parts.append(fist)

        return join_parts_with_origin(arm_parts, name, (sx, 0.0, sz))

    arm_l = build_arm(-1, "YetiArmL")
    arm_r = build_arm(1, "YetiArmR")

    # 4. LEGS (Left & Right, origin at hip joint z=1.25, grounded cleanly at z=0.0)
    def build_leg(side, name):
        leg_parts = []
        lx = side * 0.56
        # Thick furry thigh & shin
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.38, depth=1.18, location=(lx, 0.0, 0.76))
        leg_col = bpy.context.active_object
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        displace_fur(leg_col, amp=0.045, freq=5.0, seed=60 + side)
        apply_uv_and_vcol(leg_col, (0.82, 0.90, 0.98), bottom_rgb=(0.52, 0.68, 0.86), seed=60 + side)
        leg_col.data.materials.append(fur_mat)
        leg_parts.append(leg_col)

        # Big stomping Yeti foot (bottom at z=0.0)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=0.42, location=(lx, -0.20, 0.24))
        foot = bpy.context.active_object
        foot.scale = (0.98, 1.38, 0.58)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        # Flatten sole to z=0.0
        for v in foot.data.vertices:
            if v.co.z < 0.02:
                v.co.z = 0.0
        apply_uv_and_vcol(foot, (0.34, 0.55, 0.74), bottom_rgb=(0.22, 0.38, 0.56), seed=64 + side)
        foot.data.materials.append(skin_mat)
        leg_parts.append(foot)

        return join_parts_with_origin(leg_parts, name, (lx, 0.0, 1.25))

    leg_l = build_leg(-1, "YetiLegL")
    leg_r = build_leg(1, "YetiLegR")

    # Parent head & arms to torso for clean upper-body sway, keep legs at root
    for child in (head, arm_l, arm_r):
        # Convert to torso-local coordinates
        child.location.x -= torso.location.x
        child.location.y -= torso.location.y
        child.location.z -= torso.location.z
        child.parent = torso

    # Verify global min Z is 0.0
    bpy.context.view_layer.update()
    min_z = float('inf')
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        for v in o.data.vertices:
            wz = (o.matrix_world @ v.co).z
            if wz < min_z:
                min_z = wz
    if abs(min_z) > 1e-4:
        for root_obj in (torso, leg_l, leg_r):
            root_obj.location.z -= min_z

    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=OUTPUT_PATH,
        export_format='GLB',
        export_lights=False,
        export_cameras=False,
        export_materials='EXPORT',
        export_vertex_color='ACTIVE',
        export_image_format='WEBP',
        export_image_quality=85,
    )
    print(f"Exported Yeti Boss to {OUTPUT_PATH} (min_z adjusted by {min_z:.4f})")


if __name__ == "__main__":
    build_yeti_boss()
