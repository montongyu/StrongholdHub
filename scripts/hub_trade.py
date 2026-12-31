"""Read-only live shop bridge for the pinned assistant. No game transport or input driver."""
from copy import copy
from dataclasses import replace
import time


class TradeFeed:
    def __init__(self):
        self.latest = (0, None)
        self.ready = (0, None, 0)

    def receive(self, message):
        # Include time queued in the pipe, e.g. when Windows suspends a child.
        age = time.time() - message["sent"] / 1000
        self.latest = (time.monotonic() - age, message["trade"]) if age >= -0.2 else (0, None)
        stamp, previous, revision = self.ready
        signal = message.get("ready")
        # A lost heartbeat or a transient change during OCR invalidates a retry,
        # even if the stream is back to idle by the time recognition finishes.
        if signal != previous or self.latest[0] - stamp >= .85:
            revision += 1
        self.ready = (self.latest[0], signal, revision)

    def read_ready(self):
        stamp, value, revision = self.ready
        return dict(value, revision=revision) if value and time.monotonic() - stamp < .85 else None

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


def free_refresh(r):
    remaining = r.get("freeRefreshes")
    return type(remaining) is int and 0 < remaining <= 255 and not is_choice(shelf(r))


def project_shop(scene, r):
    free = float(scene.kind == "shop" and scene.enabled and free_refresh(r))
    slots = {u["slot"] for u in r["units"] if u["slot"]}
    bench = tuple(-1 if i in r.get("blocked", ()) else int(i in slots) for i in range(1, 11))
    if r.get("gear") is None:
        return replace(scene, free=free, bench=bench)
    names = tuple(r["gear"])
    projected = replace(scene, free=free, bench=bench, gear=tuple(int(bool(n)) for n in names), equipment=names)
    projected.hub_bar = bar(r)
    return projected


def acquired(before, after, name):
    # Two copies can fuse in the same slot, or consume one copy on a holder.
    def quantity(r):
        return sum(2 if item["elite"] else 1 for item in r["items"] if item["name"] == name)
    return (before.get("items") is not None and after.get("items") is not None
            and quantity(after) > quantity(before)
            and any(it["name"] == name and bar(before).get(i) != it for i, it in bar(after).items()))


def remaining_after_use(before, after, used):
    # A gap may propagate left through a contiguous run, then a queued
    # item may fill it. Never infer identity from equal icon/name counts.
    old = {it["id"]: it for it in before["items"] if it["id"] != used["id"]}
    remaining = {it["id"]: it for it in after["items"] if it["id"] != used["id"]}
    if len(old) + 1 != len(before["items"]) or old.keys() != remaining.keys():
        return False
    gap = used["slot"]
    for it in sorted(old.values(), key=lambda x: -x["slot"]):
        now = remaining[it["id"]]
        if now == it:
            continue
        if it.get("queued") and 1 <= now["slot"] <= 5 and dict(now, queued=True, slot=0) == it:
            continue
        if not it["slot"] or it["slot"] != gap - 1 or now != dict(it, slot=gap):
            return False
        gap -= 1
    return True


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
    if (len(remaining) != len(after["items"])
            or len(bar(after)) != sum(bool(it["slot"]) for it in after["items"])):
        return False
    if kind == "store_wait":
        return (old == new and shelf(before) == shelf(after) and remaining_after_use(before, after, item)
                and remaining.get(item["id"]) == dict(item, holder=target, slot=0))
    if item["id"] in remaining:
        return False
    if kind == "coin_wait":
        return (old == new and shelf(before) == shelf(after)
                and after["gold"] == before["gold"] + (2 if item["elite"] else 1)
                and remaining_after_use(before, after, item))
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
        required = offer.get("merge", 3)
        return (required in (2, 3) and len(gone) == required - 1
                and all(not old[k]["elite"] and old[k]["name"] == unit["name"] for k in gone))
    return not gone


def is_choice(cards):
    return set(cards) in ({3, 4, 5}, {4, 5}) and all(o["price"] == 0 for o in cards.values())


