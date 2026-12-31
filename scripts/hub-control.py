"""Run exactly one local, foreground-only task. No device discovery on import."""
from contextlib import nullcontext
import ctypes
import json
import os
import sys
import threading
import time

sys.path.insert(0, os.getcwd())
sys.path.insert(1, os.path.dirname(os.path.abspath(__file__)))


def report(message):
    print("@hub " + json.dumps(str(message)[:120], ensure_ascii=False), flush=True)


class Halt(Exception):
    pass


def game(user):
    hwnd = user.GetForegroundWindow()
    if hwnd:
        title = ctypes.create_unicode_buffer(256)
        cls = ctypes.create_unicode_buffer(128)
        user.GetWindowTextW(hwnd, title, len(title))
        user.GetClassNameW(hwnd, cls, len(cls))
        if title.value == "明日方舟" and cls.value == "UnityWndClass":
            return hwnd
    return None


class Guard:
    def __init__(self):
        from hub_bans import BanFeed
        from hub_trade import TradeFeed
        self.bans = BanFeed()
        self.trade = TradeFeed()
        self.cancel = threading.Event()
        self.hwnd = None
        self.tasker = None
        self.reason = ""
        self.coop = self.repeat = False
        self.stage = ""
        self.last_progress = None

    def progress(self, stage):
        if not self.coop or self.cancel.is_set() or stage == self.stage:
            return
        self.stage = stage
        self.last_progress = time.monotonic()
        report(("联机连打" if self.repeat else "联机") + " · " + stage)

    def stalled(self):
        return (self.last_progress is not None and time.monotonic() - self.last_progress >= 420
                and self.stage != "观战中，等待结算")

    def stop(self, reason):
        if self.cancel.is_set():
            return
        self.reason = reason
        self.cancel.set()
        # Do not leave a native automation task running after loss of focus.
        timer = threading.Timer(.45, os._exit, (2,))
        timer.daemon = True
        timer.start()
        try:
            if self.tasker:
                self.tasker.post_stop()
        finally:
            report(reason)

    def check(self):
        if self.cancel.is_set():
            raise Halt(self.reason)
        if self.hwnd and game(self.user) != self.hwnd:
            self.stop("游戏失去焦点，已停止")
            raise Halt(self.reason)

    def bind(self, tasker):
        self.tasker = tasker
        self.check()
        # Opening recognition can outlast a stop request made before the first job.
        submit = tasker.post_task

        def checked_submit(*args, **kwargs):
            self.check()
            return submit(*args, **kwargs)

        tasker.post_task = checked_submit
        if self.coop:
            self.progress("等待识别游戏画面")
        else:
            report("正在执行单人对局任务")

    def connect(self):
        self.user = ctypes.WinDLL("user32")
        self.user.GetForegroundWindow.restype = ctypes.c_void_p
        for fn in [self.user.GetWindowTextW, self.user.GetClassNameW]:
            fn.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int]

        def monitor():
            while not self.cancel.wait(.025):
                if self.user.GetAsyncKeyState(0x78) & 0x8000:
                    self.stop("F9 已停止")
                elif self.hwnd and game(self.user) != self.hwnd:
                    self.stop("游戏失去焦点，已停止")
                elif self.stalled():
                    self.stop("联机 7 分钟无进展，已停止，请检查游戏画面")

        def listen():
            try:
                for line in sys.stdin.buffer:
                    if line.strip() == b"STOP":
                        break
                    message = json.loads(line)
                    if "trade" in message:
                        self.trade.receive(message)
                    else:
                        self.bans.receive(message["bans"])
            finally:
                self.stop("已停止")

        for fn in (monitor, listen):
            threading.Thread(target=fn, daemon=True).start()
        report("请在 15 秒内切回明日方舟 PC 端")
        deadline = time.monotonic() + 15
        while not self.cancel.wait(.04):
            if time.monotonic() >= deadline:
                raise Halt("未找到前台游戏，未开始")
            self.hwnd = game(self.user)
            if self.hwnd:
                self.cancel.wait(.5)
                self.check()
                return
        raise Halt(self.reason)


