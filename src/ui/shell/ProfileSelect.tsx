import { useId } from "react";
import { announce } from "../../a11y/announcer";
import { useSettings } from "../../settings/settings";

/**
 * Chooses an accommodation profile (roadmap 2.1): one choice sets text size, button size, motion, reading and
 * voice settings together. "No profile" stops using one and puts back the settings from before one was chosen (what a profile changed goes with it). Profiles are made,
 * renamed and deleted in Settings, and stay on this device.
 */
export function ProfileSelect({ className = "" }: { className?: string }) {
  const id = useId();
  const profiles = useSettings((s) => s.profiles);
  const activeProfile = useSettings((s) => s.activeProfile);
  const switchProfile = useSettings((s) => s.switchProfile);
  const value = profiles.some((p) => p.id === activeProfile) ? activeProfile : "";
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      <label htmlFor={id} className="font-semibold">
        Profile
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          switchProfile(e.target.value);
          const name = profiles.find((p) => p.id === e.target.value)?.name;
          announce(name ? `${name} profile` : "No profile");
        }}
        className="max-w-full min-w-0 min-h-(--mc-size-target) rounded-(--mc-radius) border-(length:--mc-border-width) border-border bg-bg px-2 text-(length:--mc-text-base) text-fg focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-offset-(--mc-focus-offset) focus-visible:outline-focus"
      >
        <option value="">No profile</option>
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </span>
  );
}
