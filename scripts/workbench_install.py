"""Expand one original distribution into its own writable directory, only once."""
from hashlib import file_digest, sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
import subprocess
import sys


def install(bundle, destination, edition, model):
    if edition not in ("41", "39", "38", "82", "81"):
        raise ValueError("Unknown edition")
    # The 0.8.38 Qt distribution contains some paths longer than MAX_PATH.
    destination = destination.resolve()
    if sys.platform == "win32" and not str(destination).startswith("\\\\"):
        destination = Path("\\\\?\\" + str(destination))
    target = destination / edition
    if target.exists():
        if (target / ".hub-installed").is_file():
            return
        raise FileExistsError("Existing directory has no installation record")
    with bundle.open("rb") as stream:
        if file_digest(stream, "sha256").hexdigest() != bundle.with_suffix(".sha256").read_text().strip():
            raise ValueError("Workbench checksum mismatch")
    destination.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination) as tmp, ZipFile(bundle) as archive:
        stage = Path(tmp) / edition
        for name, digest in json.loads(archive.read("index.json"))[edition].items():
            path = stage / name
            if not path.resolve().is_relative_to(stage.resolve()) or ":" in name:
                raise ValueError(name)
            data = archive.read(digest)
            if sha256(data).hexdigest() != digest:
                raise ValueError(name)
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as f:
                f.write(data)
        if edition == "41":
            with model.open("rb") as f:
                if file_digest(f, "sha256").hexdigest() != "f25e35defad236320f40d2d82325abec729c9a9f3984a780bd7efdfc07c68b78":
                    raise ValueError("V8 model checksum mismatch")
            subprocess.run([stage / "runtime/python/python.exe", "-I", "-B", "-X", "utf8",
                            "stronghold_maa/model_library.py", "import-onnx", model,
                            "--id", "solo2801", "--version", "2.8.01", "--name", "V8 通才"],
                           cwd=stage, check=True, stdin=subprocess.DEVNULL)
        (stage / ".hub-installed").write_text(edition, encoding="ascii")
        stage.rename(target)


if __name__ == "__main__":
    install(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], Path(sys.argv[4]))
