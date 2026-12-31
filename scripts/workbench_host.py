"""Own an upstream Web workbench for one Hub window. No game logic or input adapters."""
import ctypes
import json
import secrets
import sys
import threading
from pathlib import Path
from urllib.parse import urlsplit

from web_ui import StrongholdWebController, create_server


def main():
    edition, mode = sys.argv[1:]
    if mode not in ("live", "check"):
        raise ValueError("Invalid workbench mode")
    offline = mode == "check"
    closing = threading.Event()
    gate = threading.Lock()
    pending = threading.Condition()
    leases = {}
    out = threading.Lock()

    def send(event, **data):
        with out:
            print("@workbench " + json.dumps(dict(event=event, **data)), flush=True)

    class Workbench(StrongholdWebController):
        # Also covers upstream's resume/restart entry point. Leave every parameter
        # (including perception mode, input device and recovery) to the workbench.
        def start_task(self, payload):
            with gate:
                if offline or closing.is_set():
                    return False, "当前不可启动任务"
                token = secrets.token_hex(12)
                with pending:
                    leases[token] = None
                    play = payload.get("play_mode")
                    if play not in ("solo", "coop"):
                        # 8.1 is the single-player distribution. Its UI omits play_mode.
                        play = "coop" if payload.get("coop") is True else (
                            "solo" if edition == "81" or payload.get("coop") is False else None
                        )
                    send("claim", token=token, mode=payload.get("mode"), play=play)
                    pending.wait_for(lambda: leases[token] is not None or closing.is_set(), 4)
                    reply = leases.pop(token) or {}
                if not reply.get("granted") or closing.is_set():
                    send("release", token=token)
                    return False, reply.get("reason") or "请先停止其他自动操作"
                try:
                    return super().start_task(payload)
                finally:
                    proc = self._proc
                    if proc is None or proc.poll() is not None:
                        send("release", token=token)
                    else:
                        threading.Thread(target=watch, args=(proc, token), daemon=True).start()

    def watch(proc, token):
        while proc.poll() is None and not closing.wait(.05):
            if ctypes.windll.user32.GetAsyncKeyState(0x78) & 0x8000:
                with gate:
                    if ctrl._proc is proc:
                        ctrl.stop_task()
        if not closing.is_set():
            send("release", token=token)

    ctrl = Workbench()

    def stop_owned_task():
        with gate:
            proc = ctrl._proc
            if proc is not None and proc.poll() is None:
                ctrl.stop_task()

    # A stable origin keeps the author's localStorage settings per edition.
    try:
        server = create_server("127.0.0.1", 0 if offline else 18400 + int(edition), controller=ctrl)
    except OSError:
        server = create_server("127.0.0.1", 0, controller=ctrl)
    host = "127.0.0.1:" + str(server.server_address[1])
    skin = Path(__file__).resolve().parents[1] / "ui/hub/workbench"

    class LocalHandler(server.RequestHandlerClass):
        def do_POST(self):
            if self.headers.get("Host") != host or self.headers.get("Origin") != "http://" + host:
                return self.send_error(403)
            if offline:
                return self._send_json({"ok": False, "message": "离线自检"})
            return super().do_POST()

        def do_GET(self):
            if self.headers.get("Host") != host:
                return self.send_error(403)
            path = urlsplit(self.path).path
            # Keep the distribution (including the files covered by its self-check)
            # intact. Only the copy served to Hub gets the shared presentation.
            if path in ("/", "/index.html"):
                page = (ctrl.ui_dir / "index.html").read_bytes()
                style = (skin / "theme.css").read_bytes()
                bridge = (skin / "palette.js").read_bytes() + b"\n" + (skin / "view.js").read_bytes()
                page = page.replace(b"</head>", b"<style>" + style + b"</style></head>", 1)
                tag = b'<script data-edition="' + edition.encode("ascii") + b'">'
                page = page.replace(b"</body>", tag + bridge + b"</script></body>", 1)
                return self._send_bytes(page, "text/html; charset=utf-8")
            if offline and path == "/api/devices":
                return self._send_json({"windows": [], "adbs": [], "message": "离线自检"})
            return super().do_GET()

    server.RequestHandlerClass = LocalHandler
    threading.Thread(target=server.serve_forever, kwargs={"poll_interval": .1}, daemon=True).start()
    send("ready", port=server.server_address[1])
    try:
        for line in sys.stdin:
            command = json.loads(line)
            if command == "close":
                break
            if command == "stop":
                stop_owned_task()
            elif isinstance(command, dict):
                with pending:
                    if command["token"] in leases:
                        leases[command["token"]] = command
                        pending.notify_all()
    finally:
        closing.set()
        with pending:
            pending.notify_all()
        server.shutdown()
        server.server_close()
        stop_owned_task()
        if hasattr(ctrl, "stop_overlay"):
            ctrl.stop_overlay()


if __name__ == "__main__":
    main()
