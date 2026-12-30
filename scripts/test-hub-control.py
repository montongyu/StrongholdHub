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
    import numpy as np
    from agent import main as engine
    from agent.vision import OcrBox, StrongholdVision
    from hub_coop import CoopVision, cooperative_task, _lobby
    from agent.model_store import ModelStore

    model = "models/local_solo2801.onnx"
    for play in ("solo", "coop"):
        ModelStore(Path.cwd()).check_play_mode(model, play, verify_files=True)
    guard = Guard()
    guard.coop = True
    with patch("time.monotonic", return_value=0):
        guard.progress("搜寻队友")
    with patch("time.monotonic", return_value=420):
        guard.progress("搜寻队友")
        assert guard.stalled()
        guard.progress("第 1 回合休整")
        assert not guard.stalled()

    from hub_bans import ban_sync
    packet = dict(match=123, source="battle", playMode="coop",
                  core=["萨尔贡", "维多利亚", "谢拉格", "叙拉古", "卡西米尔"],
                  extra=["灵巧", "坚守", "助力", "远见", "聚合"])
    original = run_live.StrongholdAgentController
    with cooperative_task(run_live, guard, True), ban_sync(run_live, guard.bans, "coop"):
        owner = run_live.StrongholdAgentController()
        owner.set_play_mode("coop")
        bot = owner._get_brain("onnx", model, decision_mode="assisted", difficulty_mode="mode_multi_abyss")
        for rejected in [None, dict(packet, core=[]), dict(packet, playMode="solo"), dict(packet, match=0)]:
            guard.bans.receive(rejected)
            assert not owner._sync_pool()
        with patch.object(owner.vision, "read_ban_screen", return_value=(True, {"炎"}, set())) as ocr, \
                patch.object(owner, "_save_ai_memory_snapshot"), patch.object(owner, "_save_live_preview"):
            assert owner.detect_and_store_bans(None, None, force=True)[1] == {"炎"}
            guard.bans.receive(packet)
            assert owner.detect_and_store_bans(None, None, force=True)[1] == set(packet["core"])
            assert not owner.detect_and_store_bans(None, None)[0]
            ocr.assert_called_once()
        assert bot._match_banned_core == set(packet["core"]) and bot._match_banned_add == set(packet["extra"])
        owner.reset_match_state(next_match=True)
        assert not owner._sync_pool() and not owner.match_banned_core

        def mid_turn(*args, **kwargs):
            guard.bans.receive(dict(packet, match=124))
            owner.read_manual_control()
            assert owner.match_banned_core == set(packet["core"])
            return {}

        with patch.object(original, "execute_rest_turn", side_effect=mid_turn):
            owner.execute_rest_turn(None, None, {})
        assert owner._rest_owner is None
        guard.bans.receive(None)
    print("PASS auto Ban sync, late packet, OCR fallback and match reset")
    with cooperative_task(run_live, guard, True):
        core = run_live.StrongholdAgentController()
        core.set_play_mode("coop")
        assert isinstance(core.vision, CoopVision)
        brain = core._get_brain("onnx", model, decision_mode="assisted", difficulty_mode="mode_multi_abyss")
        assert brain.session is not None
        once = run_live._build_auto_override(False, {}, play_mode="coop")
        assert not once.get("Stronghold_FlowCoopSearch", {}).get("enabled")
        assert not once["Stronghold_SettlementReport"]["custom_action_param"]["auto_next"]
        assert "HubCreateAlliance" not in once
        loop = run_live._build_auto_override(True, {"play_mode": "coop"}, play_mode="coop")
        assert loop["Stronghold_FlowCoopSearch"]["enabled"]
        assert not loop["Stronghold_FlowEnterSoloSim"]["enabled"]
        assert not loop["Stronghold_PickBounty"]["enabled"]
        assert "HubReturnAlliance" in loop["Stronghold_AutoPlay"]["next"]
        assert loop["Stronghold_SettlementReport"]["custom_action_param"]["auto_next"]
        resource = run_live._register_local_resource(core)
        assert resource.override_pipeline(loop)
        assert resource.get_node_data("HubCreateAlliance")
        assert core.execute_match_flow(None, None, loop["HubReturnAlliance"]["custom_action_param"],
                                       box=(1020, 632, 90, 28))["clicked"] is False
        v = core.vision
        for factor in (1, 2):
            img = np.full((720*factor, 1280*factor, 3), 190, dtype=np.uint8)
            boxes = [OcrBox("Christine", 20*factor, 300*factor, 64, 24),
                     OcrBox("伊桑", 15*factor, 180*factor, 40, 21)]
            with patch.object(StrongholdVision, "_run_ocr", return_value=boxes), patch.object(
                    StrongholdVision, "read_detail_panel", lambda vision: vision._run_ocr(None, img, None)):
                assert v.read_detail_panel() == boxes[1:]
                assert v._run_ocr(None, img, None) == boxes
        img = np.full((720, 1280, 3), 190, dtype=np.uint8)
        token = _lobby.set(("创建同盟", (812, 300, 90, 30)))
        try:
            with patch.object(v, "_run_ocr", return_value=[OcrBox("创建同盟", 812, 300, 90, 30)]):
                assert v.coop_search_target(None, img)[0] == "创建同盟"
                assert v.coop_search_target(None, img * 0) is None
            for name, score in (("独立模拟", 1), ("创建同盟", .7)):
                with patch.object(v, "_run_ocr", return_value=[OcrBox(name, 812, 300, 90, 30, score)]):
                    assert v.coop_search_target(None, img) is None
        finally:
            _lobby.reset(token)
    assert run_live.StrongholdAgentController is original and engine.StrongholdVision is StrongholdVision
    signature = inspect.signature(run_live.run_task)
    for play, mode in (("solo","single"), ("solo","auto"), ("coop","single"), ("coop","auto"), ("coop","repeat")):
        with patch.object(run_live, "run_task", return_value=0) as run:
            bridge["ai"](dict(model="v8",playMode=play, mode=mode, strategy="model", scale=1), Guard())
            args = run.call_args
            signature.bind(*args.args, **args.kwargs)
            assert args.args == (("auto" if mode == "repeat" else mode),)
            assert args.kwargs["model_path"] == model
            assert args.kwargs["play_mode"] == play and args.kwargs["auto_next"] == (mode == "repeat")
            assert args.kwargs["perception_mode"] == "ocr"
            assert args.kwargs["prefer_device"] == "win32"
    from hub_models import MODELS, selection
    from agent.vision import LiveScreenState, ShopSlotReading
    from hub_rounds import bench_identity, round_task, window_scale
    from types import SimpleNamespace
    from agent import alphaark_live

    live = dict(match=123, round=1, gold=0, items=[], units=[
        dict(slot=9, id=1, name="霜叶", elite=False), dict(slot=10, id=2, name="陨星", elite=False)])
    state = SimpleNamespace(round_num=1, money=0, is_rest_phase=True, shop_expanded=True,
                            is_ready=False, is_battle=False, in_promo_pick=False)
    def identify(r=live, seen=None, **piece):
        return bench_identity(r, packet, "coop", state, {8, 9} if seen is None else seen, piece)
    assert identify(slot=9)["name"] == "陨星" and identify(slot=8)["name"] == "霜叶"
    assert not identify(slot=8, name="陨星") and not identify(slot=8, elite=True)
    assert not identify(slot=9, seen={9}) and not identify(cell=[3,1])
    for bad in [None, {"waiting": True}, dict(live, match=9), dict(live, gold=4),
                dict(live, round=2), dict(live, items=None), dict(live, blocked=[3])]:
        assert not identify(bad, slot=9)
    prev_turn = alphaark_live.AlphaArkTurn
    opts = dict(model="p2", mode="auto", playMode="coop", scale="auto")
    messages = []
    with cooperative_task(run_live, guard, False), round_task(run_live, guard, opts, messages.append) as status:
        ctrl = run_live.StrongholdAgentController()
        v = ctrl.vision
        once = run_live._build_auto_override(False, {}, play_mode="coop")
        assert once["Stronghold_FlowConfirmInfoOcr"]["expected"] == "确定自选编队"
        assert not once.get("Stronghold_FlowCoopSearch", {}).get("enabled")
        assert run_live._register_local_resource(ctrl).override_pipeline(once)
        img = np.full((720, 1280, 3), 100, dtype=np.uint8)
        with patch.object(v, "_opening_labels", return_value=[("准备就绪", OcrBox("准备就绪", 1083,661,96,28))]):
            assert v.opening_ready_point(None, img) is None
        with patch.object(v, "_opening_labels", side_effect=[
                [("3/3确定自选编队", OcrBox("3/3确定自选编队", 515,22,200,38))],
                [("准备就绪", OcrBox("准备就绪", 1083,661,96,28))]]):
            assert v.opening_ready_point(None, img).x == 1131
        for rnd, k, width, height in [(1, .9, 1280, 720), (2, 1., 1920, 1080), (3, .9, 1600, 900)]:
            img = np.full((height,width,3), 100, dtype=np.uint8)
            buttons = []
            for title, point in (("刷新", v.geo.refresh_btn(width,height,k)), ("冻结", v.geo.freeze_btn(width,height,k))):
                buttons.append(OcrBox(title,point.x-20,point.y-11,40,22))
            with patch.object(v, "_run_ocr", return_value=buttons[:1]):
                assert window_scale(v, None, img) is None
            with patch.object(v, "_run_ocr", return_value=buttons), \
                    patch.object(original, "check_rest_phase", return_value=(True, {"round": rnd})), \
                    patch.object(original, "execute_rest_turn", return_value=dict(actions=["购买"], gestures=2)) as act:
                ctrl.check_rest_phase(None, img)
                ctrl.execute_rest_turn(None, None, {"ui_scale": 1})
                assert act.call_args.args[2]["ui_scale"] == k and status.completed
        with patch.object(original, "execute_rest_turn", return_value=dict(gestures=0, actions=["重试"], recovery=True)):
            ctrl.execute_rest_turn(None, None, {})
            assert not status.completed and "未确认" in status.outcome()
        # The disabled refresh button can fool the fast color check. Never change
        # cameras on that evidence alone, or drag with the old expanded grip.
        from agent.actions import NativeMaaActions, AutoInputStopped
        from agent.drag_shop import OcrDragShop
        from agent.geometry import PixelPoint
        import time
        idle = dict(match=123, round=1, seat=2, play="coop", phase="prep", state="idle")
        guard.trade.receive(dict(sent=time.time()*1000, trade=None, ready=idle))
        assert guard.trade.read_ready() == dict(idle, revision=1)
        guard.trade.receive(dict(sent=time.time()*1000-1000, trade=None, ready=idle))
        assert guard.trade.read_ready() is None

        def simulate(signal=idle, after=idle, *, confirm=False, text="准备就绪", manual=False, stop=False):
            current = [signal]
            now = [0.]
            def wait(dt):
                now[0] += dt
                if stop:
                    raise Halt("F9")
            def clicked(*args):
                current[0] = after
            actor = Mock(h=720, w=1280, dry_run=False)
            actor.click.side_effect = clicked
            screen = Mock()
            screen.post_screencap().wait().get.return_value = np.zeros((720,1280,3), dtype=np.uint8)
            turn = run_live.StrongholdAgentController()
            turn._turn_identity = (123, 2) if signal else None
            vis = turn.vision
            st = LiveScreenState(1280,720,round_num=1,is_rest_phase=True,raw_ready=text)
            dialog = PixelPoint(940,490) if confirm else None
            with patch.object(guard.trade, "read_ready", side_effect=lambda: current[0]), \
                    patch.object(guard.cancel, "wait", side_effect=wait), \
                    patch("time.monotonic", side_effect=lambda: now[0]), \
                    patch.object(turn, "read_manual_control", return_value=dict(paused=manual)), \
                    patch.object(vis, "read_state", return_value=st), \
                    patch.object(vis, "_run_ocr", side_effect=[[OcrBox(text,x,91,74,22)] for x in (1175,1178,1178)]), \
                    patch.object(vis, "has_detail_panel", return_value=False), \
                    patch.object(vis, "has_facing_prompt", return_value=False), \
                    patch.object(vis, "_has_free_pick_prices", return_value=False), \
                    patch.object(vis, "read_equip_replace_cancel", return_value=None), \
                    patch.object(vis, "read_ready_confirm_dialog", return_value=dialog):
                try:
                    for _ in range(2):
                        turn._submit_ready(None, screen, actor, 1, verify_exit=True, ui_scale=.9)
                    assert not (stop or manual)
                except (Halt, AutoInputStopped):
                    assert stop or manual
                if not manual and not stop:
                    with patch.object(original, "check_rest_phase", return_value=(True, dict(round=1))):
                        assert not turn.check_rest_phase(None, img)[0]
                    with patch.object(original, "check_rest_phase", return_value=(True, dict(round=2))):
                        with patch("hub_rounds.window_scale", return_value=.9):
                            assert turn.check_rest_phase(None, img)[0]
            return [call.args[0] for call in actor.click.call_args_list]

        center = PixelPoint(1212,102)
        assert simulate() == [center, PixelPoint(1215,102)]
        assert simulate(None, None) == [center]
        assert simulate(confirm=True) == [center, PixelPoint(940,490)]
        assert simulate(manual=True) == [] and simulate(stop=True) == [center]
        assert simulate(text="取消就绪") == [] and simulate(text="准备") == []
        for change in (dict(state="sent"), dict(state="confirmed"), dict(state="cancelled"),
                       dict(phase="battle"), dict(phase="blocked"), dict(round=2),
                       dict(match=99), dict(play="solo")):
            assert not simulate(dict(idle, **change))
            assert simulate(after=dict(idle, **change)) == [center]
        assert simulate(after=dict(idle, seat=3)) == [center]
        assert simulate(dict(idle, revision=1), dict(idle, revision=3)) == [center]
        assert simulate(after=None) == [center]
        print("PASS ready center, one retry, dialog, 307/310, cancellation, lost stream and next round")
        v.field_context = object()
        with patch.object(StrongholdVision, "is_rest_ui_ready_fast", return_value=(True, False)), \
                patch.object(v, "shop_toggle_expanded", return_value=True), \
                patch.object(v, "_run_ocr", return_value=buttons):
            assert v.is_rest_ui_ready_fast(img, .9) == (True, True)
            assert v.is_rest_ui_ready_fast(img, 1) == (True, False)
        v.field_context = None
        layout = object.__new__(alphaark_live.AlphaArkTurn)
        layout.actor = SimpleNamespace(history=[])
        layout._layout_moved = False
        layout.owner = SimpleNamespace(board_unit_records={(2,1): "角峰"}, _pending_board_merges=[])
        seat = SimpleNamespace(unknown_board=False, state=dict(board=[{"cell": (2,1)}]))
        with patch.object(prev_turn, "_try_reposition",
                          side_effect=AutoInputStopped("拖动前未确认商店开合，等待重新识别")):
            assert layout._try_reposition(seat) is False
            layout._layout_moved = True
            try:
                layout._try_reposition(seat)
                raise AssertionError("partial move skipped")
            except AutoInputStopped:
                pass
        actor = NativeMaaActions(None, v.geo, width, height, ui_scale=.9)
        drawer = OcrDragShop(ctrl, None, state)
        actor.drag_view = drawer
        grip = v.geo.bench_slot_point(9, width, height, shop_expanded=True, k=.9)
        with patch.object(actor, "_sleep"), patch.object(actor, "drag_with_hold") as drag, \
                patch.object(drawer, "_sample", side_effect=[True, False, False, False, True]):
            actor.deploy_from_bench(9, 3, 1, "right", shop_expanded=True, grip=grip)
            assert drag.call_count == 2
            start, end = drag.call_args_list[0].args
            assert start != grip and start == v.geo.bench_slot_point(9,width,height,shop_expanded=False,k=.9)
            assert end == v.geo.deploy_drag_target(3,1,width,height,shop_expanded=False)
            assert drag.call_args_list[1].args[0] == end
        with patch.object(actor, "_sleep"), patch.object(actor, "drag_with_hold") as drag, \
                patch.object(drawer, "_sample", return_value=True):
            try:
                actor.deploy_from_bench(9, 3, 1, "right", shop_expanded=True)
                raise AssertionError("drag without confirmed camera")
            except AutoInputStopped:
                drag.assert_not_called()
        with patch.object(original, "execute_rest_turn", side_effect=RuntimeError("test")):
            try:
                ctrl.execute_rest_turn(None, None, {})
            except RuntimeError:
                pass
            assert "中断" in status.outcome()
    assert alphaark_live.AlphaArkTurn is prev_turn and run_live.StrongholdAgentController is original
    print("PASS window scale, 3/3 resume, live bench, consecutive rounds and zero-action reports")
    for key in MODELS:
        if not (Path("models") / MODELS[key][0] / "manifest.json").is_file():
            print("SKIP missing native profile", key)
            continue
        with selection(key) as params:
            for play in ("solo", "coop"):
                guard.bans.receive(dict(packet, playMode=play))
                with ban_sync(run_live, guard.bans, play):
                    owner = run_live.StrongholdAgentController()
                owner.set_play_mode(play)
                bot = owner._get_brain("onnx", params["model_path"],
                                       difficulty_mode="mode_multi_abyss" if play == "coop" else None)
                assert bot._match_banned_core == set(packet["core"]) and bot._match_banned_add == set(packet["extra"])
                assert bot.device_info["legacy"] == (key == "pojun")
                assert bot.device_info["layer_cap"] == (999 if key == "p2" else 300)
                assert bot._asset_root.resolve() == (Path("models") / MODELS[key][0]).resolve()
                bot.reset_for_new_match()
                picks = ["band_bonus", "band_harold", "band_damaztic"]
                assert bot.predict_opening_strategy(picks)[0] == {
                    "p2": "band_bonus", "pojun": "band_harold", "damaztic": "band_damaztic"}[key]
                # Synthetic shop and board following the upstream alphaark/selfcheck.py fixture.
                owner.match_map_id = "m10"
                owner.board_unit_records = {(3, 3): "拜松", (4, 3): "霜叶"}
                owner.live_bench_slots, owner._last_detected_bench_occ = [(9, "慕斯")], [9]
                frame = LiveScreenState(1280, 720, is_rest_phase=True, shop_expanded=True, level=1,
                                        round_num=2, money=5, hp=18, upgrade_cost=4, frozen=False,
                                        shop_cards={2: ShopSlotReading(2, "盟约之币", "equipment"),
                                                    3: ShopSlotReading(3, "拜松", "operator"),
                                                    4: ShopSlotReading(4, "深靛", "operator")})
                bot.sync_live_state(frame, map_id="m10")
                seat = bot.observe(owner, frame)
                decision = bot.decide(seat, frame)
                assert decision.kind and bot.layout(seat)["plan"]
                assert bot.runner.request("layout", {**seat.state, "round": 14})["plan"]
                print("PASS native strategy, economy, normal and boss layout", key, play, decision.kind)
        with patch.object(run_live, "run_task", return_value=0) as run:
            bridge["ai"](dict(model=key, playMode="coop", mode="repeat", strategy="model", scale=.9), Guard())
            assert run.call_args.kwargs["model_path"] == params["model_path"]
            assert run.call_args.kwargs["auto_next"] and run.call_args.kwargs["play_mode"] == "coop"
            assert not run.call_args.kwargs["allow_model_handoff"]
            signature.bind(*run.call_args.args, **run.call_args.kwargs)
    print("PASS solo/coop ONNX, native pipeline, player OCR, guarded lobby, timeout and isolated settings")
