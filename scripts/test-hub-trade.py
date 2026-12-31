"""In-memory foreground, shop and read-only receipts. No game window or global key hooks."""
import json
import runpy
import sys
import time
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

sys.path[:0] = [str(Path.cwd()), str(Path(__file__).resolve().parent)]
from app.controller import Controller
from app.rules import Pause, STACK, SELL
from app.service import catalog
from app.simulator import ToyShop, VirtualClock, frame
from hub_trade import TradeFeed, linked_controller, confirmed, inventory, gear_confirmed, acquired


if "--receipts" in sys.argv:
    receipts = json.load(sys.stdin)
    seen = set()
    for before, after in receipts:
        action = after["action"]
        op, target = action["op"], action["target"]
        if op == "gear":
            item = next(it for it in before["items"] if it["id"] == action["item"])
            kind = {"盟约之币": "coin_wait", "拟态物质": "mimic_wait",
                    "信标": "beacon_wait"}.get(item["name"], "store_wait")
            target = (kind, item, target)
            seen.add(kind)
        else:
            seen.add(op)
        assert confirmed(before, after, op, target), (action, before["gear"], after["gear"])
    assert {"coin_wait", "mimic_wait", "store_wait", "buy"} <= seen
    print("PASS recorded equipment receipts", len(receipts))


def unit(uid, slot, elite=False):
    return dict(id=uid, slot=slot, name="锏", elite=elite)


def snapshot(scene, version, units=(), **action):
    return dict(version=version, match=12, epoch=2, round=14, seat=1, freeRefreshes=1,
                units=list(units), gold=scene.money, action=action,
                offers=[dict(index=5-i, price=scene.prices[i], name=name, item=False)
                        for i, name in enumerate(scene.cards) if name])


def send(feed, data):
    feed.receive(dict(sent=time.time()*1000, trade=data))


def expect_stop(fn):
    try:
        fn()
    except Pause:
        return
    raise AssertionError("expected a safety stop")


def setup(scene, data, mode="fast"):
    clock = VirtualClock()
    sim = ToyShop(clock, clock.sleep, scene)
    feed = TradeFeed()
    send(feed, data)
    cfg = dict(targets=[dict(name="锏", action=STACK, enabled=True),
                        dict(name="逻各斯", action=SELL, enabled=True)],
               slots=list(range(1, 11)), turbo=False, refresh_mode="key")
    controller = linked_controller(Controller, feed, mode)
    ctl = controller(sim, sim, sim, cfg, operators=catalog("operators"), items=catalog("items"),
                     clock=clock, sleep=clock.sleep)
    return ctl, sim, feed


shop = frame(cards=("逻各斯", "阿米娅", "空弦", "银灰", "卡达", "锏"))
initial = snapshot(shop, 1)
expect_stop(lambda: setup(shop, None))
for mode in ("auto", "fast"):
    for reason in ("request", "refill"):
        expect_stop(lambda: setup(shop, {"waiting": True, "reason": reason}, mode))
assert not setup(shop, None, "auto")[0].linked
assert type(setup(shop, initial, "ocr")[0]) is Controller
for skip_free in (True, False):
    ctl, sim, feed = setup(shop, None, "auto")
    ctl.cfg["skip_free_check"] = skip_free
    def dropped(name, hold):
        sim.trace.append(name)
        sim.s = replace(sim.s, free=0)
    sim.key = dropped
    expect_stop(lambda: ctl.refresh(sim.s))
    assert sim.trace == ["D"], sim.trace
print("PASS auto fallback rechecks FREE after dropped input, no paid retry")
bridge = runpy.run_path(str(Path(__file__).with_name("hub-control.py")))
pair = [dict(unit(i, i), name="逻各斯") for i in (1, 2)]
scene = frame(cards=shop.cards, occupied=(1, 2))
ctl, sim, feed = setup(scene, snapshot(scene, 1, pair))
ctl.book.actions = {"逻各斯": SELL}
try:
    bridge["trade"](ctl, dict(sell=["逻各斯"], keep=[], limit=5, reserve=0), bridge["Guard"]())
    raise AssertionError("quick mode broke a pair")
except bridge["Halt"] as exc:
    assert "三连" in str(exc) and not sim.trace
