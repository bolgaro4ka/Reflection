# Ввод: по строке JSON на событие. Linux: XTEST (python3-xlib), Windows: SendInput
import ctypes, json, sys

WIN = sys.platform == 'win32'
# расширенные клавиши: код evdev -> скан-код Windows (остальные совпадают)
EXT = {96:0x1C,97:0x1D,98:0x35,100:0x38,102:0x47,103:0x48,104:0x49,105:0x4B,106:0x4D,107:0x4F,108:0x50,109:0x51,110:0x52,111:0x53,125:0x5B}

if WIN:
    from ctypes import wintypes as w
    ctypes.windll.user32.SetProcessDPIAware()
    class MI(ctypes.Structure):
        _fields_ = [('dx',w.LONG),('dy',w.LONG),('data',w.DWORD),('flags',w.DWORD),('time',w.DWORD),('extra',ctypes.c_size_t)]
    class KI(ctypes.Structure):
        _fields_ = [('vk',w.WORD),('scan',w.WORD),('flags',w.DWORD),('time',w.DWORD),('extra',ctypes.c_size_t)]
    class U(ctypes.Union):
        _fields_ = [('mi',MI),('ki',KI)]
    class INPUT(ctypes.Structure):
        _fields_ = [('type',w.DWORD),('u',U)]
    def send(i):
        ctypes.windll.user32.SendInput(1, ctypes.byref(i), ctypes.sizeof(i))
    def mouse(flags, dx=0, dy=0, data=0):
        send(INPUT(0, U(mi=MI(dx, dy, data & 0xFFFFFFFF, flags, 0, 0))))
    def key(code, down):
        flags = 8 | (0 if down else 2) | (1 if code in EXT else 0)
        send(INPUT(1, U(ki=KI(0, EXT.get(code, code), flags, 0, 0))))
    def move(x, y): ctypes.windll.user32.SetCursorPos(x, y)
    def rel(x, y): mouse(1, x, y)
    def button(b, down): mouse([2, 0x20, 8][b] if down else [4, 0x40, 0x10][b])
    def wheel(d): mouse(0x800, data=-120 if d > 0 else 120)
    def flush(): pass
else:
    from Xlib import X, display
    from Xlib.ext import xtest
    d = display.Display()
    def fake(kind, detail=0, **kw): xtest.fake_input(d, kind, detail, **kw)
    def key(code, down): fake(X.KeyPress if down else X.KeyRelease, code + 8)
    def move(x, y): fake(X.MotionNotify, x=x, y=y)
    def rel(x, y): fake(X.MotionNotify, 1, x=x, y=y)
    def button(b, down): fake(X.ButtonPress if down else X.ButtonRelease, b + 1)
    def wheel(v):
        b = 5 if v > 0 else 4
        fake(X.ButtonPress, b); fake(X.ButtonRelease, b)
    def flush(): d.flush()

for line in sys.stdin:
    try:
        e = json.loads(line)
        t = e['t']
        if t == 'move': move(e['x'], e['y'])
        elif t == 'rel': rel(e['x'], e['y'])
        elif t == 'button': button(e['b'], e['down'])
        elif t == 'wheel': wheel(e['d'])
        elif t == 'key': key(e['code'], e['down'])
        flush()
    except Exception as error:
        print(error, file=sys.stderr, flush=True)
