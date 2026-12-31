export const swatches = [
  ["冰川蓝", "#007aff"],
  ["鸢尾紫", "#7656d6"],
  ["翡翠绿", "#00896b"],
  ["暮光橙", "#e66a24"],
  ["珊瑚红", "#df4056"],
  ["极光青", "#008fa8"],
  ["石墨黑", "#303238"],
] as const;
export type Look = {
  color: string;
  radius: number;
  opacity: number;
  size: number;
};
export const standard: Look = {
  color: swatches[0][1],
  radius: 16,
  opacity: 92,
  size: 16,
};
export const hexColor = /^#[a-f\d]{6}$/i;
export function validLook(input: unknown): input is Look {
  if (!input || typeof input !== "object") return false;
  const l = input as Look;
  return (
    typeof l.color === "string" &&
    hexColor.test(l.color) &&
    Number.isInteger(l.radius) &&
    l.radius >= 4 &&
    l.radius <= 24 &&
    Number.isInteger(l.opacity) &&
    l.opacity >= 70 &&
    l.opacity <= 100 &&
    Number.isInteger(l.size) &&
    l.size >= 14 &&
    l.size <= 20
  );
}
export function luminance(hex: string) {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
// Keep the chosen hue, adjusting lightness for text on tinted panels and white-on-color actions.
function tone(hex: string, dark: boolean, threshold: number) {
  for (let step = 0; step <= 100; step++) {
    const adjusted =
      "#" +
      [1, 3, 5]
        .map((i) => {
          const from = parseInt(hex.slice(i, i + 2), 16);
          return Math.round(from + (((dark ? 255 : 0) - from) * step) / 100)
            .toString(16)
            .padStart(2, "0");
        })
        .join("");
    const y = luminance(adjusted);
    if (dark ? y >= threshold : y <= threshold) return adjusted;
  }
  return dark ? "#ffffff" : "#000000";
}
export function tones(color: string) {
  return {
    light: tone(color, false, 0.132),
    dark: tone(color, true, 0.47),
    solid: tone(color, false, 0.18),
  };
}
export function frameColors(look: Look) {
  const { light, dark, solid } = tones(look.color);
  return { light, dark, solid, radius: look.radius, size: look.size };
}
