import { useId, useState } from 'react';
import { loadDisplayName, saveDisplayName } from '../game/displayName';
import { StatusBanner } from './StatusBanner';

export function DisplayNameField({ compact = false }: { compact?: boolean }) {
  const [value, setValue] = useState(() => loadDisplayName());
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  const persist = () => {
    const name = saveDisplayName(value);
    if (!name) {
      setError('Use 2–20 letters, numbers, or spaces.');
      setSaved(false);
      return;
    }
    setValue(name);
    setError(null);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1600);
  };

  return (
    <div className={compact ? 'name-field compact' : 'name-field'} data-testid="display-name">
      {!compact && <p className="section-label">Board name</p>}
      <div className="challenge-row">
        <input
          type="text"
          className="challenge-input"
          placeholder="Name for the boards"
          aria-label="Display name"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          data-testid="display-name-input"
          value={value}
          maxLength={20}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="button" className="btn btn-secondary" onClick={persist}>
          Save
        </button>
      </div>
      <StatusBanner tone="alert" id={errorId} className="field-error" as="p" message={error} />
      <StatusBanner
        tone="status"
        className="toast"
        as="p"
        message={saved ? 'Name saved on this device.' : null}
      />
    </div>
  );
}
