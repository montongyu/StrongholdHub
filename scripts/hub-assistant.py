"""Run the pinned assistant in a Hub-owned process. No HTTP listener or external updater."""
import base64
import ctypes
import json
import os
from pathlib import Path
import queue
import sys
import threading
from urllib.parse import urlsplit

sys.path.insert(0, os.getcwd())
sys.path.insert(1, str(Path(__file__).resolve().parent))

READ = {"/api/bootstrap", "/api/state", "/api/preview", "/api/calibrate_image",
        "/api/avatar", "/api/gear_icon"}
WRITE = {"/api/config", "/api/command", "/api/estimate", "/api/inspect_upload",
         "/api/calibrate/grab", "/api/calibrate/test", "/api/calibrate/apply"}
LOCAL = {"stop", "save", "simulate", "unlock", "clear_state", "apply_strategy",
         "prefetch_avatars", "prefetch_gear_icons"}
GAME = {"start", "refresh", "preview", "choice", "learn_floor", "benchmark", "audit", "preflight"}


class Workspace:
    def __init__(self, folder, offline, trade_mode="auto"):
        from app import service
        from hub_trade import TradeFeed, linked_controller, inventory
        self.trade = TradeFeed()
        self.trade_mode = trade_mode
        workspace = self
        if not offline:
            from app.controller import Controller
            service.Controller = linked_controller(Controller, self.trade, trade_mode)
        service.LOCAL = folder
        service.DIAG = folder / "diagnostics"
        from web_ui import server
        server.LOCAL = folder
        from app.avatars import AvatarStore, make_gear_icon_store
        cfg = service.load_config()
        self.closed = threading.Event()
        closed = self.closed

        class Engine(service.Service):
            def command(self, mode, config=None, **kw):
                # Capture generation before the close test. A simultaneous stop
                # then invalidates this command in the upstream worker guard.
                kw.setdefault("generation", self.generation)
                if closed.is_set():
                    return "cancelled"
                if not self.offline and mode in ("audit", "preview"):
                    with self.guard:
                        if self._busy:
                            raise RuntimeError("请先停止当前任务")
                        if kw["generation"] != self.generation:
                            return "cancelled"
                        packet = workspace.trade.read()
                        if workspace.trade_mode != "ocr" and packet:
                            if packet.get("waiting"):
                                raise RuntimeError("装备正在补位，请稍后盘点。" if packet.get("reason") == "refill"
                                                   else "交易尚未确认，请稍后盘点。")
                            self.post(**inventory(packet, mode == "audit"))
                            return "ok"
                        if workspace.trade_mode == "fast":
                            raise RuntimeError("高速模式正在等待本局商店同步，请回到自己的休整商店。")
                return super().command(mode, config, **kw)

        self.engine = engine = Engine(cfg, offline=offline)
        self.state = server.WebState(
            engine, cfg, engine.ops, engine.items,
            avatar_store=AvatarStore(folder / "avatars", offline=True),
            gear_icon_store=make_gear_icon_store(folder / "gear", offline=True))
        self._cmd_lock = threading.Lock()  # WebAppServer serializes saves and launches.
        self.boot_id = "hub"
        self.is_admin = not offline and bool(ctypes.windll.shell32.IsUserAnAdmin())
        self.updater = self
        self.ready = False

        # Reuse the upstream routes and validation without constructing a TCP server.
        class Route(server.WebAppServer._make_handler(self)):
            def __init__(self, path, data):
                self.path, self.data = path, data

            def _valid_host(self):
                return True

            def _valid_post_auth(self):
                return True

            def _read_json(self):
                return self.data

            def _send(self, status, body, content_type, cache=None):
                self.response = (int(status), content_type, body)

        self.route = Route

    def snapshot(self):
        return {}

    def _touch_client(self):
        pass

    def switch_mode(self, mode):
        from app import service
        from app.controller import Controller
        from hub_trade import linked_controller
        with self.engine.guard:
            if self.closed.is_set() or self.engine._busy or mode not in ("auto", "fast", "ocr"):
                return False
            if not self.engine.offline:
                service.Controller = linked_controller(Controller, self.trade, mode)
            self.trade_mode = mode
            return True

    def toggle(self):
        if self.closed.is_set() or not self.ready:
            return
        if self.engine._busy:
            self.engine.stop()
            return
        import platform_win
        generation = self.engine.generation
        try:
            platform_win.winapi().inspect()
        except Exception:
            self.engine.post(log="按 F8 启动前，请先切回明日方舟官服 PC 窗口。")
            return
        with self._cmd_lock:
            if not self.closed.is_set() and generation == self.engine.generation:
                self.engine.command("start", self.state.snapshot()["config"], generation=generation)

    def close(self):
        self.closed.set()
        self.engine.stop()

    def request(self, method, url, body):
        path = urlsplit(url).path
        if self.closed.is_set() or not url.startswith("/api/") or len(body) > 20 * 1024 * 1024:
            raise ValueError("请求已取消或过大")
        if method == "GET" and path in READ:
            route = self.route(url, {})
            route.do_GET()
            if path == "/api/bootstrap":
                self.ready = True
        elif method == "POST" and path in WRITE:
            data = json.loads(body)
            if not isinstance(data, dict) or "path" in data:
                raise ValueError("仅支持选择图片导入")
            if path == "/api/command":
                mode = data.get("mode")
                if mode == "template":
                    return self.template(data)
                if mode not in LOCAL and (self.engine.offline or mode not in GAME):
                    raise ValueError("当前模式不支持该操作")
            route = self.route(url, data)
            route.do_POST()
            if path == "/api/command" and data.get("mode") == "unlock" and route.response[0] == 200:
                self.state.update_config(self.engine.cfg)
                route._send_json(200, {"ok": True, "state": self.state.snapshot()})
        else:
            raise ValueError("未开放此操作")
        return route.response

    def template(self, data):
        # Only the last screenshot managed by this process may be sampled.
        name, rect = data.get("name"), data.get("rect")
        preview = self.state.preview_path
        if self.engine._busy or data.get("seq") != self.state.preview_seq:
            raise ValueError("请等识别完成后重新打开定位图")
        if not preview or name not in self.engine.ops:
            raise ValueError("请先导入截图并选择完整名称")
        if not isinstance(rect, list) or len(rect) != 4 or any(type(n) is not int for n in rect):
            raise ValueError("请框选名称")
        self.engine.command("template", path=preview, name=name, rect=rect)
        return 200, "application/json", b'{"ok":true}'


