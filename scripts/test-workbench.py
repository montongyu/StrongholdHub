"""Offline integration test of the workbench host. No upstream imports or devices."""
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from subprocess import PIPE, Popen
from types import SimpleNamespace
import ctypes
import json
import runpy
import threading
import sys


class Controller:
    _proc = None

    def start_task(self, payload):
        assert self._proc is None and payload == {"model": "fixture", "coop": True, "mode": "auto"}
        self._proc = SimpleNamespace(result=None)
        self._proc.poll = lambda proc=self._proc: proc.result
        return True, "started"

    def stop_task(self):
        assert self._proc is not None
        self._proc.result = 0
        self._proc = None
        print("stopped", flush=True)


def create_server(host, port, controller):
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            ok, _ = controller.start_task(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            self.send_error(200 if ok else 409)

        def log_message(self, *args):
            pass

    return ThreadingHTTPServer((host, 0), Handler)


def test_host():
    with Popen([sys.executable, "-I", "-B", __file__, "fixture"], stdin=PIPE, stdout=PIPE,
               text=True, encoding="utf-8") as host:
        timeout = threading.Timer(15, host.kill)
        timeout.start()

        def receive(event):
            marker, raw = host.stdout.readline().split(" ", 1)
            msg = json.loads(raw)
            assert marker == "@workbench" and msg["event"] == event
            return msg

        def send(msg):
            host.stdin.write(json.dumps(msg) + "\n")
            host.stdin.flush()

        address = "127.0.0.1:" + str(receive("ready")["port"])

        def start(grant, origin=None):
            conn = HTTPConnection(address, timeout=6)
            conn.request("POST", "/api/start", '{"model":"fixture","coop":true,"mode":"auto"}',
                         {"Origin": origin or "http://" + address})
            if not origin:
                claim = receive("claim")
                assert claim["play"] == "coop" and claim["mode"] == "auto"
                token = claim["token"]
                send(dict(token=token, granted=grant))
            assert conn.getresponse().status == (403 if origin else 200 if grant else 409)
            conn.close()
            if not origin:
                if not grant:
                    assert receive("release")["token"] == token
                return token

        try:
            start(False, "https://example.org")
            start(False)
            active = start(True)
            start(False)
            send("stop")
            assert host.stdout.readline().strip() == "stopped"
            assert receive("release")["token"] == active
            start(True)
            host.stdin.close()
            assert host.wait(timeout=5) == 0
            assert host.stdout.read().strip() == "stopped"
        finally:
            timeout.cancel()
            if host.poll() is None:
                host.kill()


if __name__ == "__main__":
    if sys.argv[1:] == ["fixture"]:
        sys.modules["web_ui"] = SimpleNamespace(StrongholdWebController=Controller, create_server=create_server)
        ctypes.windll = SimpleNamespace(user32=SimpleNamespace(GetAsyncKeyState=lambda key: 0))
        sys.argv[1:] = ["41", "live"]
        runpy.run_path(str(Path(__file__).with_name("workbench_host.py")), run_name="__main__")
    else:
        test_host()
        print("PASS origin, ownership, stop, release and disconnect")
