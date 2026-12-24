import bpy
import bmesh
import math
import os
import random

OUTPUT_DIR = "/workspace/assets/models"
os.makedirs(OUTPUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, base_color, roughness=0.5, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = 'BLEND'
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_vertex_color_material(name, roughness=0.6, metallic=0.0, emission_strength=0.0):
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


def ensure_uv_and_vcol(obj, base_rgb, top_rgb=None, bottom_rgb=None, noise_amt=0.04):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)

    # Smart box/cylindrical UVs
    uv_layer = bm.loops.layers.uv.verify()
    vcol_layer = bm.loops.layers.color.get("Col") or bm.loops.layers.color.new("Col")

    zs = [v.co.z for v in bm.verts]
    min_z = min(zs) if zs else 0.0
    max_z = max(zs) if zs else 1.0
    span_z = max(1e-4, max_z - min_z)

    rng = random.Random(42)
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
            # Subtle AO darken near base
            ao = 0.78 + 0.22 * min(1.0, t * 1.4)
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


def ground_and_export(filename):
    bpy.ops.object.select_all(action='SELECT')
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not objs:
        return
    # Apply transforms on each mesh
    for o in objs:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Find lowest Z across all meshes in world space
    min_z = float('inf')
    for o in objs:
        for v in o.data.vertices:
            wz = (o.matrix_world @ v.co).z
            if wz < min_z:
                min_z = wz

    for o in objs:
        o.location.z -= min_z
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Join all parts into one clean multi-material mesh with origin at (0, 0, 0)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    bpy.context.active_object.name = os.path.splitext(filename)[0]

    bpy.ops.object.select_all(action='SELECT')
    out_path = os.path.join(OUTPUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        export_lights=False,
        export_cameras=False,
        export_materials='EXPORT',
        export_vertex_color='ACTIVE',
        export_image_format='AUTO',
        export_image_quality=85,
    )
    print(f"Exported {out_path}")


def build_pine_tree():
    clear_scene()
    trunk_mat = make_vertex_color_material("Bark", roughness=0.90)
    foliage_mat = make_vertex_color_material("PineFoliage", roughness=0.74)
    snow_mat = make_vertex_color_material("SnowCap", roughness=0.52)

    # Tapered bark trunk with subtle root flare
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.25, depth=1.9, location=(0, 0, 0.95))
    trunk = bpy.context.active_object
    trunk.name = "Trunk"
    for v in trunk.data.vertices:
        if v.co.z > 0:
            v.co.x *= 0.56
            v.co.y *= 0.56
        else:
            ang = math.atan2(v.co.y, v.co.x)
            flare = 1.15 + 0.14 * math.sin(ang * 5.0)
            v.co.x *= flare
            v.co.y *= flare
    ensure_uv_and_vcol(trunk, (0.25, 0.15, 0.09), top_rgb=(0.20, 0.12, 0.07), bottom_rgb=(0.13, 0.08, 0.05))
    trunk.data.materials.append(trunk_mat)

    # 6 rich overlapping pine bough tiers with multi-harmonic scalloped branches and snow-dusted mantles
    tiers = [
        (1.38, 1.72, 1.28, 0.00, 9),
        (2.05, 1.48, 1.22, 0.42, 8),
        (2.68, 1.24, 1.14, 0.85, 8),
        (3.26, 0.98, 1.04, 1.28, 7),
        (3.80, 0.72, 0.92, 1.72, 7),
        (4.28, 0.46, 0.78, 2.15, 6),
    ]
    rng = random.Random(19)
    for idx, (z_pos, rad, height, rot_z, lobes) in enumerate(tiers):
        bpy.ops.mesh.primitive_cone_add(
            vertices=18, radius1=rad, radius2=0.05, depth=height, location=(0, 0, z_pos)
        )
        cone = bpy.context.active_object
        cone.name = f"Bough_{idx}"
        cone.rotation_euler.z = rot_z

        # Organic drooping pine branch clusters
        for v in cone.data.vertices:
            if v.co.z < 0:
                ang = math.atan2(v.co.y, v.co.x)
                wave1 = math.sin(ang * lobes + idx * 1.1)
                wave2 = math.cos(ang * (lobes * 2) - idx * 0.7)
                scallop = 1.0 + 0.17 * wave1 + 0.06 * wave2
                v.co.x *= scallop
                v.co.y *= scallop
                # Droop tips downward for realistic heavy-snow evergreen posture
                v.co.z -= 0.13 * (0.5 + 0.5 * wave1) + 0.04 * (0.5 + 0.5 * wave2)
        ensure_uv_and_vcol(
            cone,
            (0.06, 0.24, 0.15),
            top_rgb=(0.13, 0.36, 0.23),
            bottom_rgb=(0.03, 0.12, 0.09),
            noise_amt=0.045,
        )
        cone.data.materials.append(foliage_mat)

        # Snow-dusted mantle clinging to the upper boughs with organic uneven fringe
        bpy.ops.mesh.primitive_cone_add(
            vertices=18,
            radius1=rad * 0.86,
            radius2=0.055,
            depth=height * 0.60,
            location=(0, 0, z_pos + height * 0.24),
        )
        cap = bpy.context.active_object
        cap.name = f"SnowCap_{idx}"
        cap.rotation_euler.z = rot_z
        for v in cap.data.vertices:
            if v.co.z < 0:
                ang = math.atan2(v.co.y, v.co.x)
                wave1 = math.sin(ang * lobes + idx * 1.1)
                wave2 = math.cos(ang * (lobes * 2) - idx * 0.7)
                scallop = 1.0 + 0.18 * wave1 + 0.05 * wave2
                v.co.x *= scallop
                v.co.y *= scallop
                v.co.z -= 0.09 * (0.5 + 0.5 * wave1) + 0.04 * rng.random()
        ensure_uv_and_vcol(
            cap,
            (0.93, 0.97, 1.0),
            top_rgb=(0.98, 0.99, 1.0),
            bottom_rgb=(0.74, 0.86, 0.98),
            noise_amt=0.025,
        )
        cap.data.materials.append(snow_mat)

    ground_and_export("pine_tree.glb")


