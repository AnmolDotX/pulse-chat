import type { TextStyle } from "react-native";

/**
 * Shared dark-mode mobile typography scale (Minimal Swiss / Modern Dark Cinema).
 * Max heading weight is capped at 600 with subtle negative tracking for crisp,
 * calm hierarchy without heavy poster-sized bold headers.
 */
export const TYPOGRAPHY = {
  screenTitle: {
    fontSize: 23,
    fontWeight: "600",
    letterSpacing: -0.4,
    lineHeight: 28,
  } satisfies TextStyle,
  detailTitle: {
    fontSize: 20,
    fontWeight: "600",
    letterSpacing: -0.3,
    lineHeight: 25,
  } satisfies TextStyle,
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: "600",
    letterSpacing: -0.1,
    lineHeight: 20,
  } satisfies TextStyle,
  rowTitle: {
    fontSize: 15.5,
    fontWeight: "600",
    letterSpacing: -0.1,
    lineHeight: 21,
  } satisfies TextStyle,
  body: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
  } satisfies TextStyle,
  caption: {
    fontSize: 12.5,
    fontWeight: "400",
    lineHeight: 17,
  } satisfies TextStyle,
  micro: {
    fontSize: 11.5,
    fontWeight: "500",
    lineHeight: 15,
  } satisfies TextStyle,
} as const;
