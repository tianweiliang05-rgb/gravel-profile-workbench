"""Local Cellpose-SAM/ImageGrains 2.0 bridge for the gravel research workbench.

The module is intentionally imported lazily by ai_proxy_server.py.  The web UI can
therefore still run all manual/offline tools even when ImageGrains/Cellpose are
not installed.
"""
from __future__ import annotations

from pathlib import Path
import base64
import io
import json
import os
import threading
import time
import traceback
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent
APP_DIR = PROJECT_ROOT
MODEL_DIR = PROJECT_ROOT / "models"
DEFAULT_IG2_MODEL = MODEL_DIR / "IG2_full_set_cp_SAM"
CONFIG_PATH = PROJECT_ROOT / "config.json"
MODEL_DIR.mkdir(exist_ok=True)

_MODEL_CACHE: dict[tuple[str, str], Any] = {}
_MODEL_LOAD_RESULTS: dict[tuple[str, str], dict[str, Any]] = {}
_MODEL_LOCK = threading.Lock()


def _version(name: str) -> str | None:
    try:
        from importlib.metadata import version
        return version(name)
    except Exception:
        return None


def _torch_info() -> dict[str, Any]:
    try:
        import torch
        cuda = bool(torch.cuda.is_available())
        mps = bool(getattr(torch.backends, "mps", None) and torch.backends.mps.is_available())
        return {
            "installed": True,
            "version": getattr(torch, "__version__", ""),
            "cuda": cuda,
            "mps": mps,
            "device_name": torch.cuda.get_device_name(0) if cuda else ("Apple MPS" if mps else "CPU"),
        }
    except Exception as exc:
        return {"installed": False, "error": str(exc), "cuda": False, "mps": False, "device_name": "CPU"}


def _configured_model_path() -> Path | None:
    """Return config.json's explicit model path without making it mandatory."""
    if not CONFIG_PATH.is_file():
        return None
    try:
        payload = json.loads(CONFIG_PATH.read_text(encoding="utf-8-sig"))
        value = str(payload.get("cellpose_model_path", "")).strip()
        if not value:
            return None
        path = Path(value).expanduser()
        if not path.is_absolute():
            path = PROJECT_ROOT / path
        return path
    except Exception:
        return None


def _append_model(out: list[Path], seen: set[str], path: Path | None) -> None:
    if path is None or not path.is_file():
        return
    key = str(path.resolve()).casefold()
    if key not in seen:
        seen.add(key)
        out.append(path.resolve())


def _candidate_model_paths() -> list[Path]:
    """Resolve IG2 weights in a deterministic order without requiring a suffix.

    The project-local extensionless model is authoritative.  When it exists we
    return immediately: no recursive disk scan and no download is attempted.
    """
    if DEFAULT_IG2_MODEL.is_file():
        return [DEFAULT_IG2_MODEL.resolve()]

    out: list[Path] = []
    seen: set[str] = set()

    # 2. Explicit config.json path.
    _append_model(out, seen, _configured_model_path())

    exact_names = (
        "IG2_full_set_cp_SAM",
        "IG2_full_set_cp_SAM.pt",
        "IG2_full_set_cp_SAM.pth",
    )

    # 3. Cellpose's standard model directory.  The no-extension filename is
    # checked first; suffixes are retained only for backwards compatibility.
    cellpose_dir = Path(
        os.environ.get("CELLPOSE_LOCAL_MODELS_PATH", "")
    ).expanduser() if os.environ.get("CELLPOSE_LOCAL_MODELS_PATH", "").strip() else Path.home() / ".cellpose" / "models"
    for name in exact_names:
        _append_model(out, seen, cellpose_dir / name)

    # 4. Explicit environment path and conservative fallback locations.
    env = os.environ.get("IMAGEGRAINS_MODEL", "").strip()
    if env:
        p = Path(env).expanduser()
        if p.is_file():
            _append_model(out, seen, p)
        elif p.is_dir():
            for name in exact_names:
                _append_model(out, seen, p / name)

    roots: list[Path] = [Path.cwd() / "models"]
    try:
        import imagegrains
        roots.append(Path(imagegrains.__file__).resolve().parent)
    except Exception:
        pass
    for root in roots:
        if not root.exists():
            continue
        if root.is_file():
            files = [root]
        else:
            try:
                files = list(root.rglob("*"))
            except Exception:
                files = []
        for p in files:
            if not p.is_file():
                continue
            name = p.name
            lower = name.lower()
            try:
                fsize = p.stat().st_size
            except OSError:
                fsize = 0
            # Published Cellpose model weights are tens of MB to >1 GB.
            # Requiring a non-trivial binary size prevents helper scripts or
            # documentation whose names contain "ImageGrains"/"SAM" from
            # being mistaken for model weights.
            score = (
                name in exact_names
                or ("ig2" in lower and "sam" in lower and fsize > 5_000_000)
                or ("imagegrains" in lower and "sam" in lower and fsize > 5_000_000)
            )
            if not score:
                continue
            key = str(p.resolve()).casefold()
            if key not in seen:
                seen.add(key)
                out.append(p)
    # Prefer the published default model filename, then larger/newer files.
    out.sort(key=lambda p: (0 if p.name == "IG2_full_set_cp_SAM" else 1, -p.stat().st_size if p.exists() else 0))
    return out