def build_target_bullseye():
    clear_scene()
    wood_mat = make_vertex_color_material("WoodFrame", roughness=0.78)
    red_mat = make_vertex_color_material("TargetRed", roughness=0.38)
    white_mat = make_vertex_color_material("TargetWhite", roughness=0.42)
    gold_mat = make_vertex_color_material("TargetGold", roughness=0.25, metallic=0.65)
    snow_mat = make_vertex_color_material("RimSnow", roughness=0.52)

    # Sturdy timber stand post
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.085, depth=1.15, location=(0, 0, 0.575))
    post = bpy.context.active_object
    ensure_uv_and_vcol(post, (0.36, 0.22, 0.13), bottom_rgb=(0.22, 0.13, 0.08))
    post.data.materials.append(wood_mat)

    # Wooden backing disc (facing +Y / -Y? In Blender +Y is depth; Three.js maps Blender -Y to +Z)
    # Orient front face toward -Y in Blender so it faces +Z (toward camera) in Three.js!
    cy = 0.0
    cz = 1.38
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32, radius=0.74, depth=0.14, location=(0, cy, cz), rotation=(math.pi / 2, 0, 0)
    )
    back = bpy.context.active_object
    ensure_uv_and_vcol(back, (0.38, 0.24, 0.14), top_rgb=(0.48, 0.32, 0.19))
    back.data.materials.append(wood_mat)

    # Concentric target rings slightly proud of the backing on -Y (front)
    rings = [
        (0.65, 0.04, -0.075, (0.90, 0.16, 0.18), red_mat),
        (0.49, 0.05, -0.082, (0.97, 0.98, 1.0), white_mat),
        (0.33, 0.06, -0.088, (0.90, 0.16, 0.18), red_mat),
        (0.17, 0.07, -0.095, (1.0, 0.82, 0.22), gold_mat),
    ]
    for rad, depth, y_off, col, mat in rings:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=32, radius=rad, depth=depth, location=(0, y_off, cz), rotation=(math.pi / 2, 0, 0)
        )
        disc = bpy.context.active_object
        ensure_uv_and_vcol(disc, col, noise_amt=0.015)
        disc.data.materials.append(mat)

    # Snow cap perched on top rim of target
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=10, radius=0.22, location=(0, 0, cz + 0.68))
    cap = bpy.context.active_object
    cap.scale = (2.1, 0.62, 0.42)
    ensure_uv_and_vcol(cap, (0.95, 0.98, 1.0), bottom_rgb=(0.78, 0.89, 0.98))
    cap.data.materials.append(snow_mat)

    ground_and_export("target_bullseye.glb")


