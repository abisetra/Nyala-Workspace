/**
 * achievementTier.js — Single Source of Truth untuk visual 4 tier Achievement:
 * - ceo  : Dari Direksi (Trophy emas)
 * - boss : Dari Atasan (Star biru)
 * - peer : Dari Rekan (Sparkles pink)
 * - self : Apresiasi Diri (Check abu-abu)
 * Dipakai bersama oleh AchievementSection dan notifikasi TugasSayaPage.
 */
import { Trophy, Star, Check, Sparkles } from "lucide-react";

export function getAchievementTierMeta(tier, isDark = false) {
  switch (tier) {
    case "ceo":
      return {
        label: "Dari Direksi",
        Icon: Trophy,
        accent: "#C99A0E",
        badgeBg: "linear-gradient(135deg, #F5C542, #C99A0E)",
        iconBg: "linear-gradient(135deg, #F5C542, #C99A0E)",
        cardBg: isDark ? "rgba(245,197,66,0.14)" : "#FFF8E1",
        cardBorder: isDark ? "rgba(245,197,66,0.42)" : "#F5DE8A",
        chipBg: isDark ? "rgba(245,197,66,0.22)" : "#FEF08A",
        chipText: isDark ? "#FDE047" : "#7A5A00",
      };
    case "boss":
      return {
        label: "Dari Atasan",
        Icon: Star,
        accent: "#007AFF",
        badgeBg: "#007AFF",
        iconBg: "#007AFF",
        cardBg: isDark ? "rgba(0,122,255,0.14)" : "#EEF5FF",
        cardBorder: isDark ? "rgba(0,122,255,0.4)" : "#CFE3FF",
        chipBg: isDark ? "rgba(0,122,255,0.24)" : "#DBEAFE",
        chipText: isDark ? "#93C5FD" : "#0055B3",
      };
    case "peer":
      return {
        label: "Dari Rekan",
        Icon: Sparkles,
        accent: "#EC4899",
        badgeBg: "#EC4899",
        iconBg: "#EC4899",
        cardBg: isDark ? "rgba(236,72,153,0.14)" : "#FDF2F8",
        cardBorder: isDark ? "rgba(236,72,153,0.4)" : "#FBCFE8",
        chipBg: isDark ? "rgba(236,72,153,0.24)" : "#FCE7F3",
        chipText: isDark ? "#F9A8D4" : "#9D174D",
      };
    default:
      return {
        label: "Apresiasi Diri",
        Icon: Check,
        accent: "#8E8E93",
        badgeBg: "#8E8E93",
        iconBg: "#8E8E93",
        cardBg: isDark ? "rgba(142,142,147,0.14)" : "#F2F2F7",
        cardBorder: isDark ? "rgba(142,142,147,0.35)" : "#E5E5EA",
        chipBg: isDark ? "rgba(142,142,147,0.24)" : "#E5E5EA",
        chipText: isDark ? "#D1D5DB" : "#3A3A3C",
      };
  }
}
