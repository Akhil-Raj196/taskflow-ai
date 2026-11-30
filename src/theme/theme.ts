import { theme as antdTheme } from "antd";
import type { ThemeConfig } from "antd";

// Shared dark palette for Ant Design, custom styles and charts.
const palette = {
  primary: "#8174ff", primaryText: "#c4bcff", primarySoft: "#292345", primaryMuted: "#332b54", primaryStrong: "#eeeaff",
  background: "#11131b", surface: "#1b1e29", surfaceMuted: "#252936", surfaceStrong: "#353a49",
  border: "#343948", borderStrong: "#525b6c", text: "#f1f3f9", textMuted: "#b2bbca", textSubtle: "#a4adbd",
  success: "#4ade80", warning: "#fbbf24", error: "#fb7185", info: "#8bbcff", infoSoft: "#243956", white: "#ffffff",
};
const fontFamily = "Inter, Arial, sans-serif";

export const appTheme: ThemeConfig = {
  algorithm: antdTheme.darkAlgorithm,
  token: {
    colorPrimary: palette.primary, colorInfo: palette.primary, colorSuccess: palette.success,
    colorWarning: palette.warning, colorError: palette.error, colorText: palette.text,
    colorTextSecondary: palette.textMuted, colorBgLayout: palette.background,
    colorBgContainer: palette.surface, colorBgElevated: palette.surface,
    colorBorder: palette.border, borderRadius: 9, fontFamily,
  },
  components: {
    Layout: { bodyBg: palette.background, headerBg: palette.surface, siderBg: palette.surface },
    Menu: { itemSelectedBg: palette.primarySoft, itemSelectedColor: palette.primaryText },
  },
};

export function applyThemeVariables(): void {
  document.documentElement.dataset.theme = "dark";
  document.documentElement.style.colorScheme = "dark";
  document.documentElement.style.setProperty("--tf-font-family", fontFamily);
  for (const [name, value] of Object.entries(palette)) {
    const cssName = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
    document.documentElement.style.setProperty(`--tf-${cssName}`, value);
  }
}