special = frame(cards=("星极", *shop.cards[1:]), occupied=(2,))
one = snapshot(special, 1, [dict(unit(9, 2),name="星极")])
one["offers"][0]["merge"] = 2
ctl, sim, feed = setup(special, one)
ctl.book.actions = {"星极": SELL}
try:
    bridge["trade"](ctl, dict(sell=["星极"], keep=[], limit=5, reserve=0), bridge["Guard"]())
    raise AssertionError("unexpected special merge")
except bridge["Halt"] as exc:
    assert "特殊合成" in str(exc) and not sim.trace
expect_stop(lambda: ctl.buy(ctl.settle(), 0))
assert not sim.trace
ctl, sim, feed = setup(shop, initial)
s = ctl.settle()
send(feed, None)
expect_stop(lambda: ctl.refresh(s))
assert not sim.trace
for fault in ("lost", "stuck", "wrong", "round", "paid", "valid"):
    ctl, sim, feed = setup(shop, initial)
    s = ctl.settle()
    key = sim.key

    def refresh(*args):
        key(*args)
        if fault == "lost":
            return
        value = snapshot(frame(), 2, op="refresh")
        if fault == "wrong":
            value["action"] = dict(op="sell", target=7)
        if fault == "round":
            value["round"] += 1
        if fault == "paid":
            value["gold"] -= 1
        send(feed, value)

    sim.key = refresh
    sim.drops = fault == "stuck"
    if fault == "valid":
        assert ctl.refresh(s).cards == frame().cards
    else:
        expect_stop(lambda: ctl.refresh(s))
    assert [event[1] for event in sim.trace] == ["D"], sim.trace

ctl, sim, feed = setup(shop, initial)
s = ctl.settle()
sim.s = replace(shop, cards=("确认购买", *shop.cards[1:]))
expect_stop(lambda: ctl.buy(s, 0))
assert not sim.trace
sim.s = shop
sim.read_slot = lambda *a: (_ for _ in ()).throw(AssertionError("unexpected card OCR"))
expect_stop(lambda: ctl.buy(s, 0))  # screen changes but no server confirmation
assert [x[1] for x in sim.trace] == ["click"]

start = frame(cards=shop.cards, occupied=(8, 10))
choice = frame(cards=("", "", "", "锏", "夕", "耀骑士临光"), occupied=(8,), choice=True, token=1, money=43)
reward = frame(cards=(*shop.cards[:5], ""), occupied=(8, 10), token=2, money=43)
sold = frame(cards=reward.cards, occupied=(10,), token=3)
first = snapshot(start, 1, [unit(5, 8), unit(6, 10)])
elite, normal = unit(7, 8, True), unit(8, 10)
second = snapshot(choice, 2, [elite], op="buy", target=5, choice=False)
third = snapshot(reward, 3, [elite, normal], op="buy", target=3, choice=True)
last = snapshot(sold, 4, [normal], op="sell", target=7)
assert not confirmed(third, dict(last, units=[elite]), "sell", 7)
assert not confirmed(second, dict(third, version=5), "buy", 3)
assert not confirmed(first, dict(second, units=[unit(7, 8)]), "buy", 5)

audit = inventory(dict(third, gear=["", "", "", "", "盟约之币"], blocked=[1]), True)
assert audit["audit"]["bench"][0]["state"] == "unknown"
assert audit["audit"]["bench"][7]["tier"] == "elite"
assert audit["audit"]["bench"][9]["tier"] == "normal"
assert audit["equipment"][4] == "盟约之币"
assert "audit" not in inventory(first, False)
ctl, sim, feed = setup(start, first)
ctl._reconcile_startup(ctl.settle())
assert ctl.book.held == {8: "锏", 10: "锏"} and not sim.trace

