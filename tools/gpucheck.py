import bpy, time

p = bpy.context.preferences.addons["cycles"].preferences
for t in ("HIP", "ONEAPI", "CUDA", "OPTIX"):
    try:
        p.compute_device_type = t
        p.get_devices_for_type(t) if hasattr(p, "get_devices_for_type") else p.get_devices()
        print("TYPE", t, [(d.name, d.type) for d in p.devices])
    except Exception as e:
        print("TYPE", t, "ERR", e)
s = bpy.context.scene
s.render.engine = "CYCLES"
print("OIDN", [i.identifier for i in s.cycles.bl_rna.properties["denoiser"].enum_items])
for dev in ("GPU", "CPU"):
    try:
        if dev == "GPU":
            p.compute_device_type = "HIP"
            p.get_devices()
            for d in p.devices:
                d.use = d.type == "HIP"
        s.cycles.device = dev
        s.cycles.samples = 128
        s.render.resolution_x = 960
        s.render.resolution_y = 540
        s.render.filepath = "//gpu_%s.png" % dev
        t = time.time()
        bpy.ops.render.render(write_still=False)
        print("RENDER", dev, round(time.time() - t, 2), "s")
    except Exception as e:
        print("RENDER", dev, "ERR", e)
