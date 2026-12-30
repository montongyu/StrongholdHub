"""Exercise the complete workspace in a throwaway profile, with game APIs unavailable."""
import base64
import json
from pathlib import Path
import runpy
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch

import cv2
import numpy as np

Workspace = runpy.run_path(str(Path(__file__).with_name("hub-assistant.py")))["Workspace"]


def request(path, data=None, expected=200):
    status, mime, raw = workspace.request("GET" if data is None else "POST", "/api/" + path, json.dumps(data))
    assert status == expected, (path, status, raw[:200])
    return json.loads(raw) if mime.startswith("application/json") else raw


def wait():
    workspace.engine.worker.join(15)
    state = request("state")
    assert not state["busy"], state["status"]
    return state


with TemporaryDirectory() as profile, patch.dict(sys.modules, {"platform_win": None}), \
        patch("socket.socket.bind", side_effect=AssertionError("unexpected TCP listener")):
    folder = Path(profile)
    workspace = Workspace(folder, True)
    boot = request("bootstrap")
    assert boot["offline"] and len(boot["operators"]) == 451 and len(boot["items"]) == 88
    for path, payload in [
        ("update/apply", {}), ("command", {"mode": "restart"}), ("command", {"mode": "start"}),
        ("command", {"mode": "file", "path": "private"}), ("command", {"mode": "refresh"}),
        ("command", {"mode": "preview"}), ("command", {"mode": "audit"}),
    ]:
        try:
            request(path, payload)
            raise AssertionError("unexpected access")
        except ValueError:
            pass
    for strategy in ("gold_99", "stack_999", "ban_yan_999"):
        payload = dict(mode="apply_strategy", strategy_id=strategy, config=boot["config"])
        request("command", dict(payload, launch=True), 400)
        result = request("command", payload)
        assert result["config"]["strategy"] == strategy and not result["state"]["busy"]
    estimate = request("estimate", dict(strategy_id="stack_999", stackers=["锏", "雪猎"], shop_level=6))
    assert estimate["estimate"]["per_bond"][0]["bond"] == "谢拉格"
    cfg = dict(boot["config"], slots=[1, 2, 3], locks={"4": "银灰"}, gear_holders={"5": 1},
               beacon_enabled=True, beacon_targets=[dict(name="缪尔赛思", enabled=True, quota=3, sent=0)],
               keep={"谢拉格不融冰": 2}, use_mimic_gear=False, speed_mode="steady",
               targets=[dict(name=name, enabled=True, action=action)
                        for name, action in zip(["山", "空弦", "锏"], ["直接秒卖", "凑精锐后卖", "买战力留精锐"])])
    request("config", {"config": cfg})
    saved = json.loads((folder / "config.json").read_text(encoding="utf8"))
    for key in ("slots", "locks", "gear_holders", "beacon_targets", "keep", "use_mimic_gear", "speed_mode"):
        assert cfg[key] == saved[key], key
    assert [r["action"] for r in saved["targets"]] == [r["action"] for r in cfg["targets"]]
    request("command", dict(mode="unlock", slots=[4]))
    assert not request("state")["config"]["locks"]
    # Generate a synthetic frame with a contrasting nameplate, never a desktop capture.
    frame = np.zeros((1004, 1680, 3), np.uint8)
    cv2.putText(frame, "Mock", (4, 26), cv2.FONT_HERSHEY_SIMPLEX, .8, (255, 255, 255), 2)
    img = base64.b64encode(cv2.imencode(".png", frame)[1]).decode()
    request("inspect_upload", dict(data_url=img))
    state = wait()
    assert state["has_preview"] and request("preview").startswith(b"\x89PNG")
    result = request("calibrate/grab", {})
    assert result["width"] == 1680 and result["source"] == "file"
    assert request("calibrate_image").startswith(b"\x89PNG")
    request("calibrate/apply", dict(bench_dx=5, gear_dx=2))
    request("calibrate/apply", dict(reset=True))
    request("command", dict(mode="template", seq=state["preview_seq"], name="银灰", rect=[0, 0, 90, 34]))
    assert any("已保存本机识别小图" in line["text"] for line in wait()["logs"])
    request("command", dict(mode="simulate"))
    assert any("模拟报告已保存" in line["text"] for line in wait()["logs"])
    workspace.close()
    assert workspace.engine.fail_safe.is_set()
print("PASS isolated full cycle, three strategies, targets, gear, beacon, OCR, calibration and simulation")