for fault in ("conflict", "moved", "grade", "unknown", "closed", "alias", "valid"):
    ctl, sim, feed = setup(start, first, "auto")
    ctl.book.held.update({8: "锏", 10: "锏"})
    sim.taken.update(ctl.book.held)

    def buy(window, slot):
        screen, packet = {6: (choice, second), 4: (reward, third)}[slot]
        window.scheduled = (window.clock()+.25, screen)
        send(feed, packet)

    def sell(window, kind, slot):
        assert (kind, slot) == ("bench", 8)
        window.scheduled = (window.clock()+.25, sold)
        send(feed, last)

    sim.on_click, sim.on_sell = buy, sell
    s = ctl.buy(ctl.settle(), 5)
    assert s.kind == "choice" and ctl.book.pending[8] == ("锏", "待卖精锐")
    s = ctl.buy(s, 3)
    assert s.money == 43 and ctl.book.held[10] == "锏"
    sim.shop_collapsed = lambda img: bool(sim.selected) and fault != "closed"
    sim.detail_is_elite = lambda img: fault != "grade"
    sim.detail = lambda img: ("山" if fault == "conflict" else "钧" if fault == "unknown" else "铜") if sim.selected else ""
    if fault == "moved":
        send(feed, dict(third, version=4, units=[unit(7, 10, True), unit(8, 8)]))
    with patch("hub_trade.narrow_detail", return_value="锏" if fault == "valid" else "") as retry:
        if fault in ("valid", "alias"):
            done = ctl.sale(s, 8)
            assert done.bench == sold.bench and retry.call_count == 1
        else:
            expect_stop(lambda: ctl.sale(s, 8))
            if fault == "conflict":
                retry.assert_not_called()
    assert sum(event[1] == "X" for event in sim.trace) == int(fault in ("valid", "alias"))
    assert not sim.problems, sim.problems
print("PASS linked refresh, purchase, triple, same-name reward, elite sale and safety stops")


for fault in ("valid", "narrow", "unreadable", "conflict", "elite", "moved", "wrong-sale", "closed",
              "grade-missing", "grade-misread"):
    scene = frame(occupied=(2,))
    name = "酒神" if fault.startswith("grade-") else "夕"
    reward_unit = dict(unit(1128, 2), name=name)
    units = [reward_unit]
    if fault == "elite":
        units.append(dict(unit(1129, 0, True), name=name))
    original = snapshot(scene, 1, units)
    ctl, sim, feed = setup(scene, original)
    ctl.cfg["collect"] = False
    ctl.book.pending[2] = (name, "三选一")
    ctl.pending_ids[2] = 1128
    reads = []
    def detail(pic):
        reads.append(pic)
        if fault == "conflict":
            return "山"
        if fault == "moved":
            send(feed, dict(original, version=2, units=[dict(reward_unit, slot=3)]))
        return name if len(reads) == 1 and fault not in ("unreadable", "narrow") else ""
    sim.detail = detail
    sim.shop_collapsed = lambda img: bool(sim.selected) and fault != "closed"
    sim.detail_is_elite = lambda img: None if fault == "grade-missing" else fault in ("elite", "grade-misread")
    def sell_dusk(window, kind, slot):
        assert (kind, slot) == ("bench", 2)
        window.s = frame(money=48)
        send(feed, snapshot(window.s, 2, op="sell", target=77 if fault == "wrong-sale" else 1128))
    sim.on_sell = sell_dusk
    with patch("hub_trade.narrow_detail", return_value="夕" if fault == "narrow" else ""):
        if fault in ("valid", "narrow", "grade-missing", "grade-misread"):
            assert ctl.sale(ctl.settle(), 2).money == 48 and len(reads) == 1
            assert not ctl.book.pending and not ctl.pending_ids
        else:
            expect_stop(lambda: ctl.sale(ctl.settle(), 2))
    assert sum(e[1]=="X" for e in sim.trace) == int(fault in ("valid", "narrow", "wrong-sale", "grade-missing", "grade-misread"))
print("PASS Dusk reward: single selection, narrow re-read, grade, stale slot and conflicting receipt")

