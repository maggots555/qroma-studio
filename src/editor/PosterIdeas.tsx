import { posterIdeas } from "./posterIdeas";
import "./AiChatIdeas.css";

/**
 * Deja en el cuadro un encargo de cartel, cita o meme y abre el tamaño que le corresponde.
 * No envía solo: la persona puede leerlo y cambiarlo antes de pedirlo.
 */
export function PosterIdeas({
  onPrepare,
}: {
  onPrepare: (prompt: string, width: number, height: number) => void;
}) {
  return (
    <div className="ai-prompts" role="group" aria-label="Ideas de diseño">
      {posterIdeas.map((idea) => (
        <button className="ai-idea" data-idea={idea.id} key={idea.id} type="button"
          onClick={() => onPrepare(idea.prompt, idea.width, idea.height)}>
          <span className="ai-idea-copy">
            <strong>{idea.label}</strong>
            <span>{idea.description}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
