// Presentation-only bridge shared by the two isolated tool frames.
window.addEventListener("message", (event) => {
  const value = event.data;
  if (
    window.parent === window ||
    event.source !== window.parent ||
    value?.type !== "hub-palette"
  )
    return;
  const { light, dark, solid, radius, size } = value;
  if (
    ![light, dark, solid].every(
      (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c),
    ) ||
    !Number.isInteger(radius) ||
    radius < 4 ||
    radius > 24 ||
    !Number.isInteger(size) ||
    size < 14 ||
    size > 20
  )
    return;
  for (const key of ['compact', 'calm']) {
    if (typeof value[key] === 'boolean') document.documentElement.toggleAttribute('data-' + key, value[key]);
  }
  const style = document.documentElement.style;
  style.setProperty("--day", light);
  style.setProperty("--night", dark);
  style.setProperty("--button", solid);
  style.setProperty("--curve", radius + "px");
  style.setProperty("--font-base", size + "px");
});