def ai(options, guard):
    import run_live
    from maa.toolkit import Toolkit

    def windows():
        guard.check()
        Toolkit.init_option(os.getcwd())
        matches = [w for w in Toolkit.find_desktop_windows()
                   if w.window_name == "明日方舟" and w.class_name == "UnityWndClass"]
        if len(matches) != 1 or matches[0].hwnd != guard.hwnd:
            raise Halt("请只打开一个明日方舟 PC 窗口")
        guard.check()
        return matches, []

    play = options.get("playMode")
    mode = options["mode"]
    if play not in ("solo", "coop") or mode not in ("single", "auto", "repeat") or (
            mode == "repeat" and play != "coop"):
        raise Halt("不支持的对局模式或接管范围")
    guard.coop, guard.repeat = play == "coop", mode == "repeat"
    adapter = nullcontext()
    if guard.coop:
        from hub_coop import cooperative_task
        adapter = cooperative_task(run_live, guard, guard.repeat)

    # Keep the upstream task lock. Never scan ADB or prune the user's debug files.
    from contextlib import ExitStack
    from agent import main as engine
    from hub_models import selection
    from hub_rounds import round_task
    guard.check()
    with ExitStack() as stack:
        for module, name, value in (
            (run_live, "_discover_targets", windows),
            (run_live, "cleanup_debug_cache", lambda: {"freed_mb": 0}),
            (engine, "cleanup_debug_cache", lambda *args, **kw: {"freed_mb": 0}),
        ):
            stack.callback(setattr, module, name, getattr(module, name))
            setattr(module, name, value)
        stack.enter_context(adapter)
        turns = stack.enter_context(round_task(run_live, guard, options, report))
        from hub_bans import ban_sync
        stack.enter_context(ban_sync(run_live, guard.bans, play))
        try:
            profile = stack.enter_context(selection(options["model"]))
        except (OSError, KeyError, ValueError, RuntimeError) as exc:
            raise Halt("模型或引擎校验失败，请检查安装包或更换模型") from exc
        guard.check()
        code = run_live.run_task(
            "auto" if guard.repeat else mode, prefer_device="win32", win32_input="seize",
            play_mode=play, brain_mode="onnx", **profile,
            decision_mode=options["strategy"] if options["model"] == "v8" else "assisted",
            ui_scale=1.0 if options["scale"] == "auto" else options["scale"],
            auto_next=guard.repeat, allow_model_handoff=False, perception_mode="ocr",
            on_tasker_created=guard.bind)
    guard.check()
    if code:
        raise Halt({3: "无法连接 PC 窗口，请检查游戏权限", 4: "请检查模型或资源", 5: "请先停止其他代打任务",
                    6: "任务中断，请检查游戏画面"}.get(code, "代打未完成"))
    if guard.repeat:
        return "联机连打已结束"
    return turns.outcome() if mode == "single" else "整局任务结束"


def cycle_config(options):
    from app.rules import SELL, settings
    return settings(dict(
        targets=[dict(name=n, action=SELL, enabled=True) for n in options["sell"]],
        slots=list(range(1, 11)), speed_mode="steady", refresh_mode="key",
        balance=True, low=0, high=100, use_coin_gear=False, use_mimic_gear=False,
        clear_gear=False, earn_mode="off", skip_free_check=False, turbo=False,
        limit=options["limit"]))


