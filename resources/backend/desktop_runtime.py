"""Small desktop boundary shared by the server and all Python children."""
import os
import sys
from pathlib import Path

_protected = False

def protect_runtime(extra_writable_dirs=()):
    global _protected
    if _protected:
        return
    _protected = True
    root = Path(os.environ['IKUN_DATA_DIR']).resolve()
    allowed_roots = [root]
    for extra in extra_writable_dirs:
        if extra:
            allowed_roots.append(Path(os.fsdecode(extra)).resolve())
    sys.dont_write_bytecode = True

    def check(p):
        if isinstance(p, (str, bytes, os.PathLike)):
            if os.fsdecode(p).upper() in {'NUL', '\\\\.\\NUL'}:
                return
            p = Path(os.fsdecode(p)).resolve()
            if str(p).upper() == 'NUL':
                return
            if not any(p == allowed or allowed in p.parents for allowed in allowed_roots):
                raise PermissionError(f'IKUN runtime write outside user data denied: {p}')

    def audit(event, args):
        if os.environ.get('IKUN_BLOCK_EXTERNAL') == '1':
            if event == 'socket.connect' and args[1][0] not in {'127.0.0.1', '::1'}:
                raise RuntimeError('External network disabled for offline verification')
            if event == 'socket.getaddrinfo' and args[0] not in {'127.0.0.1', '::1', 'localhost'}:
                raise RuntimeError('External DNS disabled for offline verification')
        if event == 'open':
            _, mode, flags = args
            if (mode and any(c in mode for c in 'wax+')) or (flags and flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND)):
                check(args[0])
        elif event in {'os.mkdir', 'os.remove', 'os.rmdir', 'os.chmod', 'os.utime', 'os.truncate'}:
            check(args[0])
        elif event in {'os.rename', 'os.link', 'os.symlink'}:
            check(args[0]); check(args[1])
    sys.addaudithook(audit)

    # Upstream capability probes also use subprocess.run; hide every descendant.
    import subprocess
    original = subprocess.Popen.__init__
    def hidden(self, *args, **kwargs):
        if os.name == 'nt':
            kwargs['creationflags'] = kwargs.get('creationflags', 0) | subprocess.CREATE_NO_WINDOW
        command = args[0] if args else kwargs.get('args')
        if isinstance(command, (list, tuple)) and command and Path(command[0]).resolve() == Path(sys.executable).resolve():
            # Upstream -I metadata probes ignore PYTHONDONTWRITEBYTECODE.
            command = [command[0], '-B', *command[1:]]
            if args:
                args = (command, *args[1:])
            else:
                kwargs['args'] = command
        requested_cwd = Path(kwargs.get('cwd') or os.getcwd()).resolve()
        if requested_cwd != root and root not in requested_cwd.parents:
            kwargs['cwd'] = str(root)
        original(self, *args, **kwargs)
    subprocess.Popen.__init__ = hidden


def own_process_tree(parent_pid):
    """Kill descendants on normal close, forced Electron exit, or server crash."""
    import ctypes
    from ctypes import wintypes as w
    import threading
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    class Basic(ctypes.Structure):
        _fields_ = [('PerProcessUserTimeLimit', ctypes.c_int64), ('PerJobUserTimeLimit', ctypes.c_int64), ('LimitFlags', w.DWORD), ('MinimumWorkingSetSize', ctypes.c_size_t), ('MaximumWorkingSetSize', ctypes.c_size_t), ('ActiveProcessLimit', w.DWORD), ('Affinity', ctypes.c_size_t), ('PriorityClass', w.DWORD), ('SchedulingClass', w.DWORD)]
    class IO(ctypes.Structure):
        _fields_ = [(n, ctypes.c_uint64) for n in ['ReadOperationCount', 'WriteOperationCount', 'OtherOperationCount', 'ReadTransferCount', 'WriteTransferCount', 'OtherTransferCount']]
    class Extended(ctypes.Structure):
        _fields_ = [('BasicLimitInformation', Basic), ('IoInfo', IO), ('ProcessMemoryLimit', ctypes.c_size_t), ('JobMemoryLimit', ctypes.c_size_t), ('PeakProcessMemoryUsed', ctypes.c_size_t), ('PeakJobMemoryUsed', ctypes.c_size_t)]
    kernel.CreateJobObjectW.argtypes = [ctypes.c_void_p, w.LPCWSTR]
    kernel.CreateJobObjectW.restype = w.HANDLE
    kernel.SetInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD]
    kernel.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
    kernel.GetCurrentProcess.restype = w.HANDLE
    kernel.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
    kernel.OpenProcess.restype = w.HANDLE
    kernel.WaitForSingleObject.argtypes = [w.HANDLE, w.DWORD]
    kernel.CloseHandle.argtypes = [w.HANDLE]
    job = kernel.CreateJobObjectW(None, None)
    limits = Extended()
    limits.BasicLimitInformation.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if not job or not kernel.SetInformationJobObject(job, 9, ctypes.byref(limits), ctypes.sizeof(limits)) or not kernel.AssignProcessToJobObject(job, kernel.GetCurrentProcess()):
        raise ctypes.WinError(ctypes.get_last_error())
    # The handle is deliberately non-inheritable and kept alive until process exit.
    if parent_pid:
        parent = kernel.OpenProcess(0x00100000, False, parent_pid)
        if not parent:
            os._exit(1)
        def watch():
            kernel.WaitForSingleObject(parent, 0xFFFFFFFF)
            kernel.CloseHandle(parent)
            os._exit(0)
        threading.Thread(target=watch, daemon=True).start()
    return job
