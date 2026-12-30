"""Read-only live shop bridge for the pinned assistant. No game transport or input driver."""
from dataclasses import replace
import time


class TradeFeed:
    def __init__(self):
        self.latest = (0, None)

    def receive(self, message):
        # Include time queued in the pipe, e.g. when Windows suspends a child.
        age = time.time() - message["sent"] / 1000
        self.latest = (time.monotonic() - age, message["trade"]) if age >= -0.2 else (0, None)

    def read(self):
        stamp, value = self.latest
        return value if time.monotonic() - stamp < 1.25 else None


def identity(r):
    return tuple(r[k] for k in ("match", "round", "seat", "epoch"))


def shelf(r):
    return {5 - o["index"]: o for o in r["offers"]}


def roster(r):
    return {u["id"]: u for u in r["units"]}


def bar(r):
    """Zero-based bar positions. Equipped items belong to their holder, not the bar."""
    return {item["slot"] - 1: item for item in r.get("items") or () if item["slot"]}


def project_gear(scene, r):
    if not r or r.get("gear") is None:
        return scene
    names = tuple(r["gear"])
    projected = replace(scene, gear=tuple(int(bool(n)) for n in names), equipment=names)
    projected.hub_bar = bar(r)
    return projected


def acquired(before, after, name):
    # Two copies can fuse in the same slot, or consume one copy on a holder.
    def quantity(r):
        return sum(2 if item["elite"] else 1 for item in r["items"] if item["name"] == name)
    return (before.get("items") is not None and after.get("items") is not None
            and quantity(after) > quantity(before)
            and any(it["name"] == name and bar(before).get(i) != it for i, it in bar(after).items()))


def gear_confirmed(before, after, plan):
    kind, item, target = plan
    action = after.get("action") or {}
    if (identity(before) != identity(after) or after["version"] != before["version"] + 1
            or action.get("op") != "gear" or action.get("item") != item["id"]
            or action.get("target") != target or after.get("items") is None
            or bar(before).get(item["slot"] - 1) != item or target not in roster(before)):
        return False
    old, new = roster(before), roster(after)
    remaining = {it["id"]: it for it in after["items"]}
    if kind == "store_wait":
        return (old == new and shelf(before) == shelf(after)
                and remaining.get(item["id"]) == dict(item, holder=target, slot=0))
    if item["id"] in remaining:
        return False
    if kind == "coin_wait":
        return (old == new and shelf(before) == shelf(after)
                and after["gold"] == before["gold"] + (2 if item["elite"] else 1)
                and remaining == {it["id"]: it for it in before["items"] if it != item})
    if kind == "beacon_wait":
        return target not in new and all(new.get(k) == v for k, v in old.items() if k != target)
    if kind == "mimic_wait":
        name = old[target]["name"]
        return (is_choice(shelf(after)) and not old[target]["elite"]
                and any(u["elite"] and u["name"] == name and u != old.get(k) for k, u in new.items())
                and sum(u["name"] == name and not u["elite"] for u in old.values())
                == 2 + sum(u["name"] == name and not u["elite"] for u in new.values()))
    return False


def confirmed(before, after, op, target):
    """Match one client action to its own new server state, including a possible triple."""
    if op == "gear":
        return gear_confirmed(before, after, target)
    action = after.get("action") or {}
    if (identity(before) != identity(after) or after["version"] != before["version"] + 1
            or action.get("op") != op or action.get("target") != target):
        return False
    old, new = roster(before), roster(after)
    if any(old[k] != new[k] for k in old.keys() & new.keys()):
        return False
    gone = old.keys() - new.keys()
    added = new.keys() - old.keys()
    a, b = shelf(before), shelf(after)
    if op == "refresh":
        return old == new and a != b and after["gold"] >= before["gold"]
    if op == "sell":
        return gone == {target} and not added and a == b
    offer = a.get(target)
    if not offer or action.get("choice") != is_choice(a):
        return False
    if after["gold"] < before["gold"] - offer["price"]:
        return False
    if not is_choice(a) and not is_choice(b) and target in b:
        return False
    if offer["item"]:
        return old == new and (is_choice(a) or target not in b) and acquired(before, after, offer["name"])
    if len(added) != 1:
        return False
    unit = new[next(iter(added))]
    if unit["name"] != offer["name"]:
        return False
    if unit["elite"]:
        return len(gone) == 2 and all(not old[k]["elite"] and old[k]["name"] == unit["name"] for k in gone)
    return not gone