def trade(ctl, options, guard):
    from app.rules import SELL
    targets = set(options["sell"])
    keep = set(options["keep"])
    if not targets or targets & (keep | ctl.equip_names) or set(ctl.book.actions) != targets:
        raise Halt("请检查倒转和保留名单")
    # Read every card, including reserved items, before deciding to refresh.
    ctl.targets = ()
    known = ctl.names | ctl.equip_names
    count = refresh = 0
    original = None
    settled = None
    while count < 60:
        guard.check()
        s = settled if settled is not None else ctl.settle()
        settled = None
        if not ctl.normal(s) or s.pending or len(s.bench) != 10 or -1 in s.bench:
            raise Halt("请检查商店与备战区")
        if original is None:
            original = tuple(s.bench)
        if tuple(s.bench) != original:
            raise Halt("备战区已变化，请核对")
        reserved = next((n for n in s.cards if n in keep), None)
        if reserved:
            return "遇到保留项「" + reserved + "」，已停止"
        if any(active and name not in known for active, name in zip(ctl.occupied(s), s.cards)):
            raise Halt("商品未读清，已停止")
        index = next((i for i, name in enumerate(s.cards) if name in targets), None)
        if index is None:
            if refresh >= options["limit"]:
                break
            guard.check()
            if getattr(ctl, "fast_refresh", False):
                # The last row already passed the receipt and stable layout checks.
                settled = ctl.refresh(s, keep=keep)
                refresh = ctl.stats.attempts
            else:
                ctl.refresh(s)
                refresh += 1
            continue
        price, name = s.prices[index], s.cards[index]
        if price is None or s.money is None or price < 0 or s.money - price < options["reserve"]:
            raise Halt("金币或售价不明，或将低于预留金额")
        if getattr(ctl, "linked", False):
            from hub_trade import shelf
            required = shelf(ctl.baseline)[index].get("merge", 3)
            copies = sum(u["name"] == name and not u["elite"] for u in ctl.baseline["units"])
            if required not in (2, 3) or copies + 1 >= required:
                action = "三连" if required == 3 else "特殊合成"
                raise Halt(f"购买「{name}」会触发{action}，已停止，未买入。")
        slot = ctl.book.landing(s)
        expected = list(original)
        expected[slot - 1] = 1
        guard.check()
        bought = ctl.buy(s, index)
        if (not ctl.normal(bought) or bought.pending or list(bought.bench) != expected
                or ctl.book.pending != {slot: (name, SELL)}):
            raise Halt("未确认唯一新增干员，未卖出")
        guard.check()
        after = ctl.sale(bought, slot)
        if tuple(after.bench) != original or after.pending:
            raise Halt("卖出结果待核对")
        count += 1
        report(f"已倒转 {count} 次 · {name} · 刷新 {refresh} 次")
    return f"已结束 · 倒转 {count} 次 · 刷新 {refresh} 次"


def cycle(options, guard):
    import platform_win
    import vision
    from app.controller import Controller
    from app.rules import Pause
    from app.service import catalog, catalog_meta, catalog_item_meta, load_config, LOCAL
    from vision.geometry import set_shop_calibration, set_bench_slot_offsets
    from vision.recognition import reader

    class ScopedController(Controller):
        def gifts(self, *args, **kwargs):
            raise Halt("出现额外干员，请手动核对")

    platform_win.enable_dpi()
    saved = load_config()
    set_shop_calibration(saved.get("shop_cal"))
    set_bench_slot_offsets(saved.get("bench_slot_dx"))
    ops, items = catalog("operators"), catalog("items")
    if not set(options["sell"]) <= set(ops) or not set(options["keep"]) <= set(ops) | set(items):
        raise Halt("小助手无法识别部分名单，请检查版本")
    reader()
    eye = vision.Vision(LOCAL / "cache")
    eye.warmup()
    guard.check()
    cfg = cycle_config(options)
    for key in ("refresh_key", "sell_key"):
        cfg[key] = saved[key]
    w = platform_win.GameWindow(guard.cancel, fast_input=False,
                                 refresh_key=cfg["refresh_key"], sell_key=cfg["sell_key"])
    try:
        w.check()
        from hub_trade import linked_controller
        factory = linked_controller(ScopedController, guard.trade, options.get("tradeMode", "auto"), report)
        ctl = factory(w, eye, vision, cfg, operators=ops, items=items,
                      operator_meta=catalog_meta(), item_meta=catalog_item_meta())
        return trade(ctl, options, guard)
    except (Pause, platform_win.WindowStopped) as exc:
        raise Halt(str(exc)) from exc
    finally:
        w.release_all()
        w.close()


def main():
    guard = Guard()
    try:
        options = json.loads(sys.stdin.buffer.readline())
        guard.bans.receive(options.pop("bans", None))
        action = {"ai": ai, "cycle": cycle}[sys.argv[1]]
        guard.connect()
        report("正在加载本地模型" if action is ai else "正在识别商店")
        result = action(options, guard)
        report(guard.reason or result)
    except Halt as exc:
        report(guard.reason or str(exc))
    except Exception as exc:
        report(guard.reason or f"任务停止，请检查本地环境与游戏画面（{type(exc).__name__}）")


if __name__ == "__main__":
    main()
    # stdin is watched by a daemon thread. Avoid blocking interpreter teardown.
    os._exit(0)
