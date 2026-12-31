#!/usr/bin/env python3
"""Losslessly recompress WebP images when the result is byte-identical in pixels and smaller.

Usage: python3 scripts/optimize-images.py [--dry-run] [root ...]
Default roots: images/cells, images/gallery, images/characters, images/pet, images/decor
Requires Pillow. Never modifies an image unless decoded pixels match exactly.
"""
import io, os, re, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from PIL import Image

SKIP_NAMES = {"hero.webp"}

def optimize(path):
    before = os.path.getsize(path)
    base = os.path.basename(path)
    # 文件名自带内容哈希的图集（e_*.xxxxxxxx.webp / b_*.xxxxxxxx.webp）不能原地重压：名字就是内容指纹
    if before < 4000 or base in SKIP_NAMES or re.search(r"\.[0-9a-f]{8}\.webp$", base):
        return (path, before, before, "skip")
    try:
        im = Image.open(path)
        if getattr(im, "n_frames", 1) > 1:
            return (path, before, before, "animated")
        pixels = im.tobytes()
        buf = io.BytesIO()
        im.save(buf, "WEBP", lossless=True, method=6, quality=100, exact=True)
        out = buf.getvalue()
        if len(out) >= before:
            return (path, before, before, "no-gain")
        chk = Image.open(io.BytesIO(out))
        if chk.tobytes() != pixels or chk.size != im.size:
            return (path, before, before, "pixel-diff")
        return (path, before, len(out), "saved", out)
    except Exception as exc:
        return (path, before, before, "error:" + str(exc)[:80])

def main():
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    dry = "--dry-run" in sys.argv
    roots = args or ["images/cells", "images/gallery", "images/characters", "images/pet", "images/decor"]
    files = []
    for root in roots:
        if os.path.isfile(root):
            files.append(root); continue
        for d, _, fs in os.walk(root):
            for f in fs:
                if f.lower().endswith(".webp"):
                    files.append(os.path.join(d, f))
    files = sorted(set(files))
    total_before = total_after = saved_n = 0
    started = time.time()
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(optimize, f) for f in files]
        for fut in as_completed(futs):
            r = fut.result()
            path, before, after, status = r[:4]
            total_before += before; total_after += after
            if status == "saved":
                saved_n += 1
                if not dry:
                    with open(path, "wb") as fh:
                        fh.write(r[4])
                print(f"saved {before}->{after} ({(1-after/before)*100:.1f}%) {path}", flush=True)
            elif status not in ("skip", "no-gain"):
                print(f"{status} {path}", flush=True)
    print(f"done files={len(files)} saved={saved_n} bytes {total_before}->{total_after} "
          f"(-{(1-total_after/max(1,total_before))*100:.2f}%) in {time.time()-started:.1f}s", flush=True)

if __name__ == "__main__":
    main()
