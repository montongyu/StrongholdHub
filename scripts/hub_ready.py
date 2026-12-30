"""One guarded Ready toggle per rest turn, with one possible missed-click retry."""
import time

from agent.actions import AutoInputStopped
from agent.geometry import PixelPoint


def _number(token):
    return 15 if token == "?" else token


def _button(owner, context, frame, token, scale):
    vision = owner.vision
    h, w = frame.shape[:2]
    with vision.same_frame_ocr(context, frame):
        st = vision.read_state(context, frame, read_shop=False, controls_only=True,
                               k=scale, preserve_camera=True)
        if st.is_battle:
            return "battle", None
        if not st.is_rest_phase or _number(owner._state_round_token(st)) != _number(token):
            return "changed", None
        if st.is_ready:
            return "ready", None
        if (st.in_promo_pick or vision._has_free_pick_prices(frame) or vision.has_detail_panel(frame)
                or any(t in (st.raw_ready or "") for t in ("取消", "等待", "已准备", "已就绪",
                                                           "不足", "无法", "已满", "奖励"))):
            return "blocked", None
        roi = vision.geo.roi_ready_button(w, h)
        hits = [b for b in vision._run_ocr(context, frame, roi)
                if b.score >= .88 and "".join(b.text.split()) == "准备就绪"
                and roi.x <= b.cx < roi.x + roi.w and roi.y <= b.cy < roi.y + roi.h]
        if (len(hits) != 1 or vision.has_facing_prompt(context, frame, include_sell=True,
                                                      skip_mid_if_expanded=True)
                or vision.read_equip_replace_cancel(context, frame) is not None):
            return "blocked", None
        if vision.geo._override_rect("ready_button", w, h) is not None:
            return "idle", vision.geo.ready_btn(w, h, scale)
        return "idle", PixelPoint(round(hits[0].cx), round(hits[0].cy))


class ReadyTurn:
    """Keep the click budget across upstream recovery and repeated Maa callbacks."""
    def __init__(self, token, play, guard, show, identity=None):
        self.round = _number(token)
        self.play = play
        self.guard = guard
        self.show = show
        self.message = ""
        self.identity = identity
        self.idle_revision = None
        self.sent = False
        self.done = False

    def note(self, text):
        if text != self.message:
            self.message = text
            self.show(f"第 {self.round} 回合 · {text}")

    def observe(self):
        signal = self.guard.trade.read_ready()
        if not signal:
            return None
        key = signal["match"], signal["seat"]
        if (signal["play"] != self.play or signal["round"] != self.round
                or self.identity not in (None, key)):
            return "changed"
        self.identity = key
        state = signal["state"]
        if state == "confirmed":
            self.note("服务器已确认就绪")
            self.done = True
        elif signal["phase"] == "battle":
            self.note("已进入战斗")
            self.done = True
        elif state == "cancelled":
            self.note("已取消就绪，等待手动确认")
            self.done = True
        elif state == "sent":
            self.sent = True
            self.note("已发送就绪请求，等待服务器确认")
        elif signal["phase"] != "prep":
            return "blocked"
        elif self.idle_revision is None:
            self.idle_revision = signal.get("revision")
        elif self.idle_revision != signal.get("revision"):
            return "changed"
        return state

    def holds(self, token):
        if token and _number(token) != self.round:
            return False
        if not self.done:
            self.observe()
        return True

    def submit(self, owner, context, controller, actor, token, scale):
        def check():
            self.guard.check()
            control = owner.read_manual_control()
            if any(control.get(k) for k in ("paused", "pending_commands", "pause_before_ready")):
                raise AutoInputStopped("收到人工操作，停止自动就绪")

        def capture():
            check()
            job = controller.post_screencap().wait()
            frame = job.get() if getattr(job, "succeeded", True) else None
            if frame is not None and getattr(frame, "size", 0) and frame.shape[:2] == (actor.h, actor.w):
                return frame
            return None

        check()
        initial = self.observe()
        if self.done or self.sent:
            return
        if initial not in (None, "idle"):
            self.note("监听状态与当前休整不符，未点击就绪")
            return
        frame = capture()
        budget = 2 if initial == "idle" else 1
        dialog_clicked = False
        # Last pass only checks the resulting screen. No blind retry on OCR alone.
        for attempt in range(budget + 1):
            if frame is None:
                break
            visual, point = _button(owner, context, frame, token, scale)
            check()
            current = self.observe()
            if self.done or self.sent:
                return
            if visual in ("battle", "ready"):
                self.note("画面已进入战斗" if visual == "battle" else "画面显示已就绪")
                return
            if not point or current != initial or attempt >= budget or dialog_clicked:
                break
            if owner._unattended:
                owner._finish_only_round = token
            actor.click(point, "补点准备就绪" if attempt else "准备就绪")
            self.note(("已补点一次" if attempt else "已点击就绪") + f" ({point.x}, {point.y})")
            # The client can ask for explicit confirmation before it sends 307.
            start = time.monotonic()
            next_frame = start + .35
            while True:
                self.guard.check()
                current = self.observe()
                if self.done:
                    return
                if current != initial and not self.sent:
                    self.note("监听状态已变化，停止补点")
                    return
                elapsed = time.monotonic() - start
                if self.sent:
                    if elapsed >= 1.6:
                        return
                elif time.monotonic() >= next_frame:
                    frame = capture()
                    if frame is None:
                        break
                    dialog = owner.vision.read_ready_confirm_dialog(context, frame)
                    if dialog is not None:
                        check()
                        if dialog_clicked or self.observe() != initial or self.sent or self.done:
                            frame = None
                            break
                        actor.click(dialog, "确认准备就绪")
                        self.note("已确认就绪弹窗")
                        dialog_clicked = True
                        start = time.monotonic()
                    elif elapsed >= .85:
                        break
                    next_frame = start + .85
                self.guard.cancel.wait(.025)
            if self.sent or self.done:
                return
        self.note("未确认就绪，请手动检查右上角按钮")
