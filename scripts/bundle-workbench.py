"""Build a deduplicated offline archive from unmodified, pinned upstream distributions."""
from hashlib import sha256, file_digest
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
from subprocess import run
import json
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
KIT = ROOT / "release/coop-kit"
REPO = "https://github.com/bluenight258/arknights-stronghold-ai/releases/download/"
PACKS = {
    "41": ("0.8.41", "1feb76f0978a491d6bfdbd9e9e15ed42795d9ae5037297b11ee58c3931bce187"),
    "39": ("0.8.39", "6d8041ee97084e789ed1f9ad68a33be84fce07bbfe5068bfbdb927c85b23354d"),
    "38": ("0.8.38", "d1ea1b6ff202bb75843f4e66aba6cdd382cf3a0e4be57c829cd20f80a42a481b"),
    "82": ("8.2", "f977ef388d5336425070bd87d1dcf2d3c900f434ccb3572ae48ff072f2f2c21a"),
    "81": ("8.1", "d055c46d33ffea669bb7eec5ce12c65280ee3abf35b840b70468209e98bb3c6c"),
}


def verified(path, digest, url=""):
    if not path.exists() and url and "--download" in sys.argv:
        urllib.request.urlretrieve(url, path)
    with path.open("rb") as stream:
        if file_digest(stream, "sha256").hexdigest() != digest:
            raise ValueError(f"Unexpected checksum: {path.name}")
    return path


def build():
    KIT.mkdir(parents=True, exist_ok=True)
    target = KIT / "workbench.zip"
    index = {}
    def store(name, data):
        digest = sha256(data).hexdigest()
        if digest not in out.NameToInfo:
            out.writestr(digest, data)
        if name in files:
            raise ValueError(name)
        files[name] = digest

    with ZipFile(target.with_suffix(".tmp"), "w", ZIP_DEFLATED, compresslevel=4) as out:
        for key, (version, digest) in PACKS.items():
            print("Packaging", version, flush=True)
            filename = f"StrongholdAI-V{version}-FullExperience-Portable-win64.zip"
            if key == "81":
                filename = "StrongholdAI-Solo-AlphaArk-Portable-win64.zip"
            if key == "82":
                filename = "StrongholdAI-V8.2-AlphaArk-Portable-win64.zip"
            path = verified(KIT / filename, digest, REPO + f"v{version}-2.8.01/" + filename)
            files = index[key] = {}
            with ZipFile(path) as source:
                for item in source.infolist():
                    name = item.filename.partition("/")[2]
                    if name and not item.is_dir():
                        store(name, source.read(item))
                if key == "39":
                    # Use the author's own allowlist, runtime checks and ONNX inspector.
                    archive = "ArkHarness-v0.7.0-windows-x64-portable.zip"
                    solo = verified(KIT / archive, "b9800b2a9901540f1d62d0283e8405af500ffeaf02605ef245ed159f610424ef",
                                    "https://github.com/ArkStrongholdRL/ArkHarness/releases/download/v0.7.0/" + archive)
                    with TemporaryDirectory() as tmp:
                        base = Path(tmp)
                        for item in source.infolist():
                            item.filename = item.filename.partition("/")[2]
                            if item.filename:
                                source.extract(item, base)
                        run([base / "runtime/python/python.exe", "-I", "-B", "-X", "utf8", "-c",
                             "from pathlib import Path; from agent.solo20_assets import import_solo20_assets; "
                             "import sys; assert len(import_solo20_assets(Path(sys.argv[1]), Path('stronghold_maa').resolve())) == 7",
                             solo], check=True, cwd=base)
                        for file in (base / "stronghold_maa/models/solo20").rglob("*"):
                            if file.is_file():
                                store(file.relative_to(base).as_posix(), file.read_bytes())
        # The optional Node sidecar is still supported, but ships separately
        # from 0.8.x. Preserve its node.exe, reference tables, source and notices.
        name = "StrongholdAI-V8.3.5.2-FullExperience-Portable-win64.zip"
        sidecar = verified(KIT / name, "f9ce2ef2773f90a0c7b558a651445ae20a7ef6f52f3606ad60d3f6531d11fe29",
                           REPO + "v8.3.5.2-2.8.01/" + name)
        with ZipFile(sidecar) as source:
            files = index["41"]
            for item in source.infolist():
                path = item.filename.partition("/")[2]
                if not item.is_dir() and path.startswith(("runtime/node/", "stronghold_maa/packet_sidecar/")):
                    store(path, source.read(item))
                    for key in ("39", "38"):
                        index[key].setdefault(path, files[path])
        for path, digest in index["41"].items():
            if path.startswith(("stronghold_maa/alpha_stronghold/", "stronghold_maa/weights/economy/garrison_sp3/",
                                "stronghold_maa/weights/economy/alpha_stronghold_v440/",
                                "模型许可/Garrison-SP3/", "模型许可/AlphaStronghold/", "模型许可/ArkHarness/")):
                index["39"].setdefault(path, digest)
        out.writestr("index.json", json.dumps(index, ensure_ascii=False))
    target.with_suffix(".tmp").replace(target)
    with target.open("rb") as f:
        target.with_suffix(".sha256").write_text(file_digest(f, "sha256").hexdigest(), encoding="ascii")
    print(target, target.stat().st_size)


if __name__ == "__main__":
    build()
