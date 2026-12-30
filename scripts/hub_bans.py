"""Use only the terminal's active match. No new capture session or game input."""
from contextlib import contextmanager
import json
from threading import current_thread


class BanFeed:
    def __init__(self):
        self.packet = None

    def receive(self, packet):
        # Only replace a reference on the stdin thread. Model state belongs to the runner.
        self.packet = packet if isinstance(packet, dict) else None

    def read(self, vision, play):
        p = self.packet
        if not p or p.get("playMode") != play or type(p.get("match")) is not int:
            return None
        if not ((p.get("source") == "battle" and p["match"] > 0) or
                (p.get("source") == "room" and play == "coop" and p["match"] < 0)):
            return None
        core, extra = p.get("core"), p.get("extra")
        for group, catalog in ((core, vision.core_covenants), (extra, vision.additional_covenants)):
            if (not isinstance(group, list) or len(group) != 5
                    or not all(isinstance(n, str) and n in catalog for n in group)
                    or len(set(group)) != 5):
                return None
        return p["match"], set(core), set(extra)


def notify(core=(), extra=()):
    print("@hub " + json.dumps(dict(event="ocr", core=sorted(core), extra=sorted(extra)),
                               ensure_ascii=False), flush=True)


@contextmanager
def ban_sync(runner, feed, play):
    base = runner.StrongholdAgentController

    class SyncedController(base):
        _rest_owner = None
        _last_packet = None
        _finished_packet = None
        _ocr_result = None

        def _sync_pool(self):
            packet = feed.read(self.vision, play)
            if not packet or packet[0] == self._finished_packet:
                return False
            token, core, extra = packet
            self._last_packet = token
            self._ban_hit_once = True
            self.match_banned_core, self.match_banned_add = core, extra
            for brain in self._brains.values():
                if brain._match_banned_core != core or brain._match_banned_add != extra:
                    brain.set_banned_covenants(core, extra)
            return True

        def _report_ocr(self):
            result = (frozenset(self.match_banned_core), frozenset(self.match_banned_add))
            if result != self._ocr_result and any(result):
                notify(*result)
                self._ocr_result = result

        def detect_and_store_bans(self, context, image, *, force=False):
            if self._sync_pool():
                # A packet is not evidence that the current frame is a Ban screen.
                if force:
                    return True, self.match_banned_core, self.match_banned_add
                return False, set(), set()
            result = super().detect_and_store_bans(context, image, force=force)
            if result[0] and not self._sync_pool():
                self._report_ocr()
            return result

        def execute_pick_briefing(self, *args, **kwargs):
            result = super().execute_pick_briefing(*args, **kwargs)
            if not self._sync_pool():
                self._report_ocr()
            return result

        def execute_pick_strategy(self, *args, **kwargs):
            self._sync_pool()
            return super().execute_pick_strategy(*args, **kwargs)

        def _get_brain(self, *args, **kwargs):
            brain = super()._get_brain(*args, **kwargs)
            self._sync_pool()
            return brain

        def execute_rest_turn(self, *args, **kwargs):
            self._sync_pool()
            self._rest_owner = current_thread()
            try:
                return super().execute_rest_turn(*args, **kwargs)
            finally:
                self._rest_owner = None

        def read_manual_control(self):
            # The upstream rest loop checks controls between actions. Apply late packets
            # at that boundary, never concurrently with model inference.
            if self._rest_owner is current_thread():
                self._sync_pool()
            return super().read_manual_control()

        def execute_pick_reward(self, *args, **kwargs):
            self._sync_pool()
            return super().execute_pick_reward(*args, **kwargs)

        def reset_match_state(self, *args, **kwargs):
            if self._last_packet is not None:
                self._finished_packet = self._last_packet
            self._last_packet = self._ocr_result = None
            notify()
            return super().reset_match_state(*args, **kwargs)

    try:
        runner.StrongholdAgentController = SyncedController
        yield
    finally:
        runner.StrongholdAgentController = base
