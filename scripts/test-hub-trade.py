"""In-memory foreground, shop and read-only receipts. No game window or global key hooks."""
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
from hub_trade import TradeFeed, linked_controller, confirmed, inventory


def unit(uid, slot, elite=False):
    return dict(id=uid, slot=slot, name="锏", elite=elite)


def snapshot(scene, version, units=(), **action):
    return dict(version=version, match=12, epoch=2, round=14, seat=1,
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
assert not setup(shop, None, "auto")[0].linked
assert type(setup(shop, initial, "ocr")[0]) is Controller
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
sim.fail_read = True
ctl.buy(s, 0)
assert not sim.trace
sim.fail_read = False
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
            assert done.bench == sold.bench and retry.call_count >= 3
        else:
            expect_stop(lambda: ctl.sale(s, 8))
            if fault == "conflict":
                retry.assert_not_called()
    assert sum(event[1] == "X" for event in sim.trace) == int(fault in ("valid", "alias"))
    assert not sim.problems, sim.problems
print("PASS linked refresh, purchase, triple, same-name reward, elite sale and safety stops")


def burst(*, mode="fast", limit=0, keep=None, fault="", click=False, one=False, entry=None):
    # The server and the visible row run on independent clocks. The first
    # response is early, the second stalls past the old fixed cooldown.
    rows = [frame(), frame(cards=("山", "远牙", "阿米娅", "空弦", "银灰", "卡达")),
            frame(cards=("砾", "山", "远牙", "阿米娅", "空弦", "卡达")),
            frame(cards=("逻各斯", "砾", "山", "远牙", "阿米娅", "空弦"))]
    rows = [replace(row, signature=i) for i, row in enumerate(rows)]
    def packet(i):
        result = snapshot(rows[i], i+1, **({"op": "refresh"} if i else {}))
        return dict(result, gear=[""] * 5, blocked=[])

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
            receipts.append(clock())
            send(feed, r)

    def trigger(*args, **kwargs):
        assert len(actions) == len(receipts) and len(actions) < 3, actions
        if actions:
            assert frames[-1][0] >= receipts[-1] and frames[-1][1].free >= .9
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
        result = bridge["trade"](ctl, opts, guard)
        assert len(actions) == 2 and actions[1] - actions[0] < .255
        assert ("保留项" in result) if keep else ("刷新 2 次" in result)
        return
    s = ctl.settle()
    def run():
        return ctl.refresh(s, keep=keep)
    if fault in ("focus", "noack", "new-match", "skipped", "frozen", "disconnect"):
        expect_stop(run)
        assert len(actions) == 1, (fault, actions)
        return
    result = run()
    assert result.aligned and result.cards == rows[len(actions)].cards
    assert ctl.stats.attempts == len(ctl.stats.refresh) == len(actions)
    assert not ctl.in_flight and not ctl.active_refresh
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
for condition in ("noack", "new-match", "skipped", "frozen", "focus", "paid", "disconnect", "gear", "gold"):
    burst(fault=condition)
print("PASS single refresh, limits, reserved items, delayed/lost receipts, FREE and focus guards")
