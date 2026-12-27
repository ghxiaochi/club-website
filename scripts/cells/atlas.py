import struct
def parse(fn):
    """BATL atlas -> (frames, pages).
    entries: u8 len + name; len==0 -> page switch (u8 len + page.png) or end (len 0).
    a name ending in .png is a page header.
    frame struct = 9 x u16 LE: (flag, x, y, w, h, ox, oy, origW, origH); anchor = canvas centre."""
    b=open(fn,'rb').read(); assert b[:4]==b'BATL', fn
    i=4; frames=[]; pages=[]; page=None
    while i<len(b):
        ln=b[i]; i+=1
        if ln==0:
            ln=b[i]; i+=1
            if ln==0: break
            page=b[i:i+ln].decode('latin1'); i+=ln; pages.append(page); continue
        name=b[i:i+ln].decode('latin1'); i+=ln
        if name.lower().endswith('.png'):
            page=name; pages.append(page); continue
        vals=struct.unpack_from('<9H',b,i); i+=18
        frames.append((page,name,vals))
    return frames,pages