def build_target_snowman():
    clear_scene()
    snow_mat = make_vertex_color_material("SnowmanSnow", roughness=0.58)
    scarf_mat = make_vertex_color_material("ScarfRed", roughness=0.72)
    hat_mat = make_vertex_color_material("TopHat", roughness=0.45)
    carrot_mat = make_vertex_color_material("Carrot", roughness=0.5)
    gold_mat = make_vertex_color_material("ChestBullseye", roughness=0.28, metallic=0.5)

    # Bottom sphere
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=0.62, location=(0, 0, 0.56))
    s1 = bpy.context.active_object
    s1.scale = (1.0, 1.0, 0.9)
    ensure_uv_and_vcol(s1, (0.94, 0.97, 1.0), bottom_rgb=(0.76, 0.87, 0.97), noise_amt=0.02)
    s1.data.materials.append(snow_mat)

    # Mid torso sphere
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=0.46, location=(0, 0, 1.32))
    s2 = bpy.context.active_object
    s2.scale = (1.0, 1.0, 0.92)
    ensure_uv_and_vcol(s2, (0.95, 0.98, 1.0), bottom_rgb=(0.78, 0.88, 0.98), noise_amt=0.02)
    s2.data.materials.append(snow_mat)

    # Head sphere
    bpy.ops.mesh.primitive_uv_sphere_add(segments=22, ring_count=12, radius=0.33, location=(0, 0, 1.94))
    s3 = bpy.context.active_object
    ensure_uv_and_vcol(s3, (0.96, 0.98, 1.0), bottom_rgb=(0.82, 0.90, 0.98), noise_amt=0.015)
    s3.data.materials.append(snow_mat)

    # Scarf collar
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.31, minor_radius=0.09, major_segments=24, minor_segments=10, location=(0, 0, 1.66)
    )
    scarf = bpy.context.active_object
    ensure_uv_and_vcol(scarf, (0.86, 0.14, 0.18), bottom_rgb=(0.62, 0.08, 0.12))
    scarf.data.materials.append(scarf_mat)

    # Carrot nose pointing toward -Y (front)
    bpy.ops.mesh.primitive_cone_add(
        vertices=12, radius1=0.065, radius2=0.01, depth=0.30, location=(0, -0.42, 1.94), rotation=(math.pi / 2, 0, 0)
    )
    nose = bpy.context.active_object
    ensure_uv_and_vcol(nose, (0.96, 0.45, 0.08))
    nose.data.materials.append(carrot_mat)

    # Coal eyes
    for sx in (-0.11, 0.11):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.045, location=(sx, -0.30, 2.04))
        eye = bpy.context.active_object
        ensure_uv_and_vcol(eye, (0.08, 0.09, 0.12))
        eye.data.materials.append(hat_mat)

    # Top hat brim & crown
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.36, depth=0.05, location=(0, 0, 2.24))
    brim = bpy.context.active_object
    ensure_uv_and_vcol(brim, (0.12, 0.14, 0.19))
    brim.data.materials.append(hat_mat)

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.22, depth=0.34, location=(0, 0, 2.43))
    crown = bpy.context.active_object
    ensure_uv_and_vcol(crown, (0.14, 0.16, 0.22))
    crown.data.materials.append(hat_mat)

    # Hat red band
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.23, depth=0.08, location=(0, 0, 2.30))
    band = bpy.context.active_object
    ensure_uv_and_vcol(band, (0.88, 0.16, 0.20))
    band.data.materials.append(scarf_mat)

    # Painted chest bullseye medallion on front (-Y)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=24, radius=0.26, depth=0.05, location=(0, -0.45, 1.30), rotation=(math.pi / 2, 0, 0)
    )
    outer = bpy.context.active_object
    ensure_uv_and_vcol(outer, (0.90, 0.16, 0.20))
    outer.data.materials.append(scarf_mat)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=24, radius=0.14, depth=0.06, location=(0, -0.46, 1.30), rotation=(math.pi / 2, 0, 0)
    )
    inner = bpy.context.active_object
    ensure_uv_and_vcol(inner, (1.0, 0.84, 0.22))
    inner.data.materials.append(gold_mat)

    ground_and_export("target_snowman.glb")


