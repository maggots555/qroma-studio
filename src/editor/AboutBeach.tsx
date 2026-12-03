import type { CSSProperties } from "react";
import { AboutBeachNightSky } from "./AboutBeachNightSky";
import { AboutBeachVisitor } from "./AboutBeachVisitor";
import { publicUrl } from "./publicUrl";
import "./AboutBeach.css";

// El carril es un factor entre la parte alta del cielo y el horizonte. Tamaños en píxeles y ritmos en segundos.
// Cada ave aterriza al terminar su último ciclo, fuera del cuadro. Su playa se mide dentro de la curva de la orilla.
const birds = [
  { lane: .40, rest: 83, size: 25, duration: 26, delay: -5, flights: 10, land: 79, shore: .307 },
  { lane: .55, rest: 74, size: 18, duration: 25, delay: -7, flights: 10, land: 92, shore: .245 },
  { lane: .34, rest: 69, size: 19, duration: 29, delay: -9, flights: 9, land: 71, shore: .368 },
  { lane: .66, rest: 60, size: 14, duration: 27, delay: -11, flights: 10, land: 97, shore: .234 },
  { lane: .48, rest: 44, size: 16, duration: 31, delay: -17, flights: 9, land: 63, shore: .444 },
] as const;

// Cada rompiente se ancla en porcentajes de la misma caja que dibuja la orilla.
// El ancho máximo en píxeles, la inclinación y el retraso distinguen unas olas de otras.
const breakers = [
  { x: "58%", y: "49%", width: "85px", angle: "-27deg", duration: "4.8s", delay: "-2.4s" },
  { x: "68%", y: "38%", width: "71px", angle: "-23deg", duration: "5.6s", delay: "-1.2s" },
  { x: "77%", y: "30%", width: "96px", angle: "-18deg", duration: "4.9s", delay: "-3.8s" },
  { x: "86%", y: "26%", width: "68px", angle: "-11deg", duration: "5.7s", delay: "-2.1s" },
  { x: "94%", y: "23%", width: "88px", angle: "-6deg", duration: "5.3s", delay: "-4.2s" },
] as const;

/** Compone la playa desde el atardecer hasta la noche, con las aves y el visitante en su propia secuencia. */
export function AboutBeach() {
  const logoMask = `url("${publicUrl("/qroma.svg")}")`;
  return (
    <div className="about-beach" aria-hidden="true" style={{ "--beach-logo": logoMask } as CSSProperties}>
      <AboutBeachNightSky />
      <div className="about-beach-sun" />
      <div className="about-beach-clouds" />
      <div className="about-beach-headland about-beach-headland--far" />
      <div className="about-beach-headland" />
      <div className="about-beach-water">
        <div className="about-beach-reflection" />
        <div className="about-beach-reflection about-beach-reflection--moon" />
      </div>
      <div className="about-beach-foam about-beach-foam--outer" />
      <div className="about-beach-foam" />
      <div className="about-beach-sand" />
      <div className="about-beach-breakers">
        {breakers.map((wave) => (
          <span
            key={wave.x}
            className="about-beach-breaker"
            style={{
              left: wave.x,
              top: wave.y,
              "--breaker-width": wave.width,
              "--breaker-angle": wave.angle,
              animationDuration: wave.duration,
              animationDelay: wave.delay,
            } as CSSProperties}
          />
        ))}
      </div>
      <AboutBeachVisitor />
      {birds.map((bird) => {
        // Al llegar la noche, cada ave completa su último recorrido antes de entrar a la playa por la derecha.
        const landing = bird.duration * bird.flights + bird.delay;
        return (
          <span
            key={bird.lane}
            className="about-beach-bird"
            style={{
              "--bird-lane": bird.lane,
              "--bird-rest": `${bird.rest}cqw`,
              "--bird-size": `${bird.size}px`,
              "--bird-time": `${bird.duration}s`,
              "--bird-delay": `${bird.delay}s`,
              "--bird-flights": bird.flights,
              "--bird-landing": `${landing}s`,
              "--bird-land-x": `${bird.land}cqw`,
              "--bird-shore": bird.shore,
            } as CSSProperties}
          >
            <span className="about-beach-bird-mark" />
          </span>
        );
      })}
    </div>
  );
}
