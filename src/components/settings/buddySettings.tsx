// Settings → Appearance → Buddy, then the quokka's own studio. The picker
// shows only under a host (host/registry.ts buddyPickerShown): standalone
// Rotli keeps its quokka and gains no new switch. The studio shows while the
// quokka is the buddy. docs/architecture/host-seams.md, "The look".

import { buddyIds, buddyPickerShown, BUILT_IN_BUDDY, hostBuddies, NO_BUDDY } from "../../host/registry";
import { useActiveBuddy, useBuddy } from "../../state/buddy";
import { ChatBuddyStudio } from "./chatBuddyStudio";

export function BuddySettings() {
  const active = useActiveBuddy();
  return (
    <>
      {buddyPickerShown() && <BuddyPicker active={active} />}
      {active === BUILT_IN_BUDDY && <ChatBuddyStudio />}
    </>
  );
}

function BuddyPicker({ active }: { active: string }) {
  const choose = useBuddy((state) => state.choose);
  const choices = [
    { id: NO_BUDDY, name: "None" },
    // a host may withdraw the quokka (HostBuddies.quokka)
    ...(buddyIds().includes(BUILT_IN_BUDDY) ? [{ id: BUILT_IN_BUDDY, name: "Quokka" }] : []),
    ...hostBuddies().map(({ id, name }) => ({ id, name })),
  ];
  return (
    <>
      <h4 className="sethead">Buddy</h4>
      <p className="lead">The character beside you in chat, Settings and setup. Pick one, or none at all.</p>
      <div className="buddy-picker" role="radiogroup" aria-label="Buddy">
        {choices.map(({ id, name }) => (
          <button
            type="button"
            role="radio"
            aria-checked={active === id}
            className={active === id ? "buddy-choice sel" : "buddy-choice"}
            key={id}
            onClick={() => choose(id)}
          >
            {name}
          </button>
        ))}
      </div>
    </>
  );
}