def main():
    out = sys.stdout
    sys.stdout = sys.stderr
    offline = sys.argv[2] != "live"
    if not offline:
        import platform_win
        platform_win.enable_dpi()
    workspace = Workspace(Path(sys.argv[1]), offline, sys.argv[3] if len(sys.argv) > 3 else "auto")
    if not offline:
        threading.Thread(target=platform_win.hotkeys,
                         args=(workspace.closed, workspace.toggle, workspace.engine.stop), daemon=True).start()
    jobs = queue.Queue()

    def receive():
        try:
            for line in sys.stdin:
                job = json.loads(line)
                if job is None:
                    break
                if "trade" in job:
                    workspace.trade.receive(job)
                    continue
                jobs.put(job)
        finally:
            # Stop even if the renderer died during OCR or calibration.
            workspace.close()
            jobs.put(None)

    threading.Thread(target=receive, daemon=True).start()
    try:
        while (job := jobs.get()) is not None and not workspace.closed.is_set():
            try:
                if "switch" in job:
                    code = 200 if workspace.switch_mode(job["switch"]) else 409
                    mime, result = "application/json", b"{}"
                else:
                    code, mime, result = workspace.request(job["method"], job["path"], job["body"])
            except Exception as exc:
                code, mime = 400, "application/json"
                result = json.dumps({"ok": False, "error": str(exc)}).encode()
            encoded = base64.b64encode(result).decode("ascii")
            print(json.dumps([job["id"], code, mime, encoded]), file=out, flush=True)
    finally:
        workspace.close()


if __name__ == "__main__":
    main()
