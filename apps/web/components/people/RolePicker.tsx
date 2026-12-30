'use client';

import type { PeopleOptions } from '@a1/core/services';

type Props = {
  roles: PeopleOptions['roles'];
  value: number[];
  onChange: (ids: number[]) => void;
  error?: string;
  /** Roles already held stay ticked and changeable even if the actor could not grant them now. */
  held?: number[];
};

/** Tick the roles a person has. A role you could not grant yourself is shown but locked. */
export function RolePicker({ roles, value, onChange, error, held = [] }: Props) {
  const toggle = (id: number, on: boolean) => onChange(on ? [...value, id] : value.filter((v) => v !== id));
  return (
    <fieldset className="flex flex-col gap-3" aria-describedby={error ? 'roles-err' : undefined}>
      <legend className="sr-only">Roles</legend>
      {roles.map((role) => {
        const locked = !role.assignable && !held.includes(role.id);
        return (
          <label key={role.id} className="check-row" style={locked ? { cursor: 'not-allowed', opacity: 0.6 } : undefined}>
            <input
              type="checkbox"
              className="check"
              checked={value.includes(role.id)}
              disabled={locked}
              onChange={(e) => toggle(role.id, e.target.checked)}
            />
            <span>
              {role.name}
              <span className="hint block">
                {locked ? 'It holds permissions you don’t hold, so you can’t give it.' : role.description || ' '}
              </span>
            </span>
          </label>
        );
      })}
      {error && (
        <span id="roles-err" className="err">
          {error}
        </span>
      )}
    </fieldset>
  );
}
