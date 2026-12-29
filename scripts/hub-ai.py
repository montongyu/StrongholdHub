"""Local CPU comparison. Imports only the simulator and rule policy, never live automation."""
import hashlib
import json
import os
from pathlib import Path
import random
import sys
import time
import threading


def watch_parent():
    # The Windows venv launcher is a separate process. Monitor the actual
    # parent's pipe so a cancelled job cannot leave the interpreter behind.
    os.read(sys.stdin.fileno(), 1)
    os._exit(2)


if __name__ == "__main__" and sys.argv[2:] == ["--watch"]:
    threading.Thread(target=watch_parent, daemon=True).start()

BASE = Path(__file__).resolve().parents[2] / "Stronghold" / "AI" / "arknights-stronghold-ai"
SIM = BASE / "stronghold_rl_ai"
MODEL = BASE / "stronghold_maa" / "models" / "local_solo2801.onnx"
MODEL_ID = "f25e35defad236320f40d2d82325abec729c9a9f3984a780bd7efdfc07c68b78"
sys.path.insert(0, str(SIM))

import numpy as np
import onnxruntime as ort
from env import StrongholdRLEnv, V8_NUM_ACTIONS, V8_OBS_DIM, STRAT_META
from rule_policy import StrongholdRulePolicy

SETTINGS = dict(
    difficulty_mode="mode_single_20", r14_primary_clear=True, enable_tile_placement=True,
    enable_v8_obs=True, stage2_focus_weight=0.6, upgrade_elite_gate=True, smooth_boss_reward=True,
    stack_boss_reward=False, negative_hp_penalty=False, boss_hp_scale=1.0,
)


def emit(**data):
    print(json.dumps(data, allow_nan=False, separators=(",", ":")), flush=True)


def simulator_id():
    digest = hashlib.sha256(json.dumps(SETTINGS, sort_keys=True).encode())
    for file in sorted([*SIM.glob("*.py"), *(SIM / "data").glob("*.json")]):
        digest.update(file.name.encode())
        digest.update(hashlib.sha256(file.read_bytes()).digest())
    return digest.hexdigest()


def load():
    data = MODEL.read_bytes()
    if hashlib.sha256(data).hexdigest() != MODEL_ID:
        raise ValueError("Model mismatch")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    session = ort.InferenceSession(data, opts, providers=["CPUExecutionProvider"])
    inputs = {x.name: x.shape[-1] for x in session.get_inputs()}
    if (V8_OBS_DIM, V8_NUM_ACTIONS) != (2119, 56) or inputs != {"obs": 2119, "action_mask": 56}:
        raise ValueError("V8 interface mismatch")
    return session


def decision(env, action):
    # Read only the simulator state before step. A settlement can already include next-round income.
    name = ""
    if action < 6:
        name = env.shop[action].name
    elif 9 <= action < 19:
        name = env.bench[action - 9].spec.name
    elif 25 <= action < 28:
        name = STRAT_META[env.strategy_candidates[action - 25]][1]
    elif action >= 28:
        name = env._pending_place_units[len(env._placed_this_wave)].name
    return dict(code=action, gold=int(env.money), level=int(env.level), name=name)


def play(seed, model):
    random.seed(seed)
    np.random.seed(seed)
    env = StrongholdRLEnv(data_dir=SIM / "data", **SETTINGS)
    policy = StrongholdRulePolicy() if model is None else None
    obs, info = env.reset(seed=seed)
    timings = []
    actions = []
    trace = hashlib.sha256()
    for step in range(1, 3001):
        mask = info["action_mask"]
        if (obs.shape != (2119,) or not np.isfinite(obs).all() or
                mask.shape != (56,) or mask.dtype != np.bool_ or not mask.any()):
            raise ValueError("Unexpected observation")
        start = time.perf_counter_ns()
        if policy is not None:
            action = int(policy.select_action(env))
        else:
            logits, = model.run(["logits"], {"obs": obs[None], "action_mask": mask[None]})
            if logits.shape != (1, 56) or not np.isfinite(logits[0, mask]).all():
                raise ValueError("Unexpected logits")
            action = int(logits[0].argmax())
        timings.append((time.perf_counter_ns() - start) / 1e6)
        if not 0 <= action < len(mask) or not mask[action]:
            # Count the invalid choice and stop this run before the simulator can replace it.
            return dict(steps=step, invalid=1, p95=float(np.percentile(timings, 95)))
        trace.update(bytes([action]))
        current_round = int(info["round"])
        previous_leaks = int(info["leaks"])
        actions.append(decision(env, action))
        obs, _, done, truncated, info = env.step(action)
        if truncated:
            raise ValueError("Truncated game")
        if info["round_ended"]:
            placed = [
                dict(name=p.unit.name, elite=bool(p.unit.elite), tier=int(p.unit.tier),
                     cell=int(p.row * 7 + p.col), facing=p.facing)
                for p in env.last_placement.placed
            ]
            emit(seed=seed, policy="rule" if model is None else "ai",
                 wave=current_round, hp=int(info["hp"]),
                 lost=int(info["leaks"]) - previous_leaks, placed=placed, actions=actions)
            actions = []
        if done:
            return dict(steps=step, invalid=0, p95=float(np.percentile(timings, 95)),
                        cleared=bool(info["cleared"]), leaks=int(info["leaks"]),
                        last=int(info["round"]), trace=trace.hexdigest())
    raise ValueError("Episode step limit reached")


def main():
    count = int(sys.argv[1])
    if count not in (1, 3, 10):
        raise ValueError("Invalid count")
    model = load()
    emit(model=MODEL_ID, simulator=simulator_id(), runtime=ort.__version__)
    for seed in range(90000, 90000 + count):
        for name, session in (("ai", model), ("rule", None)):
            emit(seed=seed, policy=name, **play(seed, session))


if __name__ == "__main__":
    main()
