import "./AboutBeachVisitor.css";

/** Dibuja las dos poses del visitante para su llegada a la orilla y su regreso al mar. */
export function AboutBeachVisitor() {
  return (
    <div className="about-beach-visitor">
      <span className="about-beach-visitor-shadow" />
      <div className="about-beach-visitor-waterline">
        <div className="about-beach-walker">
          <span className="about-beach-walker-leg about-beach-walker-leg--far" />
          <span className="about-beach-walker-leg" />
          <span className="about-beach-walker-torso" />
          <span className="about-beach-walker-arm" />
          <span className="about-beach-walker-head" />
        </div>
      </div>
      <div className="about-beach-seated">
        <span className="about-beach-seated-arm" />
      </div>
    </div>
  );
}