for name, sequence, ok in (
    ("逻各斯", ["逻", "逻各", "逻各斯"], True),
    ("逻各斯", ["山", "逻各斯"], True),
    ("逻各斯", ["山", "山", "逻各斯"], False),
    ("山", ["山", "山", "远山"], False),
    ("山", ["山"], True),
    ("夕", ["", "", "夕"], True),
):
    scene = frame(occupied=(2,))
    original = snapshot(scene, 1, [dict(unit(1128, 2), name=name)])
    ctl, sim, feed = setup(scene, original)
    ctl.cfg["collect"] = False
    s = ctl.settle()
    if name == "逻各斯":
        ctl._carry_pending = {2: (name, SELL)}
        s = ctl._reconcile_startup(s)
        assert ctl.pending_ids == {2: 1128} and not sim.trace
    else:
        ctl.book.pending[2] = (name, "三选一")
        ctl.pending_ids[2] = 1128
    sim.shop_collapsed = lambda img: bool(sim.selected)
    sim.detail_is_elite = lambda img: False
    frames = iter(sequence)
    sim.detail = lambda img: next(frames, sequence[-1])
    sim.on_sell = sell_dusk
    with patch("hub_trade.narrow_detail", return_value=""):
        if ok:
            assert ctl.sale(s, 2).money == 48
        else:
            expect_stop(lambda: ctl.sale(s, 2))
    assert sum(e[1] == "X" for e in sim.trace) == int(ok)
    assert sum(e[1] == "click" for e in sim.trace) == 1
print("PASS resumed sale, sliding names, transient conflict, ambiguous suffix and repeated wrong name")

for fault in ("old-panel", "replaced", "keep", "blocked"):
    scene = frame(occupied=(2,))
    packet = snapshot(scene, 1, [dict(unit(19, 2), name="夕")])
    ctl, sim, feed = setup(scene, packet)
    ctl.cfg["collect"] = False
    s = ctl.settle()
    ctl.book.pending[2] = ("夕", "三选一")
    ctl.pending_ids[2] = 18 if fault == "replaced" else 19
    ctl._is_keep_operator = lambda n: fault == "keep"
    sim.shop_collapsed = lambda img: True
    sim.detail_is_elite = lambda img: False
    sim.detail = lambda img: "夕"
    sim.dismiss_confirm = lambda: None
    if fault == "blocked":
        send(feed, dict(packet, blocked=[2]))
    expect_stop(lambda: ctl.sale(s, 2))
    assert not sim.trace, (fault, sim.trace)
print("PASS stale same-name panel, replaced ID, reserved operator and blocked slot")


def with_items(packet, *items):
    gear = [""] * 5
    for item in items:
        if item["slot"]:
            gear[item["slot"] - 1] = item["name"]
    return dict(packet, items=list(items), gear=gear)


# Two identical icons, different entities and denominations. The screen keeps
# showing the original balance and cannot identify either equipment slot.
coin = dict(id=982, name="盟约之币", elite=True, slot=5, holder=0)
small = dict(coin, id=983, elite=False, slot=4)
held = unit(77, 6)
blurred = replace(frame(occupied=(6,), money=10), gear=(-1,) * 5)
start_coin = with_items(snapshot(blurred, 8, [held]), small, coin)
paid = with_items(dict(start_coin, version=9, gold=12, action=dict(op="gear", target=77, item=982)), small)
empty = with_items(dict(paid, version=10, gold=13, action=dict(op="gear", target=77, item=983)))
assert inventory(start_coin, True)["equipment"][4] == "精锐·盟约之币"
for fault in ("valid", "auto", "wrong-target", "wrong-item", "lost", "not-sent", "round", "retained", "unchanged",
              "changed", "overlay", "missing"):
    ctl, sim, feed = setup(blurred, start_coin, "auto" if fault == "auto" else "fast")
    ctl.cfg["use_coin_gear"] = True
    sim.fast_input = True
    ctl.book.held[6] = "锏"
    s = ctl.settle()
    assert s.gear == (0, 0, 0, 1, 1) and s.equipment[4] == "盟约之币"

    def drag(window, src, i, dst, slot):
        assert not window.fast_input
        assert (src, dst, slot) == ("gear", "bench_drag", 6)
        reply = paid if i == 5 else empty
        if fault == "not-sent":
            return
        if fault == "lost":
            return send(feed, {"waiting": True})
        if fault == "wrong-target":
            reply = dict(paid, action=dict(paid["action"], target=88))
        if fault == "wrong-item":
            reply = dict(paid, action=dict(paid["action"], item=983))
        if fault == "round":
            reply = dict(paid, round=15)
        if fault == "unchanged":
            reply = dict(paid, gold=10)
        if fault == "retained":
            reply = with_items(paid, coin)
        if fault == "missing":
            reply = dict(paid, items=None, gear=None)
        if fault == "overlay":
            window.s = replace(blurred, aligned=False)
        send(feed, reply)

    sim.on_drag = drag
    if fault == "changed":
        send(feed, with_items(dict(start_coin, version=9), small, dict(coin, id=984)))
    if fault == "overlay":
        assert ctl.equipment(s).money == 12
        assert len(sim.trace) == 1 and not ctl.in_flight
    elif fault in ("valid", "auto"):
        s = ctl.equipment(s)
        assert s.money == 12 and s.gear == (0, 0, 0, 1, 0)
        s = ctl.equipment(s)
        assert s.money == 13 and not any(s.gear) and ctl.equipment(s) is s
        assert [event[3] for event in sim.trace] == [5, 4]
    else:
        try:
            ctl.equipment(s)
            raise AssertionError(fault)
        except Pause as exc:
            assert "换卡" not in str(exc) and "补按 D" not in str(exc)
            if fault == "lost":
                assert "未收到服务器回执" in str(exc)
            if fault == "not-sent":
                assert "未见使用请求" in str(exc)
        assert len(sim.trace) == int(fault != "changed"), sim.trace
    assert sim.fast_input

