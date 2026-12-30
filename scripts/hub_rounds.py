"""Window-aware adapters for the pinned Maa runner. Installed in one worker only."""
from contextlib import contextmanager
from dataclasses import dataclass
import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path

from agent import alphaark_live, classic_shop, main as engine
from agent.actions import AutoInputStopped
from agent.geometry import PixelRect
from hub_ready import ReadyTurn


def window_scale(vision, context, image):
    """Match both shop controls in the game viewport, never in desktop coordinates."""
    if image is None or not getattr(image, "size", 0):
        return None
    geo = vision.geo
    # read_state has already updated the camera. Do not reset the board projection
    # when rechecking a drawer just before a drag.
    x, y, w, h = geo.resolve_viewport(image.shape[1], image.shape[0])
    classic = classic_shop.panel_scale(image, geo)
    if classic:
        return classic
    s = geo.base_scale(w, h)
    roi = PixelRect(x + w - round(475*s), y + h - round(510*s), round(475*s), round(225*s))
    labels = vision._opening_labels(context, image, roi)
    candidates = []
    for k in (1., .9):
        # The labels move with the HUD. Board cells use the 3D camera separately.
        for names, right in ((("刷新",), 96), (("冻结", "解冻"), 321)):
            hits = [b for text, b in labels if text in names and b.score >= .88
                    and abs(b.cx - (x + w - right*s*k)) <= 22*s
                    and abs(b.cy - (y + h - 393*s*k)) <= 14*s]
            if len(hits) != 1:
                break
        else:
            candidates.append(k)
    return candidates[0] if len(candidates) == 1 else None


def squad_header(vision, context, image):
    x, y, w, h = vision.geo.update_viewport_from_image(image)
    roi = PixelRect(x + round(w*.36), y, round(w*.25), round(h*.125))
    labels = vision._opening_labels(context, image, roi)
    title = "".join(text for text, b in labels if b.score >= .85)
    return "确定自选编队" in title


def bench_identity(receipt, packet, play, state, visible, piece):
    """Only the local player's current, settled shelf may supply an identity."""
    if (not receipt or receipt.get("waiting") or not packet or packet.get("source") != "battle"
            or packet.get("playMode") != play or not packet.get("match") or packet["match"] != receipt.get("match")
            or not state.round_num or state.round_num != receipt.get("round")
            or not state.is_rest_phase or state.is_ready or state.is_battle or state.in_promo_pick
            or not state.shop_expanded or state.money != receipt.get("gold")
            or receipt.get("blocked") or receipt.get("items") is None or "cell" in piece):
        return None
    rows = {u["slot"] - 1: u for u in receipt["units"] if u["slot"]}
    if set(rows) != visible:
        return None
    unit = rows.get(piece.get("slot"))
    if (not unit or not unit["name"] or (piece.get("name") and piece["name"] != unit["name"])
            or ("elite" in piece and bool(piece["elite"]) != unit["elite"])):
        return None
    equips = [i["name"] for i in receipt["items"] if i["holder"] == unit["id"]]
    return dict(name=unit["name"], elite=unit["elite"], equips=equips)


@dataclass
class TurnStatus:
    reason: str = ""
    completed: bool = False

    def outcome(self):
        if self.completed:
            return "本轮已操作，请确认阵容并手动就绪"
        return self.reason or "未确认本轮操作，请检查休整画面"

    def record(self, result):
        self.completed = bool(result.get("gestures") and result.get("actions")
                              and result.get("ok", True) and not result.get("recovery"))
        if not self.completed and not self.reason:
            self.reason = {"spectator": "正在观战，未接管队友",
                           "rest_phase_ended": "休整已结束，未继续操作",
                           "coop_reconcile_timeout": "联机阵容核对超时"}.get(
                               result.get("reason"), "未确认本轮操作，请检查商店与备战席")


