"""Independent IG2 Cellpose-SAM load and real-image inference smoke test.

This script never downloads model weights.  It always loads the explicitly
provided path, or models/IG2_full_set_cp_SAM beside this file.
"""
from __future__ import annotations

import argparse
import inspect
from importlib.metadata import version
from pathlib import Path
import sys
import time
import traceback


PROJECT_ROOT = Path(__file__).resolve().parent
DEFAULT_MODEL = PROJECT_ROOT / "models" / "IG2_full_set_cp_SAM"


def package_version(name: str) -> str:
    try:
        return version(name)
    except Exception:
        return "unknown"


def load_image(path: Path, max_dimension: int):
    import numpy as np
    from PIL import Image, ImageOps

    with Image.open(path) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
        original_size = image.size
        if max(image.size) > max_dimension:
            image.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)
        array = np.asarray(image)
    print(f"图像读取成功: {path}")
    print(f"图像尺寸: 原始={original_size[0]}x{original_size[1]}, 推理={array.shape[1]}x{array.shape[0]}")
    return array


def masks_to_polygons(masks) -> tuple[int, int]:
    import numpy as np
    from skimage import measure

    labels = np.unique(masks)
    labels = labels[labels > 0]
    polygon_count = 0
    polygon_points = 0
    for label in labels:
        contours = measure.find_contours((masks == label).astype("uint8"), 0.5)
        if not contours:
            continue
        contour = max(contours, key=len)
        if len(contour) >= 3:
            polygon_count += 1
            polygon_points += len(contour)
    return polygon_count, polygon_points


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--image", type=Path, help="真实图片路径；提供后执行完整推理和 polygon 转换")
    parser.add_argument("--max-dimension", type=int, default=768, help="CPU 冒烟测试的最长边缩放值")
    args = parser.parse_args()

    model_path = args.model.expanduser().resolve()
    print(f"模型路径: {model_path}")
    print(f"exists: {model_path.exists()}")
    print(f"is_file: {model_path.is_file()}")
    if not model_path.is_file():
        raise FileNotFoundError(model_path)
    print(f"文件大小(bytes): {model_path.stat().st_size}")
    print(f"文件大小(MiB): {model_path.stat().st_size / (1024 * 1024):.2f}")

    import torch
    import cellpose
    from cellpose import models

    cuda_available = bool(torch.cuda.is_available())
    device = torch.device("cuda" if cuda_available else "cpu")
    print(f"Python版本: {sys.version.replace(chr(10), ' ')}")
    print(f"Cellpose版本: {package_version('cellpose')}")
    print(f"Torch版本: {torch.__version__}")
    print(f"CUDA状态: {cuda_available}")
    print(f"设备: {device}")
    print(f"Cellpose模块: {Path(cellpose.__file__).resolve()}")

    started = time.perf_counter()
    model = models.CellposeModel(
        gpu=cuda_available,
        device=device,
        pretrained_model=str(model_path),
    )
    print(f"模型加载成功 ({time.perf_counter() - started:.3f}s)")

    if args.image is None:
        print("未提供 --image；模型加载测试完成，未执行推理。")
        return 0

    image_path = args.image.expanduser().resolve()
    if not image_path.is_file():
        raise FileNotFoundError(image_path)
    image = load_image(image_path, max(64, args.max_dimension))
    eval_kwargs = {
        "flow_threshold": 0.4,
        "cellprob_threshold": 0.0,
        "min_size": 15,
        "max_size_fraction": 0.4,
        "tile_overlap": 0.1,
    }
    accepted = set(inspect.signature(model.eval).parameters)
    eval_kwargs = {key: value for key, value in eval_kwargs.items() if key in accepted}
    started = time.perf_counter()
    result = model.eval(image, **eval_kwargs)
    masks = result[0] if isinstance(result, (tuple, list)) else result
    if isinstance(masks, list):
        masks = masks[0]

    import numpy as np

    masks = np.squeeze(np.asarray(masks))
    if masks.ndim != 2:
        raise RuntimeError(f"模型返回掩膜维度异常: {masks.shape}")
    mask_count = int(np.count_nonzero(np.unique(masks) > 0))
    polygon_count, polygon_points = masks_to_polygons(masks)
    print(f"推理成功 ({time.perf_counter() - started:.3f}s)")
    print(f"instance masks数量: {mask_count}")
    print(f"polygon数量: {polygon_count}")
    print(f"polygon总顶点数: {polygon_points}")
    if polygon_count <= 0:
        raise RuntimeError("推理完成但未生成任何 polygon")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SystemExit:
        raise
    except Exception:
        traceback.print_exc()
        raise SystemExit(1)