plain = dict(coin, name="维式重锤", elite=False)
stored = dict(plain, slot=0, holder=77)
store = with_items(start_coin, plain)
stored_reply = with_items(dict(paid, gold=10), stored)
assert gear_confirmed(store, stored_reply, ("store_wait", plain, 77))
assert not gear_confirmed(store, with_items(stored_reply), ("store_wait", plain, 77))
merged = with_items(paid, dict(plain, elite=True))
assert acquired(store, merged, plain["name"]) and acquired(stored_reply, merged, plain["name"])
assert not acquired(store, store, plain["name"])
queued = dict(plain, name="变形同构体", id=1318, slot=0, queued=True)
full = with_items(start_coin, coin, small, queued)
filled = with_items(paid, small, dict(plain, id=1318, name="变形同构体", slot=5))
assert gear_confirmed(full, filled, ("coin_wait", coin, 77))
assert not gear_confirmed(full, with_items(paid, small, plain), ("coin_wait", coin, 77))
assert "暂存装备" in inventory(full, True)["log"]
protected = dict(plain, id=991, slot=3, elite=True)
reserve = dict(queued, queued=True)
promoted = {k: v for k, v in dict(reserve, slot=3).items() if k != "queued"}
before_use = with_items(start_coin, protected, small, reserve)
after_use = with_items(dict(paid, gold=11, action=dict(op="gear", item=983, target=77)),
                       promoted, dict(protected, slot=4))
plan = ("coin_wait", small, 77)
assert gear_confirmed(before_use, after_use, plan)
for wrong in (dict(protected, slot=5), dict(protected, slot=4, elite=False),
              dict(protected, slot=4, id=992), protected):
    assert not gear_confirmed(before_use, with_items(after_use, promoted, wrong), plan)
for fault in ("delayed", "timeout"):
    ctl, sim, feed = setup(blurred, before_use)
    ctl.cfg["use_coin_gear"] = True
    ctl.book.held[6] = "锏"
    scene = ctl.settle()
    def drag_once(window, src, i, dst, slot):
        assert i == 4 and slot == 6
        send(feed, {"waiting": True, "reason": "refill"})
    sim.on_drag = drag_once
    sleep = ctl.sleep
    start_time = ctl.clock()
    def delayed(seconds):
        sleep(seconds)
        if fault == "delayed" and ctl.clock() - start_time > 2:
            send(feed, after_use)
    ctl.sleep = delayed
    if fault == "delayed":
        result = ctl._use_coin_gear(scene, 3, 6, need_restore=False)
        assert result.money == 11 and ctl.gear_names[2:4] == [promoted["name"], protected["name"]]
        assert ctl.gear_elites == [False, False, False, True, False]
    else:
        try:
            ctl._use_coin_gear(scene, 3, 6, need_restore=False)
            raise AssertionError("missing refill not detected")
        except Pause as exc:
            assert "补位" in str(exc), exc
    assert len(sim.trace) == 1
print("PASS delayed refill, right shift, elite preserved, timeout without duplicate drag")