def _probe_model_load(model_path: Path, device_label: str, gpu: bool) -> dict[str, Any]:
    key = (str(model_path.resolve()), device_label)
    if key in _MODEL_LOAD_RESULTS:
        return _MODEL_LOAD_RESULTS[key]
    try:
        _load_model(str(model_path.resolve()), device_label, gpu)
        result = {"model_loadable": True, "model_load_error": None}
    except Exception as exc:
        result = {
            "model_loadable": False,
            "model_load_error": f"{type(exc).__name__}: {exc}",
            "model_load_traceback": traceback.format_exc(),
        }
    _MODEL_LOAD_RESULTS[key] = result
    return result


def status() -> dict[str, Any]:
    candidates = _candidate_model_paths()
    model_path = candidates[0] if candidates else None
    ti = _torch_info()
    gpu, device_label = _device_mode("auto", ti)
    load_result = (
        _probe_model_load(model_path, device_label, gpu)
        if model_path is not None
        else {"model_loadable": False, "model_load_error": "model file not found"}
    )
    model_size = model_path.stat().st_size if model_path is not None else None
    result = {
        "ok": True,
        "service": "cellpose-sam-local",
        "model_found": model_path is not None,
        "model_path": str(model_path) if model_path is not None else None,
        "model_size_bytes": model_size,
        "model_size_mb": round(model_size / (1024 * 1024), 2) if model_size is not None else None,
        **load_result,
        "cellpose_version": _version("cellpose"),
        "torch_version": ti.get("version"),
        "cuda_available": bool(ti.get("cuda")),
        "device": device_label,
        "cellpose": _version("cellpose"),
        "imagegrains": _version("imagegrains"),
        "scikit_image": _version("scikit-image"),
        "torch": ti,
        "ig2_model_found": bool(candidates),
        "ig2_models": [str(p) for p in candidates[:10]],
        "recommended_model_name": "IG2_full_set_cp_SAM",
        "model_dir": str(MODEL_DIR),
    }
    return result


def _decode_data_url(data_url: str):
    from PIL import Image
    if not isinstance(data_url, str) or "," not in data_url:
        raise ValueError("缺少有效的图片 dataUrl")
    head, b64 = data_url.split(",", 1)
    if "base64" not in head:
        raise ValueError("仅支持 base64 图片 dataUrl")
    raw = base64.b64decode(b64)
    return Image.open(io.BytesIO(raw)).convert("RGB")