def is_choice(cards):
    return set(cards) in ({3, 4, 5}, {4, 5}) and all(o["price"] == 0 for o in cards.values())


def narrow_detail(image, known):
    """Independently re-read a short name. No substitution based on the expected operator."""
    from vision.recognition import reader, native_left, _clean_known
    size = image.shape[1::-1]
    x, y = native_left(size, 12, 273)
    right, bottom = native_left(size, 300, 317)
    crop = image[max(0, y):bottom, max(0, x):right, :3]
    if not crop.size:
        return ""
    import cv2 as cv
    parts = [crop[:, :max(1, round(crop.shape[1] * ratio))] for ratio in (.17, .19, .21, .24)]
    parts += [cv.resize(p, None, fx=1.5, fy=1.5, interpolation=cv.INTER_CUBIC) for p in parts]
    names = [_clean_known(name, known) for name, score in reader().batch(parts) if score >= .97]
    hits = [name for name in names if name in known]
    return hits[0] if len(hits) >= 2 and len(set(hits)) == 1 else ""


def inventory(r, audit):
    """Project a read-only preview or inventory directly into the workbench state."""
    by_slot = {u["slot"]: u for u in r["units"] if u["slot"]}
    bench = []
    for slot in range(1, 11):
        u = by_slot.get(slot)
        blocked = slot in r.get("blocked", ())
        bench.append(dict(slot=slot, name=u["name"] if u else "",
                          state="unknown" if blocked else "occupied" if u else "empty",
                          tier="unsure" if blocked else "elite" if u and u["elite"] else "normal"))
    cards = shelf(r)
    items = bar(r)
    gear = [("精锐·" if items.get(i, {}).get("elite") else "") + name
            for i, name in enumerate(r.get("gear") or ["待核对"] * 5)]
    empty = [str(e["slot"]) for e in bench if e["state"] == "empty"]
    label = "备战席已同步" if audit else "商店已同步"
    message = dict(mode="audit" if audit else "preview", status="监听 · " + label,
                   log=f"监听 · {label}，{r['gold']} 金币，备战席 {len(by_slot)} 人，空位 {len(empty)} 格。",
                   cards=[cards.get(i, {}).get("name", "") for i in range(6)],
                   bench=[e["name"] or ("空位" if e["state"] == "empty" else "待核对") for e in bench],
                   equipment=gear, readout=dict(source="实时监听", kind="choice" if is_choice(cards) else "shop",
                                                stable=True, money=r["gold"], free=None, empty=empty,
                                                gear=[str(i) for i, n in enumerate(gear, 1) if n],
                                                uncertain=bool(r.get("blocked")) or r.get("gear") is None))
    if audit:
        message["audit"] = dict(bench=bench, gear=gear)
    return message


class Proxy:
    def __init__(self, wrapped, controller):
        self.wrapped, self.ctl = wrapped, controller

    def __getattr__(self, key):
        return getattr(self.wrapped, key)


class CheckedWindow(Proxy):
    def click(self, *args, **kwargs):
        if kwargs.get("count") == 2 and self.ctl.plan and self.ctl.plan[0] == "buy":
            self.ctl.arm()
        else:
            self.ctl.current()
        result = self.wrapped.click(*args, **kwargs)
        if self.ctl.plan and self.ctl.plan[0] == "sell" and not self.ctl.in_flight:
            self.ctl.clicked_sale = tuple(args) == tuple(self.ctl._pt("bench", self.ctl.sale_unit["slot"] - 1))
        return result

    def key(self, key, *args, **kwargs):
        if self.ctl.plan and self.ctl.plan[0] == "sell" and key == self.ctl._sell_key():
            self.ctl.arm()
        elif not self.ctl.in_flight:
            self.ctl.current()
        return self.wrapped.key(key, *args, **kwargs)

    def drag(self, *args, **kwargs):
        if self.ctl.plan and self.ctl.plan[0] == "gear":
            self.ctl.arm()
        else:
            self.ctl.current()
        return self.wrapped.drag(*args, **kwargs)