def check_bar_permutations():
    # Enumerate all five-slot occupancies, every possible coin and every
    # contiguous shift length, with/without a separate promotion.
    valid = rejected = 0
    for mask in range(1, 32):
        slots = [k for k in range(1, 6) if mask & (1 << (k - 1))]
        for used in slots:
            for elite in (False, True):
                token = dict(coin, slot=used, elite=elite)
                others = [dict(plain, slot=i, id=3000+i, elite=bool(i % 2)) for i in slots if i != used]
                for refill in (True, False):
                    before = with_items(start_coin, token, *others, *([reserve] if refill else []))
                    plan = ("coin_wait", token, 77)
                    gap = used
                    while True:
                        shifted = [dict(it, slot=it["slot"] + int(gap <= it["slot"] < used)) for it in others]
                        if refill:
                            shifted.append(dict(promoted, slot=gap))
                        result = with_items(dict(paid, gold=11+int(elite)), *reversed(shifted))
                        assert gear_confirmed(before, result, plan), (mask, used, gap)
                        valid += 1
                        for item in shifted:
                            rest = [it for it in shifted if it != item]
                            for bad in (dict(item, id=9999), dict(item, elite=not item["elite"]),
                                        dict(item, holder=77), dict(item, name="拟态物质")):
                                assert not gear_confirmed(before, with_items(result, *rest, bad), plan)
                                rejected += 1
                        if gap - 1 not in slots:
                            break
                        gap -= 1
    print("PASS bar layouts", valid, "valid,", rejected, "conflicting changes rejected")


check_bar_permutations()


for fault in ("valid", "wrong"):
    listing = frame(cards=("维式重锤", *shop.cards[1:]))
    listed = with_items(snapshot(listing, 1))
    listed["offers"][0]["item"] = True
    ctl, sim, feed = setup(listing, listed)
    sim.read_slot = lambda *a: (_ for _ in ()).throw(AssertionError("unexpected gear OCR"))
    def buy_item(window, slot):
        assert slot == 1
        # The purchased card disappears, while the equipment strip stays blank.
        window.s = replace(listing, cards=("", *listing.cards[1:]), money=44)
        reply = snapshot(window.s, 2, op="buy", target=0, choice=False)
        send(feed, with_items(reply, plain if fault == "valid" else small))
    sim.on_click = buy_item
    if fault == "valid":
        result = ctl._buy_gear(ctl.settle(), 0)
        assert result.equipment[4] == plain["name"] and ctl.gear_names[4] == plain["name"]
    else:
        expect_stop(lambda: ctl._buy_gear(ctl.settle(), 0))
    assert [event[1] for event in sim.trace] == ["click"]
print("PASS server inventory, same-slot merge, storage, coin receipts, stale pixels and no repeat on failure")