def build_target_ice_ring():
    clear_scene()
    ice_mat = make_vertex_color_material("CrystalIce", roughness=0.15, metallic=0.1, emission_strength=0.18)
    core_mat = make_vertex_color_material("IceCore", roughness=0.1, metallic=0.2, emission_strength=0.65)

    cz = 0.85
    # Outer faceted crystal torus facing -Y (front)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.62,
        minor_radius=0.14,
        major_segments=12,
        minor_segments=6,
        location=(0, 0, cz),
        rotation=(math.pi / 2, 0, 0),
    )
    ring = bpy.context.active_object
    ensure_uv_and_vcol(ring, (0.45, 0.88, 1.0), top_rgb=(0.82, 0.97, 1.0), bottom_rgb=(0.18, 0.62, 0.92))
    ring.data.materials.append(ice_mat)

    # 6 radiating crystal spikes around the perimeter
    for i in range(6):
        ang = i * (math.pi / 3)
        x = math.cos(ang) * 0.78
        z = cz + math.sin(ang) * 0.78
        bpy.ops.mesh.primitive_cone_add(
            vertices=5, radius1=0.11, radius2=0.01, depth=0.34, location=(x, 0, z), rotation=(0, math.pi / 2 - ang, 0)
        )
        sp = bpy.context.active_object
        ensure_uv_and_vcol(sp, (0.68, 0.94, 1.0), bottom_rgb=(0.25, 0.72, 0.96))
        sp.data.materials.append(ice_mat)

    # Glowing diamond bullseye core
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.24, location=(0, 0, cz))
    core = bpy.context.active_object
    ensure_uv_and_vcol(core, (0.55, 0.96, 1.0), top_rgb=(0.95, 1.0, 1.0))
    core.data.materials.append(core_mat)

    ground_and_export("target_ice_ring.glb")


def build_target_golden_bell():
    clear_scene()
    gold_mat = make_vertex_color_material("AlpineGold", roughness=0.22, metallic=0.88, emission_strength=0.15)
    ribbon_mat = make_vertex_color_material("RibbonCrimson", roughness=0.45)

    # Bell body (flared cone + rounded top)
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.54, radius2=0.24, depth=0.72, location=(0, 0, 0.56))
    bell = bpy.context.active_object
    ensure_uv_and_vcol(bell, (1.0, 0.80, 0.22), top_rgb=(1.0, 0.92, 0.45), bottom_rgb=(0.82, 0.56, 0.08))
    bell.data.materials.append(gold_mat)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.25, location=(0, 0, 0.90))
    dome = bpy.context.active_object
    ensure_uv_and_vcol(dome, (1.0, 0.86, 0.30))
    dome.data.materials.append(gold_mat)

    # Rim torus
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.52, minor_radius=0.065, major_segments=24, minor_segments=10, location=(0, 0, 0.22)
    )
    rim = bpy.context.active_object
    ensure_uv_and_vcol(rim, (1.0, 0.84, 0.25))
    rim.data.materials.append(gold_mat)

    # Clapper sphere
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.13, location=(0, 0, 0.14))
    clapper = bpy.context.active_object
    ensure_uv_and_vcol(clapper, (0.95, 0.72, 0.18))
    clapper.data.materials.append(gold_mat)

    # Crimson ribbon bow on top
    for sx in (-0.22, 0.22):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.16, location=(sx, -0.05, 1.15))
        wing = bpy.context.active_object
        wing.scale = (1.3, 0.55, 0.75)
        wing.rotation_euler.y = -0.35 if sx > 0 else 0.35
        ensure_uv_and_vcol(wing, (0.90, 0.14, 0.20))
        wing.data.materials.append(ribbon_mat)

    ground_and_export("target_golden_bell.glb")


def build_ice_pillar():
    clear_scene()
    ice_mat = make_vertex_color_material("GlacierObstacle", roughness=0.2, metallic=0.05, emission_strength=0.08)
    snow_mat = make_vertex_color_material("PillarSnow", roughness=0.55)

    # Main jagged hexagonal glacial obelisk
    bpy.ops.mesh.primitive_cylinder_add(vertices=7, radius=0.56, depth=2.3, location=(0, 0, 1.15))
    pillar = bpy.context.active_object
    rng = random.Random(19)
    for v in pillar.data.vertices:
        if v.co.z > 0:
            v.co.x *= 0.62 + rng.random() * 0.15
            v.co.y *= 0.62 + rng.random() * 0.15
            v.co.z += rng.random() * 0.25
        else:
            v.co.x *= 1.0 + rng.random() * 0.15
            v.co.y *= 1.0 + rng.random() * 0.15
    ensure_uv_and_vcol(pillar, (0.42, 0.78, 0.96), top_rgb=(0.82, 0.96, 1.0), bottom_rgb=(0.18, 0.46, 0.74))
    pillar.data.materials.append(ice_mat)

    # Secondary crystal shard flanking the base
    bpy.ops.mesh.primitive_cone_add(
        vertices=6, radius1=0.38, radius2=0.04, depth=1.25, location=(0.45, -0.1, 0.60), rotation=(0.15, 0.28, 0.4)
    )
    shard = bpy.context.active_object
    ensure_uv_and_vcol(shard, (0.52, 0.86, 0.98), bottom_rgb=(0.22, 0.54, 0.80))
    shard.data.materials.append(ice_mat)

    # Snow drift mound at base
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.68, location=(0, 0, 0.12))
    drift = bpy.context.active_object
    drift.scale = (1.25, 1.0, 0.35)
    ensure_uv_and_vcol(drift, (0.93, 0.97, 1.0), bottom_rgb=(0.76, 0.87, 0.96))
    drift.data.materials.append(snow_mat)

    ground_and_export("ice_pillar.glb")


