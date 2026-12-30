"""PC adaptations inspired by LaCampanella1811/arknights-stronghold-coop-autopilot.
See docs/PORTABLE.md for the pinned versions, changes and licensing.
SPDX-License-Identifier: AGPL-3.0-only
"""
import json
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path

from agent import main as engine
from agent.geometry import PixelPoint, PixelRect
from agent.vision import StrongholdVision

# OCR and flow callbacks may run on different Maa threads. Neither the cached
# OCR results nor the parser used by the shop should lose player-column boxes.
_detail = ContextVar("detail", default=False)
_lobby = ContextVar("lobby", default=None)
_EXTRA = {"创建同盟": [700, 270, 560, 120], "回到同盟": [1010, 615, 270, 105]}


class CoopVision(StrongholdVision):
    def read_detail_panel(self, *args, **kwargs):
        token = _detail.set(True)
        try:
            return super().read_detail_panel(*args, **kwargs)
        finally:
            _detail.reset(token)

    def _run_ocr(self, context, image, rect):
        boxes = super()._run_ocr(context, image, rect)
        if not _detail.get() or not boxes:
            return boxes
        x, y, width, height = self.geo.resolve_viewport(image.shape[1], image.shape[0])
        # Preserve the operator title above the player list, even on a narrow screen.
        return [b for b in boxes if not (
            x <= b.cx <= x + 70 * width / 1280 and
            y + 230 * height / 720 <= b.cy <= y + 520 * height / 720
        )]

    def _opening_labels(self, context, img, roi):
        labels = super()._opening_labels(context, img, roi)
        return [("联合模拟" if name == "同盟模拟" else name, box) for name, box in labels]

    def coop_search_target(self, context, image):
        extra = _lobby.get()
        if extra is None:
            return super().coop_search_target(context, image)
        # A pipeline match is only a hint. Reconfirm text, position and brightness
        # on the new frame supplied by the upstream guarded search action.
        label, first = extra
        x, y, w, h = _EXTRA[label]
        vx, vy, vw, vh = self.geo.update_viewport_from_image(image)
        sx, sy = vw / 1280, vh / 720
        roi = PixelRect(vx + round(x*sx), vy + round(y*sy), round(w*sx), round(h*sy))
        hits = self._opening_labels(context, image, roi)
        if len(hits) != 1 or hits[0][0] != label:
            return None
        box = hits[0][1]
        if box.score < .9 or not (first[0] <= box.cx < first[0]+first[2] and
                                  first[1] <= box.cy < first[1]+first[3]):
            return None
        patch = self._crop_rect(image, PixelRect(box.x, box.y, box.w, box.h))
        if not patch.size or (patch.max(axis=2) >= 150).mean() < .15:
            return None
        return label, PixelPoint(round(box.cx), round(box.cy))


def extend_loop(nodes, pipeline):
    """Keep upstream priorities, OCR and all non-loop runs intact."""
    auto = nodes.setdefault("Stronghold_AutoPlay", {})
    order = list(auto.get("next", pipeline["Stronghold_AutoPlay"]["next"]))
    at = order.index("Stronghold_FlowCoopSearch")
    for key, label in (("HubCreateAlliance", "创建同盟"), ("HubReturnAlliance", "回到同盟")):
        nodes[key] = {
            "recognition": "OCR", "expected": "^" + label + "$", "roi": _EXTRA[label],
            "threshold": .9, "action": "Custom", "custom_action": "Stronghold_MatchFlow",
            "custom_action_param": {"step": "search_coop", "play_mode": "coop",
                                    "auto_next": True, "hub_label": label},
            "post_delay": 2000, "next": ["Stronghold_AutoPlay"],
        }
        order.insert(at, key)
    auto["next"] = order
    return nodes


@contextmanager
def cooperative_task(runner, guard, repeat):
    """Install only inside the one-task Python subprocess; restore even on startup failure."""
    base, build = runner.StrongholdAgentController, runner._build_auto_override
    original_vision = engine.StrongholdVision

    def build_auto(auto_next, common_param, **kwargs):
        nodes = build(auto_next, common_param, **kwargs)
        if repeat and auto_next and kwargs.get("play_mode") == "coop":
            path = Path("resource/base/pipeline/stronghold.json")
            extend_loop(nodes, json.loads(path.read_text(encoding="utf-8-sig")))
        return nodes

    class CoopController(base):
        def execute_match_flow(self, context, controller, raw_param, box=None):
            cfg = self._parse_param(raw_param)
            label = cfg.get("hub_label")
            if label is not None and (
                not repeat or label not in _EXTRA or not box or len(box) != 4
                or cfg.get("step") != "search_coop" or self._play_mode != "coop"
                or (label == "回到同盟" and not self._match_settled)
                or (label == "创建同盟" and self._last_turn_round and not self._match_settled)
            ):
                return {"step": "search_coop", "clicked": False, "reason": "unconfirmed_lobby"}
            guard.check()
            token = _lobby.set((label, box) if label else None)
            try:
                result = super().execute_match_flow(context, controller, cfg, box=box)
            finally:
                _lobby.reset(token)
            if result.get("clicked") and not cfg.get("dry_run"):
                stage = label or {"search_coop": "搜寻队友", "settlement": "结算",
                                  "confirm_info": "确认阵容"}.get(result["step"])
                if stage:
                    guard.progress(stage)
            return result

        def execute_rest_turn(self, *args, **kwargs):
            guard.check()
            result = super().execute_rest_turn(*args, **kwargs)
            if result.get("reason") == "spectator":
                guard.progress("观战中，等待结算")
            elif result.get("round") or result.get("ready_clicked") or result.get("actions"):
                guard.progress(f"第 {self._last_turn_round} 回合休整" if self._last_turn_round else "休整中")
            return result

    try:
        engine.StrongholdVision = CoopVision
        runner.StrongholdAgentController = CoopController
        runner._build_auto_override = build_auto
        yield
    finally:
        runner._build_auto_override = build
        runner.StrongholdAgentController = base
        engine.StrongholdVision = original_vision