def burst(*, mode="fast", limit=0, keep=None, fault="", click=False, one=False, entry=None):
    # The server and the visible row run on independent clocks. The first
    # response is early, the second stalls past the old fixed cooldown.
    rows = [frame(), frame(cards=("山", "远牙", "阿米娅", "空弦", "银灰", "卡达")),
            frame(cards=("砾", "山", "远牙", "阿米娅", "空弦", "卡达")),
            frame(cards=("逻各斯", "砾", "山", "远牙", "阿米娅", "空弦"))]
    rows = [replace(row, signature=i, free=0) for i, row in enumerate(rows)]
    def packet(i):
        result = snapshot(rows[i], i+1, **({"op": "refresh"} if i else {}))
        return dict(result, gear=[""] * 5, items=[], blocked=[])

    ctl, sim, feed = setup(rows[0], packet(0), mode)
    ctl.continuous = not one and keep is None
    ctl.cfg["limit"] = limit
    if click:
        ctl.cfg["refresh_mode"] = "click"
        sim.refresh_button = lambda size: ("refresh", 1)
    actions, receipts, frames = [], [], []
    clock = ctl.clock
    sleep = ctl.sleep
    def time_step(seconds):
        sleep(seconds)
        i = len(actions)
        if i == len(receipts) or fault == "noack":
            return
        if clock() - actions[-1] >= (.33 if i == 2 else .065):
            r = packet(i)
            if fault == "new-match":
                r["match"] += 1
            if fault == "skipped":
                r["version"] += 1
            if fault == "gear":
                r["gear"][4] = "盟约之币"
            if fault == "gold":
                r["gold"] += 1
            if fault == "paid":
                r["freeRefreshes"] = 0
            if fault == "unknown":
                r["freeRefreshes"] = None
            if fault == "focus":
                sim.foreground = False
            receipts.append(clock())
            send(feed, None if fault == "disconnect" else r)

    def trigger(*args, **kwargs):
        assert len(actions) == len(receipts) and len(actions) < 3, actions
        if actions and not click:
            assert not frames
        assert args[0] == ("refresh" if click else "D")
        actions.append(clock())
        send(feed, {"waiting": True})
        time_step(.022)

    def grab(rect=None):
        time_step(.015)
        i = len(actions)
        if not i:
            return rows[0]
        delta = clock()-actions[-1]
        if fault == "focus":
            sim.foreground = False
        if delta < .105 or fault == "frozen":
            f = rows[i-1]
        elif delta < .255:
            f = replace(rows[i], signature=("上滑", i), aligned=False)
        else:
            f = rows[i]
        if fault == "paid":
            f = replace(f, free=0)
        if fault == "disconnect":
            send(feed, None)
        frames.append((clock(), f))
        return f

    sim.key = sim.click = trigger
    sim.grab = grab
    ctl.sleep = time_step
    if entry == "workspace":
        def stop_at_card(s, i):
            assert s.aligned and s.cards[i] == "逻各斯"
            assert len(actions) == 3 and clock() - actions[-1] >= .255
            return "STOP"
        ctl.buy = stop_at_card
        ctl.run("start", until=2)
        assert len(actions) == 3 and not ctl.continuous
        assert actions[1] - actions[0] < .255
        return
    if entry == "quick":
        bridge = runpy.run_path(str(Path(__file__).with_name("hub-control.py")))
        opts = dict(sell=["逻各斯"], keep=list(keep), limit=limit, reserve=0)
        ctl.cfg = bridge["cycle_config"](opts)
        ctl.book.actions = {"逻各斯": SELL}
        guard = bridge["Guard"]()
        with patch.object(ctl, "settle", wraps=ctl.settle) as settle:
            result = bridge["trade"](ctl, opts, guard)
            assert settle.call_count == 2  # startup + final row, never scan it twice
        assert len(actions) == 2 and actions[1] - actions[0] < .255
        assert ("保留项" in result) if keep else ("刷新 2 次" in result)
        return
    s = ctl.settle()
    def run():
        return ctl.refresh(s, keep=keep)
    if fault in ("focus", "noack", "new-match", "skipped", "frozen", "disconnect"):
        expect_stop(run)
        assert len(actions) == (3 if fault == "frozen" else 1), (fault, actions)
        return
    result = run()
    assert result.aligned and result.cards == rows[len(actions)].cards
    assert ctl.stats.attempts == len(ctl.stats.refresh) == len(actions)
    assert not ctl.in_flight and not ctl.active_refresh
    if fault in ("paid", "unknown"):
        assert result.free == 0
        expect_stop(lambda: ctl.refresh(replace(result, free=1)))
    if mode == "auto" or fault or one:
        assert len(actions) == 1
    elif keep or limit:
        assert len(actions) == 2
    else:
        assert len(actions) == 3 and result.cards[0] == "逻各斯"
        assert actions[1]-actions[0] < .255
        assert actions[2] >= receipts[1]
        assert clock()-actions[2] >= .255
        assert sum(f.aligned for t, f in frames if t > actions[2]+.25) >= 2
        print("PASS adaptive refresh (virtual ms)", [round((t-actions[0])*1000) for t in actions])


burst()
burst(click=True)
burst(one=True)
burst(mode="auto")
burst(limit=2)
burst(keep={"砾"})
burst(entry="workspace")
burst(entry="quick", keep={"砾"}, limit=5)
burst(entry="quick", keep=set(), limit=2)
for condition in ("noack", "new-match", "skipped", "frozen", "focus", "paid", "unknown", "disconnect", "gear", "gold"):
    burst(fault=condition)
print("PASS single refresh, limits, reserved items, delayed/lost receipts, FREE and focus guards")
