"""Read the real window's Shell identity and icon handles without changing OS state."""
import ctypes
import hashlib
import json
import sys
import uuid
from ctypes import wintypes as w


class GUID(ctypes.Structure):
    _fields_ = [('bytes', ctypes.c_ubyte * 16)]

    @classmethod
    def parse(cls, value):
        return cls((ctypes.c_ubyte * 16).from_buffer_copy(uuid.UUID(value).bytes_le))


class PROPERTYKEY(ctypes.Structure):
    _fields_ = [('fmtid', GUID), ('pid', w.DWORD)]


class PROPVARIANT(ctypes.Structure):
    _fields_ = [('vt', w.WORD), ('reserved', w.WORD * 3), ('value', ctypes.c_void_p), ('extra', ctypes.c_void_p)]


ole = ctypes.OleDLL('ole32')
shell = ctypes.OleDLL('shell32')
user = ctypes.WinDLL('user32', use_last_error=True)
gdi = ctypes.WinDLL('gdi32', use_last_error=True)
ole.CoInitialize(None)
shell.SHGetPropertyStoreForWindow.argtypes = [w.HWND, ctypes.POINTER(GUID), ctypes.POINTER(ctypes.c_void_p)]
shell.SHGetPropertyStoreForWindow.restype = ctypes.c_long
ole.PropVariantClear.argtypes = [ctypes.POINTER(PROPVARIANT)]
user.SendMessageTimeoutW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM, w.UINT, w.UINT, ctypes.POINTER(ctypes.c_size_t)]
user.SendMessageTimeoutW.restype = ctypes.c_size_t


class ICONINFO(ctypes.Structure):
    _fields_ = [('icon', w.BOOL), ('x', w.DWORD), ('y', w.DWORD), ('mask', w.HBITMAP), ('color', w.HBITMAP)]


class BITMAP(ctypes.Structure):
    _fields_ = [('type', w.LONG), ('width', w.LONG), ('height', w.LONG), ('stride', w.LONG),
                ('planes', w.WORD), ('bits', w.WORD), ('pixels', ctypes.c_void_p)]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [('size', w.DWORD), ('width', w.LONG), ('height', w.LONG), ('planes', w.WORD),
                ('bits', w.WORD), ('compression', w.DWORD), ('imageSize', w.DWORD),
                ('x', w.LONG), ('y', w.LONG), ('used', w.DWORD), ('important', w.DWORD)]


user.GetIconInfo.argtypes = [w.HICON, ctypes.POINTER(ICONINFO)]
user.LoadImageW.argtypes = [w.HINSTANCE, w.LPCWSTR, w.UINT, ctypes.c_int, ctypes.c_int, w.UINT]
user.LoadImageW.restype = w.HICON
user.DestroyIcon.argtypes = [w.HICON]
user.DrawIconEx.argtypes = [w.HDC, ctypes.c_int, ctypes.c_int, w.HICON, ctypes.c_int,
                           ctypes.c_int, w.UINT, w.HBRUSH, w.UINT]
gdi.GetObjectW.argtypes = [w.HGDIOBJ, ctypes.c_int, ctypes.c_void_p]
gdi.CreateCompatibleDC.argtypes = [w.HDC]
gdi.CreateCompatibleDC.restype = w.HDC
gdi.CreateDIBSection.argtypes = [w.HDC, ctypes.POINTER(BITMAPINFOHEADER), w.UINT,
                               ctypes.POINTER(ctypes.c_void_p), w.HANDLE, w.DWORD]
gdi.CreateDIBSection.restype = w.HBITMAP
gdi.SelectObject.argtypes = [w.HDC, w.HGDIOBJ]
gdi.SelectObject.restype = w.HGDIOBJ
gdi.DeleteObject.argtypes = [w.HGDIOBJ]
gdi.DeleteDC.argtypes = [w.HDC]


def icon_pixels(handle):
    """Hash the actual rendered HICON, rather than just checking it exists."""
    info, bitmap = ICONINFO(), BITMAP()
    if not user.GetIconInfo(handle, ctypes.byref(info)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        gdi.GetObjectW(info.color or info.mask, ctypes.sizeof(bitmap), ctypes.byref(bitmap))
        width, height = bitmap.width, bitmap.height if info.color else bitmap.height // 2
    finally:
        for value in (info.color, info.mask):
            if value:
                gdi.DeleteObject(value)
    header = BITMAPINFOHEADER(size=ctypes.sizeof(BITMAPINFOHEADER), width=width,
                              height=-height, planes=1, bits=32)
    pixels = ctypes.c_void_p()
    dc = gdi.CreateCompatibleDC(None)
    image = gdi.CreateDIBSection(dc, ctypes.byref(header), 0, ctypes.byref(pixels), None, 0)
    old = gdi.SelectObject(dc, image)
    try:
        ctypes.memset(pixels, 0, width * height * 4)
        if not user.DrawIconEx(dc, 0, 0, handle, width, height, 0, None, 3):
            raise ctypes.WinError(ctypes.get_last_error())
        gdi.GdiFlush()
        data = ctypes.string_at(pixels, width * height * 4)
        return {'width': width, 'height': height, 'sha256': hashlib.sha256(data).hexdigest()}
    finally:
        gdi.SelectObject(dc, old)
        gdi.DeleteObject(image)
        gdi.DeleteDC(dc)

hwnd = int(sys.argv[1])
iid = GUID.parse('886d8eeb-8cf2-4446-8d02-cdba1dbdcf99')
store = ctypes.c_void_p()
hr = shell.SHGetPropertyStoreForWindow(hwnd, ctypes.byref(iid), ctypes.byref(store))
if hr < 0:
    raise OSError(f'SHGetPropertyStoreForWindow HRESULT {hr}')
vtable = ctypes.cast(store, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
get_value = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(PROPERTYKEY), ctypes.POINTER(PROPVARIANT))(vtable[5])
release = ctypes.WINFUNCTYPE(w.ULONG, ctypes.c_void_p)(vtable[2])
fmtid = GUID.parse('9f4c2855-9f79-4b39-a8d0-e1d42de1d5f3')
result = {}
try:
    for name, pid in [('appId', 5), ('iconResource', 3), ('relaunchCommand', 2), ('displayName', 4)]:
        key, value = PROPERTYKEY(fmtid, pid), PROPVARIANT()
        hr = get_value(store, ctypes.byref(key), ctypes.byref(value))
        if hr < 0:
            raise OSError(f'IPropertyStore.GetValue {name}: {hr}')
        result[name] = ctypes.wstring_at(value.value) if value.vt == 31 and value.value else None
        ole.PropVariantClear(ctypes.byref(value))
    for name, size in [('smallIcon', 0), ('largeIcon', 1)]:
        handle = ctypes.c_size_t()
        user.SendMessageTimeoutW(hwnd, 0x7F, size, 0, 2, 2000, ctypes.byref(handle))
        result[name] = bool(handle.value)
        if handle.value:
            actual = icon_pixels(handle.value)
            if len(sys.argv) > 2:
                expected = user.LoadImageW(None, sys.argv[2], 1, actual['width'], actual['height'], 0x10)
                if not expected:
                    raise ctypes.WinError(ctypes.get_last_error())
                try:
                    actual['matchesBrandIcon'] = actual == icon_pixels(expected)
                finally:
                    user.DestroyIcon(expected)
            result[name + 'Pixels'] = actual
    print(json.dumps(result, ensure_ascii=True))
finally:
    release(store)
    ole.CoUninitialize()
