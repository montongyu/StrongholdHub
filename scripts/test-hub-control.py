"""Only synthetic shop frames and a stub task runner. Never bind a game window."""
import inspect
import runpy
import sys
from pathlib import Path
from unittest.mock import Mock, patch

bridge = runpy.run_path(str(Path(__file__).with_name("hub-control.py")))
Guard, Halt = bridge["Guard"], bridge["Halt"]

# Simulate a focus change and a second stop without touching the desktop.
with patch("threading.Timer") as timer:
    guard = Guard()
    task = Mock()
    submit = task.post_task
    guard.bind(task)
    guard.hwnd = 10
    guard.user = Mock()
    guard.user.GetForegroundWindow.return_value = 0
    try:
        task.post_task("ignored")
        raise AssertionError("focus loss did not stop")
    except Halt:
        pass
    guard.stop("again")
    assert guard.cancel.is_set()
    guard.tasker.post_stop.assert_called_once()
    submit.assert_not_called()
    timer.return_value.start.assert_called_once()

if sys.argv[1] == "cycle":
    import platform_win
    import vision
    from app.controller import Controller
    from app.service import catalog
    from app.simulator import ToyShop, VirtualClock, frame
    from app.rules import Pause
    from dataclasses import replace

    assert "远牙" in catalog("operators")
    assert hasattr(platform_win, "WindowStopped")
    assert callable(vision.Vision)

    def shop(scene, *, limit=0, reserve=0, keep=(), sell=("逻各斯",), bad=False, cancel=False):
        opts = dict(sell=sell, keep=keep, limit=limit, reserve=reserve)
        clock = VirtualClock()
        scene = replace(scene, cards=("逻各斯",) + scene.cards[1:])
        sim = ToyShop(clock, clock.sleep, scene)
        ctl = Controller(sim, sim, sim, bridge["cycle_config"](opts),
                         operators=catalog("operators"), items=catalog("items"),
                         clock=clock, sleep=clock.sleep, mode="模拟")
        if bad:
            buy = ctl.buy
            ctl.buy = lambda s, i: replace(buy(s, i), bench=(1,) * 10)
        guard = Guard()
        if cancel:
            guard.cancel.set()
        try:
            result = bridge["trade"](ctl, opts, guard)
        except (Halt, Pause) as exc:
            result = str(exc)
        assert not sim.problems, sim.problems
        return result, [event[1] for event in sim.trace]

    msg, keys = shop(frame(occupied=(1, 4)))
    assert "倒转 1 次" in msg and keys.count("X") == 1 and "D" not in keys, (msg, keys)
    assert shop(frame(), keep=["山"])[1] == []
    unread = frame(cards=("逻各斯", "???", "空弦", "银灰", "卡达", "山"))
    assert shop(unread)[1] == []
    assert shop(frame(), reserve=46)[1] == []
    assert shop(frame(), cancel=True)[1] == []
    assert shop(frame(pending=True))[1] == []
    assert shop(frame(choice=True))[1] == []
    assert shop(frame(money=None))[1] == []
    assert shop(frame(occupied=range(1, 11)))[1] == []
    assert shop(frame(free=.2), sell=["砾"], limit=1)[1] == []
    msg, keys = shop(frame(), bad=True)
    assert "未卖出" in msg and "X" not in keys
    msg, keys = shop(frame(), sell=["砾"], limit=1)
    assert keys.count("D") == 1, (msg, keys)
    print("PASS simulated transactions and safety stops")
else:
    import run_live
    import onnxruntime
    from agent.model_store import ModelStore

    model = "models/local_solo2801.onnx"
    ModelStore(Path.cwd()).check_play_mode(model, "solo", verify_files=True)
    assert onnxruntime.InferenceSession(model, providers=["CPUExecutionProvider"]).get_inputs()
    signature = inspect.signature(run_live.run_task)
    for mode in ("single", "auto"):
        with patch.object(run_live, "run_task", return_value=0) as run:
            bridge["ai"](dict(mode=mode, strategy="model", scale=1), Guard())
            args = run.call_args
            signature.bind(*args.args, **args.kwargs)
            assert args.args == (mode,)
            assert args.kwargs["model_path"] == model and not args.kwargs["auto_next"]
            assert args.kwargs["perception_mode"] == "ocr"
            assert args.kwargs["prefer_device"] == "win32"
    print("PASS local ONNX load and isolated task parameters")
