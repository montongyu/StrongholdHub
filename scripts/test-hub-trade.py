"""In-memory foreground, shop and read-only receipts. No game window or global key hooks."""
import sys
import time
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
