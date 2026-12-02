/**
 * achievementTier.js — Single Source of Truth untuk visual 4 tier Achievement:
 * - ceo  : Dari Direksi (Trophy emas)
 * - boss : Dari Atasan (Star biru)
 * - peer : Dari Rekan (ThumbsUp merah)
 * - self : Apresiasi Diri (Check abu-abu)
 * Dipakai bersama oleh AchievementSection dan notifikasi TugasSayaPage.
 */
import { Trophy, Star, Check, ThumbsUp } from "lucide-react";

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
        Icon: ThumbsUp,
        accent: "#DC2626",
        badgeBg: "#DC2626",
        iconBg: "#DC2626",
        cardBg: isDark ? "rgba(220,38,38,0.14)" : "#FEF2F2",
        cardBorder: isDark ? "rgba(220,38,38,0.4)" : "#FECACA",
        chipBg: isDark ? "rgba(220,38,38,0.24)" : "#FEE2E2",
        chipText: isDark ? "#FCA5A5" : "#991B1B",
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