def narrow_detail(image, known):
    """Independently re-read a short name. No substitution based on the expected operator."""
    if not hasattr(image, "shape"):
        return ""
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
                                                stable=True, money=r["gold"],
                                                free=free_refresh(r) if r.get("freeRefreshes") is not None else None,
                                                empty=empty,
                                                gear=[str(i) for i, n in enumerate(gear, 1) if n],
                                                uncertain=bool(r.get("blocked")) or r.get("gear") is None))
    queued = [it["name"] for it in r.get("items") or () if it.get("queued")]
    if queued:
        message["log"] += " 暂存装备：" + "、".join(queued) + "。"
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
            # Give Unity time to pick up and drop the item even when a card
            # animation stalls a frame. This does not slow down D or purchases.
            if getattr(self.wrapped, "fast_input", False):
                self.wrapped.fast_input = False
                try:
                    return self.wrapped.drag(*args, **kwargs)
                finally:
                    self.wrapped.fast_input = True
        else:
            self.ctl.current()
        return self.wrapped.drag(*args, **kwargs)


class CheckedVision(Proxy):
    def detail_is_elite(self, image):
        ctl = self.ctl
        if ctl.plan and ctl.plan[0] == "sell" and ctl.clicked_sale and not ctl.in_flight:
            before = ctl.plan[2]
            unit = ctl.sale_unit
            # Name verifies the local selection. If all units of that name
            # have the same grade, the receipt already determines the grade.
            if all(u["elite"] == unit["elite"] for u in before["units"] if u["name"] == unit["name"]):
                return unit["elite"]
        probe = getattr(self.wrapped, "detail_is_elite", None)
        return probe(image) if probe else None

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
        if (seen not in ctl.names and seen not in ctl.equip_names and ctl.plan
                and ctl.plan[0] == "sell" and not ctl.in_flight):
            # A pre-existing panel must be dismissed, never treated as the new selection.
            if not ctl.clicked_sale or (not seen and len(ctl.sale_unit["name"]) != 1):
                return seen
            ctl.last_image = image
            unit = ctl.sale_unit
            if ctl.current()["version"] != ctl.plan[2]["version"]:
                from app.rules import Pause
                raise Pause("卖出复核期间持牌已变化，未按卖出键。", fatal=True)
            short = narrow_detail(image, ctl.names)
            if short:
                return short
            # Restricted alias for this single glyph after matching slot and grade.
            if (seen == "铜" and unit["name"] == "锏" and self.wrapped.shop_collapsed(image)
                    and self.detail_is_elite(image) is unit["elite"]):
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

        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            if self.mode != "实机":
                return
            initial = feed.read()
            if initial and initial.get("waiting"):
                stop("装备正在补位，请稍后再启动。" if initial.get("reason") == "refill"
                     else "上一笔交易仍在等待回执，请稍后再启动。")
            if not initial:
                if mode == "fast":
                    stop("高速模式需要本局商店同步。请切回自己的休整商店，等待监听更新后再启动。")
                (report or self.log)("本次使用兼容识别 · 未收到完整商店数据")
                return
            self.linked = True
            self.fast_refresh = mode == "fast"
            self.session = identity(initial)
            self.pending_ids = {}
            self.w = CheckedWindow(self.w, self)
            # The service reuses Vision across tasks. Only this linked controller
            # bypasses the badge templates/OCR. The projected receipt supplies FREE.
            if hasattr(self.v, "_free"):
                self.v = copy(self.v)
                self.v._free = lambda *a, **kw: 0.0
            self.v = CheckedVision(self.v, self)
            self.cfg["skip_free_check"] = False
            (report or self.log)("监听已同步 · 买卖、刷新与装备使用将核对服务器回执")

        def current(self, previous=None, *, action=None):
            start = self.clock()
            end = start + 1.5
            requested = False
            refilling = False
            while True:
                value = feed.read()
                if value is None and refilling:
                    stop("已收到回执，但装备补位未确认，请重新盘点。不会重复操作。")
                if value is None:
                    stop("商店监听中断，已暂停。请核对最近一次操作。")
                if value.get("waiting"):
                    requested = True
                    refilling = value.get("reason") == "refill"
                    end = start + 2.5
                else:
                    if identity(value) != self.session:
                        stop("对局、回合或视角已变化，请重新启动倒转。")
                    if previous is None or value["version"] > previous:
                        return value
                if self.clock() >= end:
                    if refilling:
                        stop("已收到回执，但装备补位未确认，请重新盘点。不会重复操作。")
                    if action:
                        state = "已收到请求，未收到服务器回执" if requested else "未监听到操作请求"
                        if self.plan and self.plan[0] == "gear" and not requested:
                            stop(f"{action}：未见使用请求，最后同步时装备仍在原格。请核对拖动落点。")
                        stop(f"{action}：{state}，已暂停，不会重复操作。")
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
            return project_shop(scene, r)

        def scan(self, image, fast=False, full=False, *, force_free=False):
            # Keep geometry, animation and confirmation overlay probes.
            if not self.linked:
                return super().scan(image, fast, full, force_free=force_free)
            if force_free:
                stop("刷新结果未确认，已取消补按，请核对商店。")
            scene = super().scan(image, True, full)
            if (not fast and self.baseline and scene.aligned and not self.in_flight
                    and "确认购买" not in scene.cards):
                self.last_scene = self.bind(scene, self.current())
            else:
                packet = feed.read()
                if packet and not packet.get("waiting") and identity(packet) == self.session:
                    scene = project_shop(scene, packet)
                self.last_scene = scene
            return self.last_scene

        def _await_layout(self, receipt, label, timeout):
            # A transaction is already final. Only wait for the game to expose
            # the corresponding shop or choice before allowing the next input.
            end = self.clock() + timeout
            while self.clock() < end:
                t = self.clock()
                scene = self.read(fast=True)
                if self.current()["version"] != receipt["version"]:
                    stop(f"{label}已确认，商店又发生变化，请重新盘点。")
                if self._matches_layout(scene, receipt):
                    return self.bind(scene, receipt)
                self.tick(t, .025)
            stop(f"{label}已确认，余额 {receipt['gold']} 金。未回到可操作的商店，未重复操作。")

        def _finish_trade(self, timeout):
            op, target, before = self.plan
            if op == "gear":
                label = f"使用{target[1]['slot']}号格「{target[1]['name']}」"
            elif op == "buy":
                label = f"购买「{shelf(before)[target]['name']}」"
            else:
                label = f"卖出「{self.sale_unit['name']}」"
            r = self.current(before["version"], action=label)
            if not confirmed(before, r, op, target):
                stop(f"{label}回执与预期不符，请核对商店和持牌。不会重复操作。")
            if op == "gear" or (op == "buy" and shelf(before)[target]["item"]):
                self.stats.event("装备回执", action=label, gold=r["gold"])
                self.log(f"监听 · {label}已确认，余额 {r['gold']} 金。")
            if op == "gear" and target[0] in ("coin_wait", "store_wait"):
                # Shelf and roster cannot change in these verified receipts.
                scene = project_shop(replace(self.gear_scene, money=r["gold"]), r)
                self.last_settled = None
            else:
                scene = self._await_layout(r, label, timeout)
                self.last_settled = scene
                self.last_settled_at = self.clock()
            self.baseline = r
            if op in ("gear", "buy"):
                # Inventory updates can precede the Unity drop animation.
                # Protect only the next drag, without delaying refreshes/sales.
                self.next_drag_at = self.clock() + (.36 if op == "gear" else .18)
            self.in_flight = False
            self.last_scene = scene
            if op == "gear":
                self._verified_removal = (scene, target[1]["slot"] - 1)
            return scene

        def settle(self, *args, **kwargs):
            if not self.linked:
                return super().settle(*args, **kwargs)
            if self.in_flight and self.plan[0] != "refresh":
                return self._finish_trade(kwargs.get("timeout", 1.8))
            try:
                scene = super().settle(*args, **kwargs)
                if self.in_flight:
                    op, target, before = self.plan
                    r = self.current(before["version"])
                    if not confirmed(before, r, op, target):
                        stop("刷新回执与预期不符，已暂停。")
                else:
                    r = self.current()
                scene = self.bind(scene, r, initial=not self.baseline)
            except Pause as exc:
                if self.in_flight:
                    self._saw_motion = True
                    stop(str(exc))
                raise
            self.baseline = r
            self.in_flight = False
            self.last_settled = self.last_scene = scene
            return scene

        def prepare(self, scene, op, target=None):
            if self.in_flight:
                stop("上次操作尚未确认。")
            r = self.current()
            if op == "refresh" and not free_refresh(r):
                stop("免费刷新次数已用完，已停止。" if r.get("freeRefreshes") == 0
                     else "监听未确认免费刷新次数，未刷新。")
            if (not self.baseline or r["version"] != self.baseline["version"]
                    or roster(r) != roster(self.baseline) or shelf(r) != shelf(self.baseline)
                    or r.get("blocked") != self.baseline.get("blocked")
                    or r.get("items") != self.baseline.get("items")):
                stop("商店、装备或持牌已变化，请核对后再启动。")
            check = self.bind(scene, r)
            if scene.cards != check.cards or scene.money != check.money:
                stop("商店名称或余额发生变化，已暂停。")
            if op == "sell":
                name, source = self.book.pending[target]
                u = next((u for u in r["units"] if u["slot"] == target), None)
                if (not u or target in r.get("blocked", ()) or u["name"] != name
                        or u["elite"] != (source == "待卖精锐")):
                    stop(f"{target} 号格与待卖「{name}」的姓名或星级不符，未卖出。")
                if self.pending_ids.get(target, u["id"]) != u["id"]:
                    stop(f"{target} 号格的待卖干员已换位，请重新盘点。")
                self.sale_unit = u
                self.alias_logged = self.clicked_sale = False
                target = u["id"]
                self.last_selection = None
            self.plan = (op, target, r)

        def arm(self):
            r = self.current()
            if self.in_flight or not self.plan or r["version"] != self.plan[2]["version"]:
                stop("输入前商店状态已变化，已取消操作。")
            if self.plan[0] == "refresh" and not free_refresh(r):
                stop("监听未确认下一次免费刷新，未发送刷新。")
            self.w.check()
            self.in_flight = True

        def discover(self, kind, slot, allowed, s, *, allow_disabled=False):
            # A purchase can land in a different free slot than predicted.
            # Its entity and actual position were confirmed in 354.
            if (self.linked and kind == "bench" and
                    (getattr(self, "checking_bench", False) or
                     (self.plan and self.plan[0] == "buy" and not self.in_flight))):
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
                result = super()._reconcile_startup(s, is_heal=is_heal)
                self._track_pending()
                return result
            finally:
                self.checking_bench = False

        def _track_pending(self):
            pending = {}
            for unit in self.baseline["units"]:
                slot, uid = unit["slot"], unit["id"]
                if slot in self.book.pending:
                    if self.pending_ids.get(slot, uid) != uid:
                        stop(f"{slot} 号格待卖干员已被替换，请重新盘点。")
                    pending[slot] = uid
            if pending.keys() != self.book.pending.keys():
                stop("待卖干员与备战席不同步，请重新盘点。")
            self.pending_ids = pending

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

        def _gear_removed(self, before, result, slot):
            verified = getattr(self, "_verified_removal", None)
            if verified and verified[0] is result and verified[1] == slot and hasattr(result, "hub_bar"):
                self._verified_removal = None
                self._sync_bar(result)
                self.last_gear_scene = result
                self._pending_gear_removal = None
                self._gear_dirty = True
                return
            return super()._gear_removed(before, result, slot)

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
            self._sync_bar(s)
            kind = kwargs["wait_key"]
            name = {"coin_wait": COIN_GEAR, "mimic_wait": MIMIC_GEAR,
                    "beacon_wait": BEACON_GEAR, "store_wait": self.gear_names[gear_idx]}[kind]
            wait = getattr(self, "next_drag_at", 0) - self.clock()
            if wait > 0:
                self.wait(wait)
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
            self.gear_scene = s
            return self.perform(super()._drag_gear_to_bench, s, "gear", plan, gear_idx, target_slot, **kwargs)

        def perform(self, fn, scene, op, target, *args, **kwargs):
            if not self.linked:
                return fn(scene, *args, **kwargs)
            self.prepare(scene, op, target)
            try:
                result = fn(scene, *args, **kwargs)
                if self.in_flight:
                    stop("未完成回执核对，已暂停。")
                self._track_pending()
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
            if (not free_refresh(after) or (not self.continuous and keep is None)
                    or self.book.pending or self.deferred_gifts):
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

        def _receipt_refresh(self, s, keep):
            if self.active_refresh or (self.cfg["limit"] and self.stats.attempts >= self.cfg["limit"]):
                stop("上一轮刷新未结束或已达刷新上限。")
            if not self.normal(s) or s.pending:
                stop("未确认普通商店状态，已暂停。")
            live = self.read(fast=True)
            if not (self.same(s, live) and live.enabled and not live.pending
                    and "确认购买" not in live.cards and live.gear == s.gear):
                stop("刷新前商店状态已变，未刷新。")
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
                if not self._can_skip_row(before, r, keep):
                    # Never give the decision engine an animation frame.
                    active = tuple(i in cards for i in range(6))
                    visible = tuple(cards.get(i, {}).get("name", "") for i in range(6))
                    # After a burst the last visible row can be one or more
                    # receipts behind. Reject any known stale card from cache.
                    result = self.settle(expect=lambda a: self.normal(a) and self.occupied(a) == active
                                         and all(not n or n == visible[i] for i, n in enumerate(a.cards))
                                         and self.v.changed(live, a) and self._work_bench(a) == self._work_bench(s))
                    self.stats.settled()
                    self.active_refresh = False
                    self._pending_refresh_old = None
                    self._made_progress = True
                    return result
                self.notify(cards=[cards.get(i, {}).get("name", "") for i in range(6)])
                # No screen read between free key presses. A mouse click still
                # needs a current visible button because an overlay can intercept it.
                if self._use_click_refresh():
                    check = self.read(fast=True)
                    if (check.kind != "shop" or not check.enabled or "确认购买" in check.cards
                            or check.pending):
                        stop("刷新按钮不可用，未再次点击。")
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

        def refresh(self, s, *, keep=None):
            if not self.fast_refresh:
                return self.perform(super().refresh, s, "refresh", None)
            try:
                return self.perform(self._receipt_refresh, s, "refresh", None, keep)
            except Pause as exc:
                # A missed or ambiguous D must never enter the upstream retry path.
                stop(str(exc))

        def buy(self, s, i):
            if self.linked and self.baseline:
                offer = shelf(self.baseline).get(i)
                if offer and not offer["item"]:
                    limit = offer.get("merge", 3)
                    held = sum(u["name"] == offer["name"] and not u["elite"] for u in self.baseline["units"])
                    # The original Ledger.merge can only reconcile two consumed entities.
                    if limit != 3 and (limit != 2 or held >= 1):
                        stop(f"「{offer['name']}」将特殊合成，请手动确认，未购买。")
            return self.perform(super().buy, s, "buy", i, i)

        def verify_card(self, s, i):
            if not self.linked:
                return super().verify_card(s, i)
            r = self.current()
            offer = shelf(r).get(i)
            if (not self.plan or self.plan[:2] != ("buy", i) or r["version"] != self.plan[2]["version"]
                    or not offer or offer["name"] != s.cards[i] or offer["price"] != s.prices[i]
                    or offer["price"] > r["gold"]):
                stop("购买前商品或余额已变化，未点击。")
            live = self.read(fast=True)
            # An in-flight animation can still be showing the previous row.
            # Use geometry and cache conflicts only; never OCR the price/name.
            if (not self._matches_layout(live, r) or live.enabled != s.enabled
                    or (s.kind == "shop" and (not live.enabled or not self.same(s, live)))
                    or (live.cards[i] and live.cards[i] != offer["name"])):
                stop("商品位置尚未就绪，未点击。")
            self.before = self.last_image
            return True

        def _purchase_gear_card(self, s, slot, expected_name, **kwargs):
            if not self.linked:
                return super()._purchase_gear_card(s, slot, expected_name, **kwargs)
            return self.perform(self._buy_item, s, "buy", slot, slot, expected_name, kwargs.get("timeout", 2.2))

        def _buy_item(self, s, slot, expected, timeout):
            r = self.plan[2]
            if r.get("items") is None or not r.get("gear") or all(r["gear"]):
                stop("装备栏未完整同步，未购买装备。")
            if not shelf(r)[slot]["item"] or s.cards[slot] != expected:
                stop("监听装备与计划不符，未购买。")
            self.verify_card(s, slot)
            self.review = True
            self.w.click(*self.g.point(self.size, "card", slot), count=2)
            if hasattr(self.w, "park"):
                self.w.park()
            self.last_selection = None
            return self._finish_trade(timeout), None

        def _receipt_sale(self, s, slot):
            # Selection is local: 325 only appears AFTER pressing X.
            self.book.permit(slot)
            self.book.assert_valid(s)
            name, source = self.book.pending[slot]
            if self._is_keep_operator(name):
                stop(f"「{name}」是保留目标，未卖出。")
            if self.v.shop_collapsed(self.grab(True)):
                self._dismiss_confirm()
                end = self.clock() + .35
                while self.v.shop_collapsed(self.grab(True)):
                    if self.clock() >= end:
                        stop("旧详情未关闭，未按卖出键。")
                    self.wait(.02)
            live = self.read(fast=True)
            if (not self.shop_settled(live)
                    or live.bench[slot-1] != 1 or live.pending
                    or self._work_bench(live) != self._work_bench(s)):
                stop(f"未确认可卖出「{name}」，未按卖出键。")
            self.review = True
            self.before = self.last_image
            self.w.click(*self._pt("bench", slot - 1))
            self.wait(self._tm["sale_pre_wait"])
            until = self.clock() + .85
            short_target = any(name != other and name in other for other in self.names)
            previous = ""
            same_since = None
            while True:
                pic = self.grab(True)
                seen = self.v.detail(pic) if self.v.shop_collapsed(pic) else ""
                if seen == name and self.v.detail_is_elite(pic) is self.sale_unit["elite"]:
                    if same_since is None:
                        same_since = self.clock()
                    if not short_target or self.clock() - same_since >= .20:
                        break
                else:
                    same_since = None
                    if seen and previous == seen and seen in self.names and seen not in name:
                        stop(f"{slot} 号格详情为「{seen}」，与目标「{name}」不一致，未卖出。")
                previous = seen
                if self.clock() >= until:
                    stop(f"监听已确认 {slot} 号格为「{name}」，未确认选中目标，未卖出。")
                self.wait(.02)
            self._pending_sale = (slot, name, source)
            self.w.key(self._sell_key(), self._tm["key_ms"])
            tx = self.active_trade.get(slot)
            stamp = self.stats.event("X释放", slot=slot, name=name)
            if tx is not None:
                tx["x"] = stamp
            if hasattr(self.w, "park"):
                self.w.park()
            after = self._finish_trade(1.8)
            self._pending_sale = None
            self.last_selection = None
            del self.book.pending[slot]
            self.active_trade.pop(slot, None)
            stamp = self.stats.event("确认卖出", slot=slot, name=name)
            self._record_sale_progress(name, source)
            if tx is not None:
                tx["sold"] = stamp
                tx["done"] = self.stats.event("倒转完成", name=name)
            self.review = False
            self._gear_dirty = self._made_progress = True
            self.log(f"监听 · 已卖出「{name}」，原在 {slot} 号格。")
            self.show(after)
            return after

        def sale(self, s, slot):
            if (self.linked and slot in self.pending_ids
                    and not s.pending and 0 in s.bench and not self.cfg["collect"]
                    and hasattr(self.v, "shop_collapsed") and hasattr(self.v, "detail_is_elite")):
                return self.perform(self._receipt_sale, s, "sell", slot, slot)
            return self.perform(super().sale, s, "sell", slot, slot)

    return LinkedController
