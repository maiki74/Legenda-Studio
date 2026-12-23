# python · gpu_runtime.py · process-local CUDA runtime · Windows · Python 3.10+
import ctypes
import os
from pathlib import Path
import sys

_DIRECTORY_HANDLES = []
_LIBRARY_HANDLES = []
_CONFIGURED = False
REQUIRED_DLLS = ("cudart64_12.dll", "cublasLt64_12.dll", "cublas64_12.dll", "cudnn64_9.dll")


def local_libraries():
    """Search only the active virtual environment's installed NVIDIA packages."""
    root = Path(sys.prefix) / "Lib" / "site-packages" / "nvidia"
    if not root.is_dir():
        return {}
    return {file.name.lower(): file for file in root.rglob("*.dll") if file.is_file()}


def configure_cuda():
    global _CONFIGURED
    if _CONFIGURED or os.name != "nt":
        return
    libraries = local_libraries()
    missing = [name for name in REQUIRED_DLLS if name.lower() not in libraries]
    if missing:
        raise RuntimeError("Incomplete local GPU runtime: "+", ".join(missing)+
                           ". Prepare the libraries with setup.ps1 -InstallGpu. CPU mode was not enabled.")
    folders = sorted({str(path.parent.resolve()) for path in libraries.values()})
    # Both are process-local. No system PATH/registry/driver is modified.
    existing = os.environ.get("PATH", "")
    existing_parts = {part.casefold() for part in existing.split(os.pathsep)}
    prepend = [folder for folder in folders if folder.casefold() not in existing_parts]
    os.environ["PATH"] = os.pathsep.join(prepend + [existing])
    for folder in folders:
        _DIRECTORY_HANDLES.append(os.add_dll_directory(folder))
    try:
        for name in REQUIRED_DLLS:
            _LIBRARY_HANDLES.append(ctypes.WinDLL(str(libraries[name.lower()].resolve())))
    except OSError as error:
        raise RuntimeError("Could not load the local GPU runtime: "+str(error)+
                           ". CPU mode was not enabled.") from error
    _CONFIGURED = True


def loaded_cuda_paths():
    if os.name != "nt":
        return {}
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetModuleHandleW.argtypes = [ctypes.c_wchar_p]
    kernel.GetModuleHandleW.restype = ctypes.c_void_p
    kernel.GetModuleFileNameW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_uint32]
    kernel.GetModuleFileNameW.restype = ctypes.c_uint32
    result = {}
    for name in REQUIRED_DLLS:
        handle = kernel.GetModuleHandleW(name)
        if handle:
            buffer = ctypes.create_unicode_buffer(32768)
            if kernel.GetModuleFileNameW(handle, buffer, len(buffer)):
                result[name] = buffer.value
    return result
