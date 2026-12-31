"""Exercise the complete workspace in a throwaway profile, with game APIs unavailable."""
import base64
import json
from pathlib import Path
import runpy
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import cv2
import numpy as np

Workspace = runpy.run_path(str(Path(__file__).with_name("hub-assistant.py")))["Workspace"]


def test_free_choices():
    from app.rules import Ledger, Pause, STACK, settings

    def row(name):
        return dict(name=name, action=STACK, enabled=True)

    def reward(*names):
        pad = (None,) * (6 - len(names))
        return SimpleNamespace(kind="choice", cards=pad + names, prices=pad + (0,) * len(names),
                               bench=(1, 0, 0, 0, 1, 1, 1, 1, 1, 1))

    for target in ("逻各斯", "锡人", "诗怀雅"):
        cfg = settings(dict(strategy="gold_99", earn_mode="focus", slots=[1, 2, 3, 4, 5],
                            locks={"7": "星源"}, targets=[row(target)], earn_targets=[row("诗怀雅")]))
        book = Ledger(cfg)
        book.pending[5] = ("诗怀雅", "待卖精锐")
        assert book.candidates(reward("山", "砾", "空弦"), choice=True) == 3
        assert book.candidates(reward("山", "诗怀雅", target), choice=True) == 4
        assert book.candidates(reward("诗怀雅", target), choice=True) == 4
        assert book.actions == {"诗怀雅": STACK}
        assert book.pending == {5: ("诗怀雅", "待卖精锐")} and book.locked == {7: "星源"}
        unclear = reward("山", target, "砾")
        unclear.prices = (None, None, None, 0, 4, 0)
        try:
            book.candidates(unclear, choice=True)
        except Pause as exc:
            assert "零费" in str(exc)
        else:
            raise AssertionError("unverified reward accepted")
    mixed = Ledger(settings(dict(earn_mode="mix", slots=[1, 2, 3, 4, 5],
                                 targets=[row("逻各斯")], earn_targets=[row("诗怀雅")])))
    # Three open slots leave one stacking slot, reserved for the main target.
    assert mixed.candidates(reward("诗怀雅", "山", "砾"), choice=True) == 4
    assert mixed.candidates(reward("诗怀雅", "山", "逻各斯"), choice=True) == 5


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
    test_free_choices()
    assert workspace.switch_mode("fast")
    assert not workspace.switch_mode("invalid")
    with patch.object(workspace.engine, "_busy", True):
        assert not workspace.switch_mode("ocr")
    assert workspace.trade_mode == "fast"
    import time
    packet = dict(gold=33, units=[dict(slot=6, id=9, elite=True, name="锏")],
                  offers=[dict(index=0, name="山", price=3)], gear=[""]*5)
    with patch.object(workspace.engine, "offline", False):
        workspace.trade.receive(dict(sent=time.time()*1000, trade=packet))
        assert workspace.engine.command("audit") == "ok"
        synced = request("state")
        assert synced["audit"]["bench"][5]["name"] == "锏" and synced["audit"]["bench"][5]["tier"] == "elite"
        assert synced["cards"][-1] == "山"
        assert workspace.engine.command("preview") == "ok"
        assert request("state")["readout"]["money"] == 33
    assert workspace.switch_mode("auto")
    with patch.object(workspace.engine, "offline", False):
        workspace.trade.receive(dict(sent=time.time()*1000, trade=dict(waiting=True, reason="refill")))
        for mode in ("preview", "audit"):
            try:
                workspace.engine.command(mode)
                raise AssertionError("inventory projected during refill")
            except RuntimeError as exc:
                assert "补位" in str(exc)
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
    assert workspace.engine.command("simulate") == "cancelled"
print("PASS free choices, isolated full cycle, three strategies, targets, gear, beacon, OCR, calibration and simulation")