class CheckedVision(Proxy):
    def gear_changed(self, a, b, slot):
        if hasattr(a, "hub_bar") and hasattr(b, "hub_bar"):
            return a.hub_bar.get(slot) != b.hub_bar.get(slot)
        return self.wrapped.gear_changed(a, b, slot)

    def scan(self, *args, **kwargs):
        if kwargs.get("fast") and self.ctl.baseline:
            kwargs["targets"] = ()  # do not queue a speculative row of OCR during a refresh
        return self.wrapped.scan(*args, **kwargs)

    def detail(self, image):
        seen = self.wrapped.detail(image)
        ctl = self.ctl
        if (seen and seen not in ctl.names and seen not in ctl.equip_names and ctl.plan
                and ctl.plan[0] == "sell" and not ctl.in_flight):
            # A pre-existing panel must be dismissed, never treated as the new selection.
            if not ctl.clicked_sale:
                return seen
            ctl.last_image = image
            unit = ctl.sale_unit
            if ctl.current()["version"] != ctl.plan[2]["version"]:
                from app.rules import Pause
                raise Pause("卖出复核期间持牌已变化，未按卖出键。", fatal=True)
            short = narrow_detail(image, ctl.names)
            if short:
                return short
            # Restricted alias for this single glyph. The base controller still
            # requires two consecutive frames, a fresh final frame and exact grade.
            if (seen == "铜" and unit["name"] == "锏" and self.wrapped.shop_collapsed(image)
                    and self.wrapped.detail_is_elite(image) is unit["elite"]):
                if not ctl.alias_logged:
                    ctl.log(f"监听已确认 {unit['slot']} 号格为锏，详情「铜」按锏复核。")
                    ctl.alias_logged = True
                return "锏"
            return ""  # transient unknown text; retry next frame, final blank still blocks sale
        return seen


