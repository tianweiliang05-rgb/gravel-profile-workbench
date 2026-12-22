from pathlib import Path
from hashlib import md5
from urllib.request import Request, urlopen

MODEL = "IG2_full_set_cp_SAM"
SOURCE = f"https://zenodo.org/records/15728186/files/{MODEL}?download=1"
EXPECTED_MD5 = "5a5b74bc70a63b6605afd50465240969"
CHUNK = 4 * 1024 * 1024


def checksum(path):
    digest = md5()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(CHUNK), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    target = Path(__file__).resolve().parent / "models" / MODEL
    target.parent.mkdir(exist_ok=True)
    if target.is_file() and checksum(target) == EXPECTED_MD5:
        print("本地模型已经通过校验。")
        return

    partial = target.with_suffix(".part")
    if partial.exists() and checksum(partial) == EXPECTED_MD5:
        partial.replace(target)
        return
    offset = partial.stat().st_size if partial.exists() else 0
    headers = {"User-Agent": "gravel-profile-workbench/5.6"}
    if offset:
        headers["Range"] = f"bytes={offset}-"
    print("正在下载 IG2 权重（约 1.2 GB）…", flush=True)
    from urllib.error import HTTPError
    try:
        response = urlopen(Request(SOURCE, headers=headers), timeout=120)
    except HTTPError as exc:
        if exc.code != 416 or not offset:
            raise
        response = urlopen(Request(SOURCE, headers={"User-Agent": headers["User-Agent"]}), timeout=120)
    with response:
        resume = response.status == 206 and response.headers.get("Content-Range", "").startswith(f"bytes {offset}-")
        if response.status == 206 and not resume:
            raise RuntimeError("续传起点不符，请重试。")
        with partial.open("ab" if resume else "wb") as out:
            for chunk in iter(lambda: response.read(CHUNK), b""):
                out.write(chunk)
    if checksum(partial) != EXPECTED_MD5:
        partial.unlink()
        raise SystemExit("下载校验失败。请重试或从 Zenodo 手动下载模型。")
    partial.replace(target)
    print("模型校验完成。重新启动工作台并点击“检查环境”。")


if __name__ == "__main__":
    main()
