import struct
def load_mo(path):
    b=open(path,'rb').read()
    magic,rev,n,off_o,off_t=struct.unpack_from('<Iiiii',b,0)
    assert magic==0x950412de
    d={}
    for i in range(n):
        o_len,o_off=struct.unpack_from('<ii',b,off_o+i*8)
        t_len,t_off=struct.unpack_from('<ii',b,off_t+i*8)
        k=b[o_off:o_off+o_len].decode('utf-8','replace')
        v=b[t_off:t_off+t_len].decode('utf-8','replace')
        d[k]=v
    return d