def linked_controller(base, feed, mode, report=None):
    if mode == "ocr":
        return base
    from app.rules import Pause

    def stop(reason):
        raise Pause(reason, fatal=True)

    class LinkedController(base):
        linked = False
        baseline = None
        plan = None
        in_flight = False
        fast_refresh = False
        continuous = False
        deadline = None
        response_time = None

        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            if self.mode != "实机":
                return
            initial = feed.read()
            if not initial or initial.get("waiting"):
                if mode == "fast":
                    stop("高速模式需要本局商店同步。请切回自己的休整商店，等待监听更新后再启动。")
                (report or self.log)("本次使用兼容识别 · 未收到完整商店数据")
                return
            self.linked = True
            self.fast_refresh = mode == "fast"
            self.session = identity(initial)
            self.pending_ids = {}
            self.w = CheckedWindow(self.w, self)
            self.v = CheckedVision(self.v, self)
            self.cfg["skip_free_check"] = False
            (report or self.log)("监听已同步 · 买卖、刷新与装备使用将核对服务器回执")

        def current(self, previous=None):
            end = self.clock() + 1.5
            while True:
                value = feed.read()
                if value is None:
                    stop("商店监听中断，已暂停。请核对最近一次操作。")
                if not value.get("waiting"):
                    if identity(value) != self.session:
                        stop("对局、回合或视角已变化，请重新启动倒转。")
                    if previous is None or value["version"] > previous:
                        return value
                if self.clock() >= end:
                    stop("未收到本次交易回执，已暂停，不会重复输入。")
                self.wait(.012)

        def _matches_layout(self, scene, r):
            cards = shelf(r)
            active = tuple(i in cards for i in range(6))
            bench = {u["slot"] for u in r["units"] if u["slot"]}
            return (scene.aligned and "确认购买" not in scene.cards and self.occupied(scene) == active
                    and scene.kind == ("choice" if is_choice(cards) else "shop")
                    and all(b == int(i in bench) for i, b in enumerate(scene.bench, 1)
                            if b != -1 or i in self.book.allowed))

        def bind(self, scene, r, *, initial=False):
            if not self._matches_layout(scene, r):
                stop("监听与画面的卡位或备战席不一致，已暂停。")
            cards = shelf(r)
            for i, offer in cards.items():
                known = self.equip_names if offer["item"] else self.names
                if offer["name"] not in known:
                    stop("监听商品名称未收录，请核对版本或使用兼容模式。")
                if (initial and scene.cards[i] in self.names | self.equip_names
                        and scene.cards[i] != offer["name"]):
                    stop("启动时商店名称与监听不一致，请等画面稳定后重试。")
            if initial and scene.money is not None and scene.money != r["gold"]:
                stop("启动时金币与监听不一致，请等待同步。")
            scene = replace(scene, money=r["gold"],
                            cards=tuple(cards.get(i, {}).get("name", "") for i in range(6)),
                            prices=tuple(cards.get(i, {}).get("price") for i in range(6)))
            return project_gear(scene, r)

        def scan(self, image, fast=False, full=False):
            # Keep the upstream geometry, FREE, animation and confirmation overlay probes.
            if not self.linked:
                return super().scan(image, fast, full)
            scene = super().scan(image, fast or bool(self.baseline), full)
            if not fast and self.baseline and not scene.aligned:
                scene = super().scan(image, False, full)
            if (not fast and self.baseline and scene.aligned and not self.in_flight
                    and "确认购买" not in scene.cards):
                self.last_scene = self.bind(scene, self.current())
            else:
                packet = feed.read()
                if packet and not packet.get("waiting") and identity(packet) == self.session:
                    scene = project_gear(scene, packet)
                self.last_scene = scene
            return self.last_scene

        def _equipment_receipt(self, op, target, before, label):
            try:
                r = self.current(before["version"])
            except Pause as exc:
                stop(f"{label}未确认，不会重复操作。{exc}")
            if not confirmed(before, r, op, target):
                stop(f"{label}回执与预期不符，请核对装备栏。不会重复操作。")
            self.stats.event("装备回执", action=label, gold=r["gold"])
            return r

        def settle(self, *args, **kwargs):
            if not self.linked:
                return super().settle(*args, **kwargs)
            receipt = None
            if self.in_flight:
                op, target, before = self.plan
                offer = shelf(before).get(target) if op == "buy" else None
                if op == "gear" or (offer and offer["item"]):
                    label = (f"使用{target[1]['slot']}号格「{target[1]['name']}」" if op == "gear"
                             else f"购买「{offer['name']}」")
                    receipt = self._equipment_receipt(op, target, before, label)
                    # Receipt proves the inventory change. Before any new input, wait
                    # for a usable shop/choice and matching bench, not pixel deltas.
                    kwargs["expect"] = lambda a: self._matches_layout(a, receipt)
            try:
                scene = super().settle(*args, **kwargs)
                if self.in_flight:
                    op, target, before = self.plan
                    r = self.current(before["version"])
                    if receipt and r != receipt:
                        stop("等待画面期间装备或商店又发生了变化。")
                    if not confirmed(before, r, op, target):
                        stop("交易回执与预期不符，已暂停，请核对商店和备战席。")
                else:
                    r = self.current()
                scene = self.bind(scene, r, initial=not self.baseline)
            except Pause as exc:
                if self.in_flight:
                    self._saw_motion = True  # suppress the original no-motion retry
                    if receipt:
                        detail = "商店或备战席画面尚未稳定" if "换卡并停稳" in str(exc) else str(exc)
                        stop(f"{label}已确认，余额 {receipt['gold']} 金。{detail}，不会重复操作。")
                    stop(str(exc))
                raise
            if receipt:
                self.log(f"监听 · {label}已确认，余额 {r['gold']} 金。")
            self.baseline = r
            self.in_flight = False
            self.last_settled = self.last_scene = scene
            return scene

        def prepare(self, scene, op, target=None):
            if self.in_flight:
                stop("上次操作尚未确认。")
            r = self.current()
            if (not self.baseline or roster(r) != roster(self.baseline) or shelf(r) != shelf(self.baseline)
                    or r.get("items") != self.baseline.get("items")):
                stop("商店、装备或持牌已变化，请核对后再启动。")
            check = self.bind(scene, r)
            if scene.cards != check.cards or scene.money != check.money:
                stop("商店名称或余额发生变化，已暂停。")
            if op == "sell":
                name, source = self.book.pending[target]
                u = next((u for u in r["units"] if u["slot"] == target), None)
                if not u or u["name"] != name or u["elite"] != (source == "待卖精锐"):
                    stop(f"{target} 号格与待卖「{name}」的姓名或星级不符，未卖出。")
                if self.pending_ids.get(target, u["id"]) != u["id"]:
                    stop(f"{target} 号格的待卖干员已换位，请重新盘点。")
                self.sale_unit = u
                self.alias_logged = self.clicked_sale = False
                target = u["id"]
                self.last_selection = None
            self.plan = (op, target, r)

        def arm(self):
            if self.in_flight or not self.plan or self.current()["version"] != self.plan[2]["version"]:
                stop("输入前商店状态已变化，已取消操作。")
            self.w.check()
            self.in_flight = True

        def discover(self, kind, slot, allowed, s, *, allow_disabled=False):
            # Only skip a click during startup inventory. Other calls may depend
            # on the selected panel remaining open for a subsequent action.
            if self.linked and getattr(self, "checking_bench", False) and kind == "bench":
                self.book.permit(slot)
                r = self.current()
                unit = next((u for u in r["units"] if u["slot"] == slot), None)
                if (r["version"] != self.baseline["version"] or not unit or unit["name"] not in allowed
                        or slot in r.get("blocked", ()) or s.bench[slot-1] != 1):
                    stop(f"{slot} 号格未同步，请重新盘点。")
                self._last_detail_elite = unit["elite"]
                self.last_selection = None
                return unit["name"]
            return super().discover(kind, slot, allowed, s, allow_disabled=allow_disabled)

        def _reconcile_startup(self, s, *, is_heal=False):
            if not self.linked:
                return super()._reconcile_startup(s, is_heal=is_heal)
            r = self.current()
            slots = {u["slot"]: u for u in r["units"] if u["slot"]}
            if not self.baseline or r["version"] != self.baseline["version"]:
                stop("持牌已变化，请重新盘点。")
            for slot, name in list(self.book.held.items()):
                u = slots.get(slot)
                if u and (u["elite"] or name != u["name"]):
                    self.book.held.pop(slot)
            self.checking_bench = True
            try:
                return super()._reconcile_startup(s, is_heal=is_heal)
            finally:
                self.checking_bench = False

        def _trigger_refresh(self, hold_ms=None):
            if self.linked:
                self.arm()
            return super()._trigger_refresh(hold_ms)

        def _sync_bar(self, s):
            if not hasattr(s, "hub_bar"):
                return
            for i in range(5):
                item = s.hub_bar.get(i)
                self.gear_names[i] = item["name"] if item else ""
                self.gear_elites[i] = bool(item and item["elite"])

        def show(self, scene):
            self._sync_bar(scene)
            return super().show(scene)

        def equipment(self, s):
            if self.linked:
                r = self.current()
                if not self.baseline or r["version"] != self.baseline["version"]:
                    stop("装备整理前商店已变化，请重新盘点。")
                if "items" not in r:
                    stop("当前监听版本不支持装备同步，请退出并重新打开卫戍终端。")
                if r["items"] is None:
                    stop("装备栏未完整同步，请等待本局商店更新。")
                self._sync_bar(s)
            return super().equipment(s)

        def _drag_gear_to_bench(self, s, gear_idx, target_slot, **kwargs):
            if not self.linked:
                return super()._drag_gear_to_bench(s, gear_idx, target_slot, **kwargs)
            from app.rules import BEACON_GEAR, COIN_GEAR, MIMIC_GEAR
            kind = kwargs["wait_key"]
            name = {"coin_wait": COIN_GEAR, "mimic_wait": MIMIC_GEAR,
                    "beacon_wait": BEACON_GEAR, "store_wait": self.gear_names[gear_idx]}[kind]
            r = self.current()
            item = bar(r).get(gear_idx)
            unit = next((u for u in r["units"] if u["slot"] == target_slot), None)
            if (not item or item["name"] != name or not unit or not self.baseline
                    or r["version"] != self.baseline["version"]):
                stop(f"未确认装备 {gear_idx+1} 号格的「{name}」或目标干员，未拖动。")
            if kind == "store_wait" and sum(x["holder"] == unit["id"] for x in r["items"]) >= 2:
                self.book.mark_holder_full(target_slot)
                stop(f"{target_slot} 号装备仓已满，未拖动。请重新盘点。")
            plan = (kind, item, unit["id"])
            return self.perform(super()._drag_gear_to_bench, s, "gear", plan, gear_idx, target_slot, **kwargs)

        def perform(self, fn, scene, op, target, *args, **kwargs):
            if not self.linked:
                return fn(scene, *args, **kwargs)
            self.prepare(scene, op, target)
            try:
                result = fn(scene, *args, **kwargs)
                if self.in_flight:
                    stop("未完成回执核对，已暂停。")
                self.pending_ids = {k: uid for k, uid in self.pending_ids.items() if k in self.book.pending}
                for u in self.baseline["units"]:
                    if u["slot"] in self.book.pending:
                        self.pending_ids.setdefault(u["slot"], u["id"])
                return result
            except Pause as exc:
                if self.in_flight:
                    stop(str(exc))
                raise
            finally:
                self.plan = None

        def run(self, mode="start", *, until=None):
            self.continuous = mode == "start"
            self.deadline = until
            try:
                return super().run(mode, until=until)
            finally:
                self.continuous = False
                self.deadline = None

        def _can_skip_row(self, before, after, keep):
            # Only the shelf may change. Anything relevant to the ledger, gear,
            # strategy or a quick-mode stop must go through the normal decision path.
            if (not self.continuous and keep is None) or self.book.pending or self.deferred_gifts:
                return False
            if self.cfg["limit"] and self.stats.attempts >= self.cfg["limit"]:
                return False
            if any(before.get(k) != after.get(k) for k in ("gold", "gear", "items", "blocked")):
                return False
            if after.get("gear") is None or after.get("blocked"):
                return False
            watched = set(self._active_scan_targets())
            watched.update(keep or ())
            watched.update(n for n, count in self.cfg["keep"].items() if count)
            if self.book.vision_warmup_active:
                watched.update(("黍", "逻各斯"))
            return not any(o["name"] in watched for o in after["offers"])

        def _next_free_frame(self, old, started, receipt):
            # Schedule the first probe from observed input -> UI latency. The
            # receipt wait counts towards this interval. Never reuse pre-D FREE.
            if self.response_time is not None:
                lead = min(.18, .75 * self.response_time) - (self.clock() - started)
                if lead > 0:
                    self.wait(lead)
            cards = shelf(receipt)
            visible = tuple(cards.get(i, {}).get("name", "") for i in range(6))
            end = self.clock() + .45
            while self.clock() < end:
                t = self.clock()
                live = self.read(fast=True)
                if self.current()["version"] != receipt["version"]:
                    stop("商店在刷新后再次变化，已暂停。")
                if ("确认购买" in live.cards or live.kind == "choice" or live.pending or -1 in live.gear
                        or self._work_bench(live) != self._work_bench(old) or live.gear != old.gear):
                    return None
                if live.kind == "shop" and live.enabled and self.v.changed(old, live):
                    # Reject frozen frames and the outgoing row. A rising row
                    # can authorize another FREE refresh, never a purchase.
                    if (self.v.rising(live) or self._full_refresh_landed(old, live)
                            or (live.aligned and live.cards == visible)):
                        if not self._free_ok(live):
                            return None
                        elapsed = self.clock() - started
                        self.response_time = (elapsed if self.response_time is None
                                              else .7 * self.response_time + .3 * elapsed)
                        return live
                    if live.aligned:
                        return None
                self.tick(t)
            return None

        def _receipt_refresh(self, s, keep):
            if self.active_refresh or (self.cfg["limit"] and self.stats.attempts >= self.cfg["limit"]):
                stop("上一轮刷新未结束或已达刷新上限。")
            if not self.normal(s) or not self._free_ok(s) or s.pending:
                stop("未确认免费刷新或商店状态，已暂停。")
            live = self.read(fast=True)
            if not (self.same(s, live) and self._free_ok(live) and not live.pending
                    and "确认购买" not in live.cards and live.gear == s.gear):
                stop("刷新前画面或 FREE 标记已变，未刷新。")
            self.allow_empty = False
            self.last_settled = None
            self.active_refresh = True
            while True:
                if self.deadline is not None and self.clock() >= self.deadline:
                    stop("已达到本次运行时限。")
                before = self.plan[2]
                self._pending_refresh_old = live
                started = self.clock()
                self._trigger_refresh()
                self.last_d_at = self.clock()
                self.stats.send_d()
                r = self.current(before["version"])
                cards = shelf(r)
                if (not confirmed(before, r, "refresh", None) or is_choice(cards)
                        or len(cards) < max(4, len(before["offers"]))
                        or any(o["name"] not in (self.equip_names if o["item"] else self.names)
                               for o in cards.values())):
                    stop("刷新回执与预期不符，已暂停，不会补按。")
                self.stats.event("刷新回执", elapsed_ms=round((self.clock()-started)*1000, 1))
                next_frame = None
                if self._can_skip_row(before, r, keep):
                    self.notify(cards=[cards.get(i, {}).get("name", "") for i in range(6)])
                    next_frame = self._next_free_frame(live, started, r)
                if next_frame is None:
                    # Never give the decision engine an animation frame. Preserve
                    # the upstream two-frame check and the separate slot OCR.
                    active = tuple(i in cards for i in range(6))
                    result = self.settle(expect=lambda a: self.normal(a) and self.occupied(a) == active
                                         and self.v.changed(live, a) and self._work_bench(a) == self._work_bench(s))
                    self.stats.settled()
                    self.active_refresh = False
                    self._pending_refresh_old = None
                    self._made_progress = True
                    return result
                # Do not call Metrics.settled(): this row never needed to land.
                metrics = self.stats
                stamp = metrics.event("监听连续刷新", since_d=round(metrics.now()-metrics.pending_d, 3))
                metrics.refresh.append(stamp)
                if metrics.last_d is not None:
                    metrics.gaps.append(metrics.pending_d - metrics.last_d)
                metrics.last_d, metrics.pending_d = metrics.pending_d, None
                self.baseline = r
                self.in_flight = False
                self.plan = ("refresh", None, r)
                live = next_frame

        def refresh(self, s, *, keep=None):
            if not self.fast_refresh:
                return self.perform(super().refresh, s, "refresh", None)
            try:
                return self.perform(self._receipt_refresh, s, "refresh", None, keep)
            except Pause as exc:
                # A missed or ambiguous D must never enter the upstream retry path.
                stop(str(exc))

        def buy(self, s, i):
            return self.perform(super().buy, s, "buy", i, i)

        def _purchase_gear_card(self, s, slot, *args, **kwargs):
            if self.linked and (not self.baseline or self.baseline.get("items") is None):
                stop("装备栏未完整同步，未购买装备。")
            return self.perform(super()._purchase_gear_card, s, "buy", slot, slot, *args, **kwargs)

        def sale(self, s, slot):
            return self.perform(super().sale, s, "sell", slot, slot)

    return LinkedController