def _resolve_model(model_choice: str, custom_path: str = "") -> tuple[str, str]:
    choice = (model_choice or "ig2_auto").strip()
    custom = (custom_path or "").strip()
    if choice == "custom":
        if not custom:
            raise ValueError("请选择自定义模型权重路径")
        p = Path(custom).expanduser()
        if not p.exists() or not p.is_file():
            raise ValueError(f"自定义模型不存在：{p}")
        return str(p.resolve()), "custom"
    if choice == "ig2_auto":
        candidates = _candidate_model_paths()
        if not candidates:
            raise RuntimeError(
                "未找到 ImageGrains 2.0 的 IG2_full_set_cp_SAM 权重。"
                "请运行“安装_ImageGrains_CellposeSAM.bat”并下载IG2模型，"
                "或把权重放入本软件 models 文件夹。"
            )
        return str(candidates[0].resolve()), "imagegrains-ig2"
    if choice in {"cpsam_v2", "cpsam", "cpdino", "cpdino-vitb"}:
        return choice, "cellpose-builtin"
    # Allow a path passed directly for forward compatibility.
    p = Path(choice).expanduser()
    if p.exists() and p.is_file():
        return str(p.resolve()), "custom"
    raise ValueError(f"未知模型：{choice}")


def _device_mode(requested: str, torch_info: dict[str, Any]) -> tuple[bool, str]:
    req = (requested or "auto").lower()
    if req == "cpu":
        return False, "cpu"
    if req in {"gpu", "cuda", "auto"}:
        if torch_info.get("cuda"):
            return True, "cuda"
        if torch_info.get("mps"):
            return True, "mps"
        if req in {"gpu", "cuda"}:
            raise RuntimeError("已要求GPU，但当前PyTorch未检测到CUDA/MPS设备")
        return False, "cpu"
    return False, "cpu"


def _load_model(model_spec: str, device_label: str, gpu: bool):
    key = (model_spec, device_label)
    with _MODEL_LOCK:
        if key in _MODEL_CACHE:
            return _MODEL_CACHE[key]
        from cellpose import models
        import torch
        # Cellpose 4.0+ uses CellposeModel for Cellpose-SAM.  A model path may
        # point to the ImageGrains 2.0 fine-tuned Cellpose-SAM weights.
        model = models.CellposeModel(
            gpu=gpu,
            device=torch.device(device_label),
            pretrained_model=model_spec,
        )
        _MODEL_CACHE[key] = model
        return model


