"""极简 PNG 读写（只用标准库）。

只为这个仓库的素材重新着色服务：能读 8 位 RGBA / RGB / 调色板 / 灰度，
能写 8 位 RGBA。不支持隔行、16 位、ICC 之类，遇到就直接报错，
免得悄悄读错色。
"""
import zlib
import struct


def read_png(path):
    """返回 (w, h, pixels)，pixels[y][x] = (r, g, b, a)。"""
    d = open(path, "rb").read()
    pos, idat, plte, trns = 8, b"", None, None
    w = h = bd = ct = None
    while pos < len(d):
        ln = struct.unpack(">I", d[pos:pos + 4])[0]
        typ = d[pos + 4:pos + 8]
        data = d[pos + 8:pos + 8 + ln]
        if typ == b"IHDR":
            w, h, bd, ct, _, _, il = struct.unpack(">IIBBBBB", data)
            if il:
                raise ValueError("不支持隔行 PNG")
        elif typ == b"PLTE":
            plte = [(data[i], data[i + 1], data[i + 2]) for i in range(0, len(data), 3)]
        elif typ == b"tRNS":
            trns = data
        elif typ == b"IDAT":
            idat += data
        pos += 12 + ln

    raw = zlib.decompress(idat)
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ct]
    if bd not in (1, 2, 4, 8):
        raise ValueError("只处理 1/2/4/8 位深度（当前 %d）" % bd)
    bpp_bits = bd * channels
    stride = (w * bpp_bits + 7) // 8
    fbpp = max(1, bpp_bits // 8)  # 滤波按整字节走

    rows, prev, i = [], bytearray(stride), 0
    for _ in range(h):
        f = raw[i]; i += 1
        line = bytearray(raw[i:i + stride]); i += stride
        if f == 1:
            for x in range(fbpp, stride):
                line[x] = (line[x] + line[x - fbpp]) & 255
        elif f == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif f == 3:
            for x in range(stride):
                a = line[x - fbpp] if x >= fbpp else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif f == 4:
            for x in range(stride):
                a = line[x - fbpp] if x >= fbpp else 0
                b = prev[x]
                c = prev[x - fbpp] if x >= fbpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        rows.append(line)
        prev = line

    def samples(line):
        """把一行解成每个像素的原始样本（未按位深归一化）。"""
        if bd == 8:
            return list(line[:w * channels])
        per = 8 // bd
        mask = (1 << bd) - 1
        out = []
        for byte in line:
            for k in range(per):
                out.append((byte >> (8 - bd * (k + 1))) & mask)
        return out[:w * channels]

    full = (1 << bd) - 1
    pixels = []
    for y in range(h):
        sm = samples(rows[y])
        line = []
        for x in range(w):
            base = x * channels
            if ct == 2:
                line.append((sm[base], sm[base + 1], sm[base + 2], 255))
            elif ct == 3:
                idx = sm[base]
                r, g, b = plte[idx]
                a = trns[idx] if (trns and idx < len(trns)) else 255
                line.append((r, g, b, a))
            elif ct == 6:
                line.append((sm[base], sm[base + 1], sm[base + 2], sm[base + 3]))
            elif ct == 0:
                g = sm[base] * 255 // full if bd < 8 else sm[base]
                line.append((g, g, g, 255))
            else:  # ct == 4
                g = sm[base] * 255 // full if bd < 8 else sm[base]
                a = sm[base + 1] * 255 // full if bd < 8 else sm[base + 1]
                line.append((g, g, g, a))
        pixels.append(line)
    return w, h, pixels


def write_rgba(path, w, h, getpx):
    """getpx(x, y) -> (r, g, b, a)，写成 8 位 RGBA PNG。"""
    def chunk(t, d):
        c = t + d
        return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xffffffff)

    rows = []
    for y in range(h):
        line = bytearray()
        for x in range(w):
            line += bytes(getpx(x, y))
        rows.append(b"\x00" + bytes(line))

    body = b"\x89PNG\r\n\x1a\n"
    body += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    body += chunk(b"IDAT", zlib.compress(b"".join(rows), 9))
    body += chunk(b"IEND", b"")
    open(path, "wb").write(body)
