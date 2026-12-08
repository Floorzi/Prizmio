// The few working icons the app needs, drawn as plain strokes.
import Svg, { Path } from "react-native-svg";

export const Heart = ({ size = 22, color, filled }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : "none"} stroke={color} strokeWidth={1.8} strokeLinejoin="round">
    <Path d="M12 20.5 4.6 13a4.9 4.9 0 0 1 0-6.9 4.8 4.8 0 0 1 6.8 0l.6.6.6-.6a4.8 4.8 0 0 1 6.8 0 4.9 4.9 0 0 1 0 6.9L12 20.5Z" />
  </Svg>
);
export const Back = ({ size = 22, color }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="square"><Path d="M14.5 5 7.5 12l7 7" /></Svg>
);
export const Arrows = ({ size = 20, color }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="square"><Path d="m9 7-5 5 5 5M15 7l5 5-5 5" /></Svg>
);