def _rdp(points: list[tuple[float, float]], epsilon: float) -> list[tuple[float, float]]:
    if len(points) < 3 or epsilon <= 0:
        return points
    import math
    a, b = points[0], points[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    den = math.hypot(dx, dy)
    max_d, idx = 0.0, 0
    for i in range(1, len(points) - 1):
        p = points[i]
        if den:
            d = abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / den
        else:
            d = math.hypot(p[0] - a[0], p[1] - a[1])
        if d > max_d:
            max_d, idx = d, i
    if max_d > epsilon:
        left = _rdp(points[: idx + 1], epsilon)
        right = _rdp(points[idx:], epsilon)
        return left[:-1] + right
    return [a, b]


def _polygon_from_binary(binary, simplify: float, max_points: int):
    from skimage import measure
    contours = measure.find_contours(binary.astype("uint8"), 0.5)
    if not contours:
        return []
    contour = max(contours, key=len)
    pts = [(float(c[1]), float(c[0])) for c in contour]
    if len(pts) >= 2 and pts[0] == pts[-1]:
        pts = pts[:-1]
    if simplify > 0 and len(pts) > 4:
        # close for simplification, then reopen
        closed = pts + [pts[0]]
        pts = _rdp(closed, simplify)
        if len(pts) > 1 and pts[0] == pts[-1]:
            pts = pts[:-1]
    if max_points > 2 and len(pts) > max_points:
        step = len(pts) / max_points
        pts = [pts[min(len(pts) - 1, int(i * step))] for i in range(max_points)]
    return pts if len(pts) >= 3 else []


def _roi_mask(width: int, height: int, roi: list[dict[str, Any]] | None):
    if not roi or len(roi) < 3:
        return None
    import numpy as np
    from PIL import Image, ImageDraw
    canvas = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(canvas)
    draw.polygon([(float(p["x"]), float(p["y"])) for p in roi], fill=255)
    return np.asarray(canvas) > 0


def segment(payload: dict[str, Any]) -> dict[str, Any]:
    import numpy as np
    from skimage.measure import regionprops

    started = time.perf_counter()
    image = _decode_data_url(payload.get("imageDataUrl", ""))
    arr = np.asarray(image)
    height, width = arr.shape[:2]

    model_spec, model_kind = _resolve_model(payload.get("model", "ig2_auto"), payload.get("customModelPath", ""))
    ti = _torch_info()
    gpu, device_label = _device_mode(payload.get("device", "auto"), ti)
    model = _load_model(model_spec, device_label, gpu)

    flow_threshold = float(payload.get("flowThreshold", 0.4))
    cellprob_threshold = float(payload.get("cellprobThreshold", 0.0))
    min_size = max(1, int(float(payload.get("minSize", 15))))
    max_size_fraction = float(payload.get("maxSizeFraction", 0.4))
    tile_overlap = float(payload.get("tileOverlap", 0.1))
    simplify = max(0.0, float(payload.get("simplifyEpsilon", 1.2)))
    max_points = max(16, int(float(payload.get("maxPoints", 260))))
    min_minor = max(0.0, float(payload.get("minMinorPx", 8)))
    max_grains = max(1, int(float(payload.get("maxGrains", 3000))))

    kwargs = dict(
        flow_threshold=flow_threshold,
        cellprob_threshold=cellprob_threshold,
        min_size=min_size,
        max_size_fraction=max_size_fraction,
        tile_overlap=tile_overlap,
    )
    # Keep compatibility across Cellpose 4.x patch releases by passing only
    # parameters supported by the installed eval() signature.
    import inspect
    try:
        accepted = set(inspect.signature(model.eval).parameters)
        kwargs = {k: v for k, v in kwargs.items() if k in accepted}
    except Exception:
        pass
    result = model.eval(arr, **kwargs)
    masks = result[0] if isinstance(result, (tuple, list)) else result
    if isinstance(masks, list):
        masks = masks[0]
    masks = np.asarray(masks)
    if masks.ndim != 2:
        masks = np.squeeze(masks)
    if masks.shape != (height, width):
        raise RuntimeError(f"模型返回掩膜尺寸异常：{masks.shape}，输入为 {(height, width)}")

    roi = _roi_mask(width, height, payload.get("roi"))
    if roi is not None:
        masks = masks.copy()
        masks[~roi] = 0

    # regionprops works on integer labels.  Sorting by area keeps the largest
    # scientifically useful clasts if a user sets a finite max_grains.
    props = sorted(regionprops(masks.astype(np.int32)), key=lambda r: r.area, reverse=True)
    grains: list[dict[str, Any]] = []
    filtered_minor = 0
    for prop in props:
        if len(grains) >= max_grains:
            break
        if float(getattr(prop, "minor_axis_length", 0.0)) < min_minor:
            filtered_minor += 1
            continue
        binary = masks == prop.label
        pts = _polygon_from_binary(binary, simplify, max_points)
        if len(pts) < 3:
            continue
        grains.append({
            "label": int(prop.label),
            "points": [[round(x, 3), round(y, 3)] for x, y in pts],
            "areaPx": int(prop.area),
            "majorAxisPx": float(getattr(prop, "major_axis_length", 0.0)),
            "minorAxisPx": float(getattr(prop, "minor_axis_length", 0.0)),
            "eccentricity": float(getattr(prop, "eccentricity", 0.0)),
            "solidity": float(getattr(prop, "solidity", 0.0)),
            "orientationRad": float(getattr(prop, "orientation", 0.0)),
            "centroid": [float(prop.centroid[1]), float(prop.centroid[0])],
        })

    elapsed = time.perf_counter() - started
    return {
        "ok": True,
        "width": width,
        "height": height,
        "model": model_spec,
        "modelKind": model_kind,
        "device": device_label,
        "grainCount": len(grains),
        "rawInstanceCount": len(props),
        "filteredByMinorAxis": filtered_minor,
        "elapsedSeconds": round(elapsed, 3),
        "grains": grains,
        "settings": {
            "flowThreshold": flow_threshold,
            "cellprobThreshold": cellprob_threshold,
            "minSize": min_size,
            "minMinorPx": min_minor,
            "maxSizeFraction": max_size_fraction,
            "tileOverlap": tile_overlap,
        },
    }
