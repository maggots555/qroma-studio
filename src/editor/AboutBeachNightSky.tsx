import type { CSSProperties } from "react";
import "./AboutBeachNightSky.css";

// Los puntos se distribuyen en porcentajes del cielo sobre el horizonte.
// Las estrellas grandes tienen una cruz de luz. Las demás dan profundidad con destellos de distintos ritmos.
const stars = [
  [8, 37, 1, 1], [13, 65, 2, 0], [17, 23, 1, 3], [21, 43, 2, 2], [25, 72, 1, 0],
  [29, 31, 3, 1], [33, 62, 1, 3], [36, 16, 1, 2], [40, 39, 2, 0], [43, 75, 1, 1],
  [48, 25, 2, 2], [51, 52, 1, 3], [55, 69, 1, 0], [58, 35, 3, 1], [61, 17, 1, 2],
  [66, 34, 1, 0], [71, 20, 2, 1], [75, 51, 1, 2], [78, 32, 2, 0], [82, 72, 1, 3],
  [86, 45, 3, 1], [89, 61, 1, 2], [93, 27, 2, 3], [95, 77, 1, 0],
] as const;

/** Muestra el cielo nocturno, las estrellas y la luna que asoma por encima del horizonte. */
export function AboutBeachNightSky() {
  return (
    <div className="about-beach-night-sky">
      <div className="about-beach-stars">
        {stars.map(([x, y, size, rhythm]) => (
          <span
            key={x}
            className={size === 3 ? "about-beach-star about-beach-star--bright" : "about-beach-star"}
            style={{
              left: `${x}%`,
              top: `${y}%`,
              "--star-size": `${size}px`,
              "--star-rhythm": `${rhythm}s`,
            } as CSSProperties}
          />
        ))}
      </div>
      <div className="about-beach-moon" />
    </div>
  );
}
