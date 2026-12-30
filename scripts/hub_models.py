"""Pinned native model assets and task-local selection for StrongholdHub."""
from contextlib import contextmanager
from hashlib import file_digest
from pathlib import Path
from zipfile import ZipFile
import os

# v8.1 and v8.2 use the same upstream ID. Preserve its basename (engine
# profile key), but never install one version over the other.
MODELS = {
    "p2": ("alphaark_bloodwolf", "0d984fb13ae43f60f2fb94fc508a3e5e7e8ff14261be9d42b7cc63dfbed68662"),
    "pojun": ("hub-pojun/alphaark_bloodwolf", "4aa757492e76dc5b511692dbec4fb92fdb39901f762b87bf6a4fdd469cf93e45"),
    "damaztic": ("alphaark_damaztic", "ae8c59b1871cafe6dc2bf0bd147096d948a743ff9b40f66f7aade305138463d2"),
}
ARCHIVES = {
    "StrongholdAI-Solo-AlphaArk-Portable-win64.zip": (
        "d055c46d33ffea669bb7eec5ce12c65280ee3abf35b840b70468209e98bb3c6c", ["pojun", "damaztic"]),
    "StrongholdAI-V8.2-AlphaArk-Portable-win64.zip": (
        "f977ef388d5336425070bd87d1dcf2d3c900f434ccb3572ae48ff072f2f2c21a", ["p2"]),
    "StrongholdAI-V0.8.39-FullExperience-Portable-win64.zip": (
        "6d8041ee97084e789ed1f9ad68a33be84fce07bbfe5068bfbdb927c85b23354d", []),
}


def verify(path, expected):
    with path.open("rb") as stream:
        if file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError(f"文件版本不匹配 {path}")


def install(kit, target):
    for filename, (digest, keys) in ARCHIVES.items():
        archive = kit / filename
        verify(archive, digest)
        with ZipFile(archive) as z:
            for entry in z.infolist():
                if entry.is_dir():
                    continue
                _, sep, rel = entry.filename.partition("/stronghold_maa/")
                if not sep:
                    continue
                dest = None
                if not keys and (rel == "bin/stronghold_engine_cpu.exe" or rel.startswith("alphaark/sources/")):
                    dest = target / rel
                for key in keys:
                    directory = Path(MODELS[key][0])
                    prefix = f"models/{directory.name}/"
                    if rel.startswith(prefix):
                        dest = target / "models" / directory / rel[len(prefix):]
                if dest is None:
                    continue
                if not dest.resolve().is_relative_to(target.resolve()):
                    raise ValueError(entry.filename)
                data = z.read(entry)
                if dest.exists():
                    if dest.read_bytes() != data:
                        raise FileExistsError(dest)
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                with dest.open("xb") as out:
                    out.write(data)
    for directory, digest in MODELS.values():
        verify(target / "models" / directory / "manifest.json", digest)
    verify(target / "bin/stronghold_engine_cpu.exe",
           "67cb78aced6581640e82896a1cc963f54e8fcbb4c6b45d242713a7ab7b0c21b0")


@contextmanager
def selection(key):
    """Bind exactly one model for this worker, restoring the upstream globals on exit."""
    if key == "v8":
        yield dict(model_path="models/local_solo2801.onnx")
        return
    from agent import alphaark_policy as policy, alphaark_runtime as runtime, weight_bank
    directory, digest = MODELS[key]
    root = (Path.cwd() / "models" / directory).resolve()
    verify(root / "manifest.json", digest)
    old_policy = policy.AlphaArkBrain
    old_root, old_runner = policy.BLOODWOLF_ROOT, policy.bloodwolf_runtime
    saved = {name: os.environ.pop(name, None) for name in (weight_bank.ENV, "STRONGHOLD_LEGACY_RULES")}
    params = dict(model_path=root.name)
    runner = runtime.damaztic_runtime if key == "damaztic" else runtime.bloodwolf_runtime
    try:
        if key == "pojun":
            os.environ["STRONGHOLD_LEGACY_RULES"] = "1"
            bands = policy.BLOODWOLF_BANDS
            params.update(strategy_id=bands[0], strategy_fallbacks=bands)
            runner = runtime.AlphaArkRuntime(
                root=root, checker=lambda **kw: runtime._check_bloodwolf_install(root=root, **kw),
                expected_version=runtime.LEGACY_VERSION)
            policy.BLOODWOLF_ROOT, policy.bloodwolf_runtime = root, runner

            class PojunBrain(old_policy):
                def __init__(self, *args, **kwargs):
                    self._initializing = True
                    super().__init__(*args, **kwargs)
                    self._initializing = False

                def reset_for_new_match(self):
                    self._initializing = True
                    try:
                        super().reset_for_new_match()
                    finally:
                        self._initializing = False

                def set_strategy(self, strategy_id):
                    # Only translate the upstream constructor/reset default. Never
                    # pretend the player selected another strategy during a match.
                    if self._initializing and strategy_id == policy.BAND:
                        strategy_id = bands[0]
                    if strategy_id not in bands:
                        raise runtime.AlphaArkError("破军不支持当前开局策略，请核对或换模")
                    super().set_strategy(strategy_id)

                def predict_opening_strategy(self, candidate_ids, *, preferred_ids=()):
                    allowed = [s for s in bands if s in (candidate_ids or ())]
                    if not allowed:
                        raise runtime.AlphaArkError("破军未找到可用的非复奏策略，请手动核对")
                    return super().predict_opening_strategy(allowed, preferred_ids=preferred_ids or bands)

            policy.AlphaArkBrain = PojunBrain
        elif key == "damaztic":
            params.update(strategy_id="band_damaztic", lock_strategy=True)
        runner.request("status")  # verify executable, weights and profile before device discovery
        yield params
    finally:
        runner.close()
        policy.AlphaArkBrain = old_policy
        policy.BLOODWOLF_ROOT, policy.bloodwolf_runtime = old_root, old_runner
        for name, value in saved.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value


if __name__ == "__main__":
    hub = Path(__file__).resolve().parents[1]
    install(hub / "release/coop-kit", hub.parent / "Stronghold/AI/arknights-stronghold-ai/stronghold_maa")