@contextmanager
def round_task(runner, guard, options, report):
    base, build = runner.StrongholdAgentController, runner._build_auto_override
    original_vision, original_turn = engine.StrongholdVision, alphaark_live.AlphaArkTurn
    status = TurnStatus()
    resume = False
    auto = options["scale"] == "auto"
    play = options["playMode"]
    log = logging.Logger("hub-rounds")
    handler = RotatingFileHandler("debug/hub-rounds.log", maxBytes=256000, backupCount=1,
                                  encoding="utf-8", delay=True)
    handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
    log.addHandler(logging.NullHandler())

    def show(text):
        if not guard.cancel.is_set():
            # Toolkit creates debug/ during connection, after the adapter is installed.
            if handler not in log.handlers and guard.hwnd and Path("debug").is_dir():
                log.addHandler(handler)
                log.info("start %s %s %s scale=%s", play, options["mode"], options.get("model"), options["scale"])
            log.info("%s", text)
            report(text)

    def build_auto(auto_next, common_param, **kwargs):
        nonlocal resume
        nodes = build(auto_next, common_param, **kwargs)
        resume = not auto_next and not kwargs.get("at_opening")
        if resume:
            # Template matching alone misses 3/3 on PC. Restore ONLY this page,
            # without enabling the lobby, matchmaking or a generic ready click.
            nodes["Stronghold_FlowConfirmInfoOcr"] = {
                "enabled": True, "roi": [460, 0, 330, 90], "expected": "确定自选编队",
                "threshold": .85, "custom_action_param": {"step": "confirm_info", "label": "准备就绪"},
            }
        return nodes

    class WindowVision(original_vision):
        field_context = None

        def is_rest_ui_ready_fast(self, image, k=1.):
            ready, expanded = super().is_rest_ui_ready_fast(image, k)
            if ready and not expanded and self.field_context is not None:
                # The refresh button turns grey at zero gold. A grey button alone
                # must not switch to the closed camera while both labels remain.
                context = self.field_context
                if (not self._closure_collapsed_badge(image)
                        and self.shop_toggle_expanded(context, image) is True
                        and window_scale(self, context, image) == k):
                    expanded = True
            return ready, expanded

        def shop_toggle_expanded(self, context, image):
            state = super().shop_toggle_expanded(context, image)
            if state is not None or context is None or not getattr(image, "size", 0):
                return state
            # "收起" is often merged with the arrow or shortcut on the PC skin.
            # Require both shop controls and re-read only the text inside the button.
            h, w = image.shape[:2]
            words = self._run_ocr(context, image, self.geo.roi_collapse_label(w, h))
            if any(t in b.text for b in words for t in ("拖拽", "售出", "展开")):
                return None
            if self.has_detail_panel(image) or self._closure_collapsed_badge(image):
                return None
            scale = window_scale(self, context, image)
            if not scale:
                return None
            x, y, vw, vh = self.geo.resolve_viewport(w, h)
            s = self.geo.base_scale(vw, vh) * scale
            roi = PixelRect(x + vw - round(200*s), y + vh - round(109*s), round(94*s), round(58*s))
            if any(b.text.strip() == "收起" and b.score >= .9 for b in self._read_detail(context, image, roi, (150, 92))):
                return True
            return None

        def opening_ready_point(self, context, image):
            # Revalidate the heading on the same fresh frame as the button.
            if resume and not squad_header(self, context, image):
                return None
            return super().opening_ready_point(context, image)

    class LiveTurn(original_turn):
        def _hand(self, img):
            slots = super()._hand(img)
            self._visible_slots = set(slots)
            return slots

        def _packet_operator_at(self, piece):
            row = super()._packet_operator_at(piece)
            if row or "cell" in piece or "bench" in self.locked:
                return row
            row = bench_identity(guard.trade.read(), guard.bans.packet, play, self.st,
                                 getattr(self, "_visible_slots", set()), piece)
            if row:
                log.info("R%s bench %d: %s (live)", self.st.round_num, piece["slot"] + 1, row["name"])
            return row

        def _field(self, p, plan):
            show(f"正在部署「{p['name']}」")
            result = super()._field(p, plan)
            show(f"已确认「{p['name']}」上场")
            return result

        def _try_reposition(self, seat):
            # Only an optional layout change after the model's end decision.
            # A failed deployment, partial move or uncertain board must propagate.
            before = len(self.actor.history)
            try:
                return super()._try_reposition(seat)
            except AutoInputStopped as exc:
                if (str(exc) != "拖动前未确认商店开合，等待重新识别"
                        or self._layout_moved or len(self.actor.history) != before
                        or seat.unknown_board or not seat.state["board"]
                        or not self.owner.board_unit_records or self.owner._pending_board_merges):
                    raise
                guard.check()
                show("商店开合未确认，保留当前站位")
                return False

    class WindowController(base):
        _scale = None
        _shape = None
        _round = None
        _ready_turn = None
        _turn_identity = None

        def reset_match_state(self, **kwargs):
            self._ready_turn = None
            self._turn_identity = None
            self._round = None
            return super().reset_match_state(**kwargs)

        def _submit_ready(self, context, controller, actor, round_num, *, verify_exit=False, ui_scale=1.):
            if options["mode"] == "single" or not round_num or actor.dry_run:
                return
            if self._ready_turn and self._ready_turn.holds(round_num):
                return
            self._ready_turn = ReadyTurn(round_num, play, guard, show, self._turn_identity)
            self._ready_turn.submit(self, context, controller, actor, round_num, ui_scale)

        def execute_match_flow(self, context, controller, raw_param, box=None):
            cfg = self._parse_param(raw_param)
            if cfg.get("step") == "confirm_info" and resume and (
                    self._last_turn_round or self._matches_finished or self._match_settled):
                return {"step": "confirm_info", "clicked": False, "reason": "opening_disabled"}
            guard.check()
            result = super().execute_match_flow(context, controller, cfg, box=box)
            if result.get("step") == "confirm_info" and result.get("clicked"):
                show("已确认开局准备")
            return result

        def check_rest_phase(self, context, image):
            hit, detail = super().check_rest_phase(context, image)
            token = detail.get("round")
            if hit and token is None and getattr(self._last_live_state, "is_question_round", False):
                token = "?"
            if self._ready_turn:
                if self._ready_turn.holds(token):
                    return False, detail
                if hit:
                    self._ready_turn = None
            if hit:
                self._round = token
                if auto:
                    if image.shape != self._shape:
                        self._scale = None
                        self._shape = image.shape
                    self._scale = window_scale(self.vision, context, image) or self._scale
            return hit, detail

        def _pause_for_verification(self, reason, **kwargs):
            status.reason = str(reason)[:95]
            return super()._pause_for_verification(reason, **kwargs)

        def _record_same_exc_reconcile(self, exc, round_tok):
            show(f"正在复核阵容 · {str(exc)[:80]}")
            return super()._record_same_exc_reconcile(exc, round_tok)

        def _handle_force_continue_turn_error(self, context, controller, cfg, *, engine, reason):
            status.reason = str(reason)[:95]
            if "余额无法确认" in reason:
                # Leave the current turn open for a fresh read, never force ready.
                status.reason = "未读到金币，请检查商店遮挡或游戏界面缩放"
                return dict(actions=[], gestures=0, recovery=True, clicked=False)
            return super()._handle_force_continue_turn_error(context, controller, cfg,
                                                             engine=engine, reason=reason)

        def execute_rest_turn(self, context, controller, raw_param):
            guard.check()
            live = guard.trade.read_ready()
            self._turn_identity = (live["match"], live["seat"]) if live else None
            cfg = self._parse_param(raw_param)
            status.reason, status.completed = "", False
            if auto:
                if not self._scale:
                    frame = controller.post_screencap().wait().get()
                    self._scale = window_scale(self.vision, context, frame)
                if self._scale:
                    cfg = dict(cfg, ui_scale=self._scale)
            label = f"第 {self._round} 回合" if self._round else "休整中"
            if auto:
                label += f" · 界面 {self._scale:.0%}" if self._scale else " · 未识别缩放，暂用 100%"
            show(label)
            self.vision.field_context = context
            try:
                result = super().execute_rest_turn(context, controller, cfg)
            except Exception as exc:
                # Maa's callback wrapper reports success even for a Python exception.
                log.exception("rest turn failed")
                status.reason = status.reason or f"回合操作中断（{type(exc).__name__}）"
                show(status.reason)
                raise
            finally:
                self.vision.field_context = None
            status.record(result)
            if self._ready_turn and self._ready_turn.message:
                show(f"第 {self._ready_turn.round} 回合 · {self._ready_turn.message}")
            elif not status.completed:
                show(status.outcome())
            elif options["mode"] != "single":
                show(label + " · 已执行操作")
            return result

    try:
        engine.StrongholdVision = WindowVision
        alphaark_live.AlphaArkTurn = LiveTurn
        runner.StrongholdAgentController = WindowController
        runner._build_auto_override = build_auto
        yield status
    finally:
        handler.close()
        runner._build_auto_override = build
        runner.StrongholdAgentController = base
        alphaark_live.AlphaArkTurn = original_turn
        engine.StrongholdVision = original_vision
