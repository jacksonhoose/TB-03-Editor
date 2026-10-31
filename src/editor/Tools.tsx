import type { Pattern } from "../core/pattern/model";
import { clear, reverse, rotate, transpose } from "../core/pattern/edit";

interface Props {
  pattern: Pattern;
  canUndo: boolean;
  canRedo: boolean;
  onApply(next: Pattern): void;
  onUndo(): void;
  onRedo(): void;
  onCopy(): void;
  onPaste(): void;
}

export function Tools({ pattern, canUndo, canRedo, onApply, onUndo, onRedo, onCopy, onPaste }: Props) {
  return (
    <section className="tools">
      <div className="tool-group" role="group" aria-label="Transpose">
        <button onClick={() => onApply(transpose(pattern, -12))}>−12</button>
        <button onClick={() => onApply(transpose(pattern, -1))}>−1</button>
        <span className="tool-name">semitones</span>
        <button onClick={() => onApply(transpose(pattern, 1))}>+1</button>
        <button onClick={() => onApply(transpose(pattern, 12))}>+12</button>
      </div>

      <div className="tool-group" role="group" aria-label="Arrange">
        <span className="tool-name">shift</span>
        <button onClick={() => onApply(rotate(pattern, -1))} title="Shift steps left" aria-label="Shift steps left">
          ⟲
        </button>
        <button onClick={() => onApply(rotate(pattern, 1))} title="Shift steps right" aria-label="Shift steps right">
          ⟳
        </button>
        <button onClick={() => onApply(reverse(pattern))}>Reverse</button>
        <button onClick={() => onApply(clear(pattern))}>Clear</button>
      </div>

      <div className="tool-group" role="group" aria-label="Clipboard">
        <button onClick={onCopy}>Copy</button>
        <button onClick={onPaste}>Paste</button>
      </div>

      <div className="tool-group" role="group" aria-label="History">
        <button onClick={onUndo} disabled={!canUndo} title="Undo (⌘Z)">
          Undo
        </button>
        <button onClick={onRedo} disabled={!canRedo} title="Redo (⇧⌘Z)">
          Redo
        </button>
      </div>
    </section>
  );
}
