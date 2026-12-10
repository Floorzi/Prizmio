// A color number (and an "LRV 60.4") is one unit: it never breaks across lines, at its space or
// its hyphen ("HC-154", "SW 7029"). The name beside it may wrap; the number moves down whole.
export const Code = ({ children }) => (children || children === 0 ? <span className="nw">{children}</span> : null);