def build_mountain_cabin():
    clear_scene()
    wood_mat = make_vertex_color_material("CabinTimber", roughness=0.82)
    roof_mat = make_vertex_color_material("CabinSnowRoof", roughness=0.52)
    window_mat = make_vertex_color_material("WarmWindow", roughness=0.2, emission_strength=1.4)
    stone_mat = make_vertex_color_material("ChimneyStone", roughness=0.88)

    # Main log cabin walls
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 1.2))
    walls = bpy.context.active_object
    walls.scale = (4.2, 3.2, 2.4)
    ensure_uv_and_vcol(walls, (0.36, 0.22, 0.13), bottom_rgb=(0.22, 0.12, 0.07))
    walls.data.materials.append(wood_mat)

    # Pitched snow-covered roof (triangular prism)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=3, radius=2.65, depth=4.9, location=(0, 0, 3.25), rotation=(0, math.pi / 2, 0)
    )
    roof = bpy.context.active_object
    roof.rotation_euler = (math.pi / 2, 0, math.pi / 2)
    roof.scale = (1.15, 0.85, 1.0)
    # Build clean pitched roof via bmesh instead
    bpy.data.objects.remove(roof, do_unlink=True)

    mesh = bpy.data.meshes.new("RoofMesh")
    bm = bmesh.new()
    w, d, h_base, h_peak = 2.55, 1.95, 2.25, 3.95
    verts = [
        bm.verts.new((-w, -d, h_base)),
        bm.verts.new((w, -d, h_base)),
        bm.verts.new((w, d, h_base)),
        bm.verts.new((-w, d, h_base)),
        bm.verts.new((-w, 0, h_peak)),
        bm.verts.new((w, 0, h_peak)),
    ]
    bm.faces.new((verts[0], verts[1], verts[5], verts[4]))
    bm.faces.new((verts[2], verts[3], verts[4], verts[5]))
    bm.faces.new((verts[0], verts[4], verts[3]))
    bm.faces.new((verts[1], verts[2], verts[5]))
    bm.faces.new((verts[0], verts[3], verts[2], verts[1]))
    bm.to_mesh(mesh)
    bm.free()
    roof_obj = bpy.data.objects.new("Roof", mesh)
    bpy.context.collection.objects.link(roof_obj)
    ensure_uv_and_vcol(roof_obj, (0.94, 0.97, 1.0), bottom_rgb=(0.76, 0.87, 0.96), noise_amt=0.02)
    roof_obj.data.materials.append(roof_mat)

    # Stone chimney
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(1.2, 0.5, 3.65))
    chimney = bpy.context.active_object
    chimney.scale = (0.7, 0.7, 1.6)
    ensure_uv_and_vcol(chimney, (0.46, 0.48, 0.52), bottom_rgb=(0.30, 0.32, 0.36))
    chimney.data.materials.append(stone_mat)

    # Warm glowing windows on front (-Y)
    for wx in (-1.15, 1.15):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(wx, -1.62, 1.35))
        win = bpy.context.active_object
        win.scale = (0.85, 0.08, 0.85)
        ensure_uv_and_vcol(win, (1.0, 0.78, 0.34))
        win.data.materials.append(window_mat)

    # Warm front door
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -1.62, 0.85))
    door = bpy.context.active_object
    door.scale = (0.78, 0.1, 1.55)
    ensure_uv_and_vcol(door, (0.24, 0.13, 0.08))
    door.data.materials.append(wood_mat)

    ground_and_export("mountain_cabin.glb")


if __name__ == "__main__":
    build_pine_tree()
    build_target_bullseye()
    build_target_snowman()
    build_target_ice_ring()
    build_target_golden_bell()
    build_ice_pillar()
    build_mountain_cabin()
    print("ALL 3D MODELS BUILT SUCCESSFULLY")
