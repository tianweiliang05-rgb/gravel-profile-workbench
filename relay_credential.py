"""Store the relay token in the current Windows user's Credential Manager.

The token is never written to the web-served application directory or a config
file.  The desktop app imports read_relay_api_key() only for its local proxy.
"""

import ctypes
from ctypes import wintypes
import getpass
import json
import sys
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener


TARGET = "GravelResearchWorkbench/qiuqiutoken.net"
CRED_TYPE_GENERIC = 1
CRED_PERSIST_LOCAL_MACHINE = 2
ERROR_NOT_FOUND = 1168


class FILETIME(ctypes.Structure):
    _fields_ = [("dwLowDateTime", wintypes.DWORD), ("dwHighDateTime", wintypes.DWORD)]


class CREDENTIALW(ctypes.Structure):
    _fields_ = [
        ("Flags", wintypes.DWORD),
        ("Type", wintypes.DWORD),
        ("TargetName", wintypes.LPWSTR),
        ("Comment", wintypes.LPWSTR),
        ("LastWritten", FILETIME),
        ("CredentialBlobSize", wintypes.DWORD),
        ("CredentialBlob", ctypes.POINTER(ctypes.c_ubyte)),
        ("Persist", wintypes.DWORD),
        ("AttributeCount", wintypes.DWORD),
        ("Attributes", ctypes.c_void_p),
        ("TargetAlias", wintypes.LPWSTR),
        ("UserName", wintypes.LPWSTR),
    ]


def _api():
    if sys.platform != "win32":
        raise RuntimeError("Windows Credential Manager is required")
    adv = ctypes.WinDLL("Advapi32.dll", use_last_error=True)
    adv.CredWriteW.argtypes = [ctypes.POINTER(CREDENTIALW), wintypes.DWORD]
    adv.CredWriteW.restype = wintypes.BOOL
    adv.CredReadW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                              ctypes.POINTER(ctypes.POINTER(CREDENTIALW))]
    adv.CredReadW.restype = wintypes.BOOL
    adv.CredFree.argtypes = [ctypes.c_void_p]
    adv.CredFree.restype = None
    return adv


def write_relay_api_key(key):
    key = key.strip()
    if not key.startswith("sk-") or len(key) < 20 or any(c.isspace() for c in key):
        raise ValueError("API token has an unexpected format")
    raw = key.encode("utf-16-le")
    buf = (ctypes.c_ubyte * len(raw)).from_buffer_copy(raw)
    cred = CREDENTIALW()
    cred.Type = CRED_TYPE_GENERIC
    cred.TargetName = TARGET
    cred.Comment = "Gravel research workbench image-edit relay credential"
    cred.CredentialBlobSize = len(raw)
    cred.CredentialBlob = ctypes.cast(buf, ctypes.POINTER(ctypes.c_ubyte))
    cred.Persist = CRED_PERSIST_LOCAL_MACHINE
    cred.UserName = ""
    if not _api().CredWriteW(ctypes.byref(cred), 0):
        raise ctypes.WinError(ctypes.get_last_error())


def read_relay_api_key():
    adv = _api()
    ptr = ctypes.POINTER(CREDENTIALW)()
    if not adv.CredReadW(TARGET, CRED_TYPE_GENERIC, 0, ctypes.byref(ptr)):
        code = ctypes.get_last_error()
        if code == ERROR_NOT_FOUND:
            return None
        raise ctypes.WinError(code)
    try:
        blob = ctypes.string_at(ptr.contents.CredentialBlob,
                                ptr.contents.CredentialBlobSize)
        return blob.decode("utf-16-le")
    finally:
        adv.CredFree(ctypes.cast(ptr, ctypes.c_void_p))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def probe_models():
    token = read_relay_api_key()
    if not token:
        return {"credential_present": False, "http_status": None,
                "gpt_image_2_listed": None}
    req = Request("https://api.qiuqiutoken.net/v1/models",
                  headers={"Authorization": "Bearer " + token,
                           "Accept": "application/json"})
    opener = build_opener(NoRedirect)
    try:
        with opener.open(req, timeout=20) as resp:
            payload = json.load(resp)
            ids = {item.get("id") for item in payload.get("data", [])
                   if isinstance(item, dict)}
            return {"credential_present": True, "http_status": resp.status,
                    "gpt_image_2_listed": "gpt-image-2" in ids,
                    "model_count": len(ids), "model_ids": sorted(ids)}
    except HTTPError as exc:
        return {"credential_present": True, "http_status": exc.code,
                "gpt_image_2_listed": None}
    except (URLError, TimeoutError, OSError) as exc:
        return {"credential_present": True, "http_status": None,
                "gpt_image_2_listed": None,
                "connection_error_type": type(exc).__name__}


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("set", "check", "probe"):
        raise SystemExit("Usage: relay_credential.py set|check|probe")
    mode = sys.argv[1]
    if mode == "set":
        if not sys.stdin.isatty():
            raise SystemExit("An interactive terminal is required")
        key = getpass.getpass("Relay API token (input hidden): ")
        write_relay_api_key(key)
        print("Credential stored and verified:", read_relay_api_key() == key.strip())
    elif mode == "check":
        print("Credential configured:", bool(read_relay_api_key()))
    else:
        print(json.dumps(probe_models(), ensure_ascii=False))


if __name__ == "__main__":
    main()
