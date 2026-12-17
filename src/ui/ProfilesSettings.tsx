import { Check, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { announce } from "../a11y/announcer";
import { MAX_PROFILE_NAME, readyMadeProfiles, type Profile } from "../settings/profiles";
import { DEFAULT_SETTINGS, useSettings } from "../settings/settings";
import { Button, Field } from "./base";

/**
 * Settings → Profiles (roadmap 2.1): save the current accommodations as a named profile, switch between
 * profiles, rename them and delete them. Four ready-made ones come with the app. They stay on this device.
 */
export function ProfilesSettings() {
  const profiles = useSettings((s) => s.profiles);
  const activeProfile = useSettings((s) => s.activeProfile);
  const { makeProfile, switchProfile, renameProfile, deleteProfile, restoreReadyMadeProfiles } = useSettings.getState();
  const [name, setName] = useState("");
  const missingReadyMade = readyMadeProfiles(DEFAULT_SETTINGS).some((r) => !profiles.some((p) => p.id === r.id));

  const make = () => {
    const id = makeProfile(name.trim() || "My profile");
    const made = useSettings.getState().profiles.find((p) => p.id === id);
    setName("");
    announce(`Profile ${made?.name ?? ""} made and in use`);
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="m-0">
        A profile keeps the settings a student needs together: text size, button size, motion, reading aloud, voice
        input and repeated presses. Switch profiles here or in the gear (Settings) menu. While a profile is in use,
        changing one of those settings changes the profile too. Choosing No profile puts back the settings you had
        before you chose one.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          make();
        }}
      >
        <Field
          label="Name for a new profile"
          hint="Made from the settings you have now."
          value={name}
          maxLength={MAX_PROFILE_NAME}
          onChange={(e) => setName(e.target.value)}
          containerClassName="min-w-56 flex-1"
        />
        <Button type="submit" icon={<Plus size={20} />}>
          Make profile from current settings
        </Button>
      </form>
      <ul aria-label="Profiles" className="m-0 flex list-none flex-col gap-2 p-0">
        {profiles.map((p) => (
          <ProfileRow
            key={p.id}
            profile={p}
            active={p.id === activeProfile}
            onUse={() => {
              switchProfile(p.id);
              announce(`${p.name} profile in use`);
            }}
            onRename={(next) => {
              renameProfile(p.id, next);
              announce(`Profile renamed to ${useSettings.getState().profiles.find((q) => q.id === p.id)?.name}`);
            }}
            onDelete={() => {
              deleteProfile(p.id);
              announce(`Profile ${p.name} deleted`);
            }}
          />
        ))}
      </ul>
      {profiles.length === 0 ? <p className="m-0 text-muted">No profiles yet.</p> : null}
      {activeProfile === "" && profiles.length > 0 ? (
        <p className="m-0 text-(length:--mc-text-sm) text-muted">No profile is in use.</p>
      ) : null}
      {missingReadyMade ? (
        <div>
          <Button icon={<RotateCcw size={20} />} onClick={restoreReadyMadeProfiles}>
            Bring back the ready-made profiles
          </Button>
        </div>
      ) : null}
      <p className="m-0 text-(length:--mc-text-sm) text-muted">
        Profiles are saved on this device only. They are not sent anywhere.
      </p>
    </div>
  );
}

function ProfileRow({
  profile,
  active,
  onUse,
  onRename,
  onDelete,
}: {
  profile: Profile;
  active: boolean;
  onUse(): void;
  onRename(name: string): void;
  onDelete(): void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(profile.name);
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (renaming) nameField.current?.focus();
  }, [renaming]);
  const finish = (save: boolean) => {
    if (save) onRename(draft);
    setRenaming(false);
  };
  return (
    <li
      aria-label={profile.name}
      className="flex flex-wrap items-center gap-3 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border p-3"
    >
      {renaming ? (
        <form
          className="flex min-w-0 flex-1 flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            finish(true);
          }}
        >
          <Field
            label={`New name for ${profile.name}`}
            value={draft}
            maxLength={MAX_PROFILE_NAME}
            onChange={(e) => setDraft(e.target.value)}
            ref={nameField}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                finish(false);
              }
            }}
            containerClassName="min-w-48 flex-1"
          />
          <Button type="submit" icon={<Check size={20} />}>
            Save name
          </Button>
          <Button icon={<X size={20} />} onClick={() => finish(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <>
          <span className="min-w-0 flex-1 font-semibold">
            {profile.name}
            {active ? <span className="ms-2 font-normal text-muted">(in use)</span> : null}
          </span>
          <Button
            variant={active ? "default" : "primary"}
            disabled={active}
            aria-label={active ? `${profile.name} is in use` : `Use ${profile.name}`}
            onClick={onUse}
          >
            {active ? "In use" : "Use"}
          </Button>
          <Button
            icon={<Pencil size={20} />}
            aria-label={`Rename ${profile.name}`}
            onClick={() => {
              setDraft(profile.name);
              setRenaming(true);
            }}
          >
            Rename
          </Button>
          <Button variant="danger" icon={<Trash2 size={20} />} aria-label={`Delete ${profile.name}`} onClick={onDelete}>
            Delete
          </Button>
        </>
      )}
    </li>
  );
}
