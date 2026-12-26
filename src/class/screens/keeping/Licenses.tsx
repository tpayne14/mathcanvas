/**
 * Licenses: an organization's admin sees theirs on the school page; the app's owner switches them on, changes their
 * days and ends them, for any organization, on a page of their own.
 */
import { useEffect, useRef, useState } from "react";
import type { MeBody } from "../../../../shared/auth";
import { LICENSE_NOTE_MAX, type LicensedOrganization, type LicenseBody } from "../../../../shared/license";
import { Button } from "../../../ui/base";
import { DateField } from "../assignments/DateField";
import { focusHeading } from "../focus";
import { FOCUS_RING } from "../../../ui/base/styles";
import { Hint } from "../goals/fields";
import { api } from "../../logic/endpoints";
import { refreshMe } from "../../logic/session";
import { useAction, useLoad } from "../hooks";
import { Confirm, Go, LIST, NameField, Problem, ROW, Screen, STACK, WRAP } from "../ui";
import { day } from "../words";
import { licenseWords } from "./words";

/** At most this many organizations at once; typing narrows them. */
const SHOWN = 30;

const periodWords = (l: LicenseBody) =>
  `${day(l.startsOn)} to ${day(l.endsOn)}${l.endedAt === null ? "" : ", ended early"}`;

export function SchoolLicense({ organizationId }: { organizationId: string }) {
  const { data, failure, reload } = useLoad(organizationId, () => api.licenses(organizationId));
  return (
    <section aria-labelledby="license-heading" className={STACK}>
      <h2 id="license-heading" className="m-0 text-(length:--mc-text-lg)">
        License
      </h2>
      <Problem failure={failure} onRetry={() => void reload()} />
      {data ? <p className="m-0">{licenseWords(data)}</p> : null}
      {data?.licenses.length ? (
        <ul className="m-0" aria-label="License dates">
          {data.licenses.map((l) => (
            <li key={l.id}>{periodWords(l)}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

type Saving =
  | { what: "add"; organization: LicensedOrganization }
  | { what: "change"; organization: LicensedOrganization; license: LicenseBody };
type Asking = Saving | { what: "end"; organization: LicensedOrganization; license: LicenseBody };

export function Licenses({ me }: { me: MeBody }) {
  const owner = me.user.owner;
  const { data, failure, reload } = useLoad("licenses", async () =>
    owner ? api.allLicenses() : { organizations: [] },
  );
  const [find, setFind] = useState("");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [said, setSaid] = useState("");
  const action = useAction();
  if (!owner) {
    return (
      <Screen heading="There's nothing here">
        <Go to={{ name: "classes" }}>Go to your classes</Go>
      </Screen>
    );
  }
  const found = data?.organizations.filter((o) => o.name.toLowerCase().includes(find.trim().toLowerCase())) ?? [];
  const close = () => {
    setAsking(null);
    action.clear();
  };
  const done = async (words: string) => {
    close();
    setSaid(words);
    // The owner's own organizations may be among them.
    await Promise.all([reload(), refreshMe()]);
  };
  return (
    <Screen heading="Licenses">
      <p role="status" className="m-0 font-bold">
        {said}
      </p>
      <Problem failure={failure} onRetry={() => void reload()} />
      {asking && asking.what !== "end" ? (
        <LicenseForm
          key={asking.what === "change" ? asking.license.id : "new"}
          asking={asking}
          busy={action.busy}
          failure={action.failure}
          onClose={() => {
            close();
            focusHeading();
          }}
          onSave={(license) =>
            void action.run(async () => {
              const { organization } = asking;
              if (asking.what === "add") await api.addLicense(organization.id, license);
              else await api.changeLicense(organization.id, asking.license.id, license);
              await done(`Saved the license for ${organization.name}.`);
              focusHeading();
            })
          }
        />
      ) : (
        <>
          <div className="w-full max-w-md">
            <NameField label="Find a school" value={find} maxLength={200} onChange={setFind} />
          </div>
          <Hint context={{ kind: "mode", mode: "licenses" }} />
          {data ? (
            <p className="m-0 text-muted">
              {found.length > SHOWN ? `The first ${SHOWN} of ${found.length}. Type more to narrow them.` : null}
            </p>
          ) : null}
          <ul className={LIST} aria-label="Organizations">
            {found.slice(0, SHOWN).map((organization) => (
              <li key={organization.id} className={ROW}>
                <span className={WRAP}>
                  <b>{organization.name}</b>
                  <br />
                  {organization.kind === "school" ? "School" : "A teacher's own space"}. {licenseWords(organization)}
                </span>
                <Button onClick={() => setAsking({ what: "add", organization })}>
                  Switch a license on<span className="sr-only"> for {organization.name}</span>
                </Button>
                {organization.licenses.map((license) => (
                  <span key={license.id} className="flex w-full flex-wrap items-center gap-(--mc-size-gap)">
                    <span className={WRAP}>
                      {periodWords(license)}
                      {license.note ? `: ${license.note}` : ""}
                    </span>
                    {license.endedAt === null ? (
                      <>
                        <Button onClick={() => setAsking({ what: "change", organization, license })}>
                          Change<span className="sr-only"> the license from {day(license.startsOn)}</span>
                        </Button>
                        <Button
                          variant="danger"
                          aria-haspopup="dialog"
                          onClick={() => setAsking({ what: "end", organization, license })}
                        >
                          End it<span className="sr-only"> for the license from {day(license.startsOn)}</span>
                        </Button>
                      </>
                    ) : null}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      {asking?.what === "end" ? (
        <Confirm
          heading="End this license?"
          confirm="End it"
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onConfirm={() =>
            void action.run(async () => {
              await api.endLicense(asking.organization.id, asking.license.id);
              await done(`Ended the license for ${asking.organization.name}.`);
            })
          }
        >
          <p>
            {asking.organization.name}'s classes become read-only at once, unless another license covers today. It can't
            be taken back: switch on a new one instead.
          </p>
        </Confirm>
      ) : null}
    </Screen>
  );
}

/** On the page rather than in a dialog: date fields need the width, at large text on a narrow screen. */
function LicenseForm({
  asking,
  busy,
  failure,
  onSave,
  onClose,
}: {
  asking: Saving;
  busy: boolean;
  failure: Parameters<typeof Problem>[0]["failure"];
  onSave(license: { startsOn: string; endsOn: string; note: string }): void;
  onClose(): void;
}) {
  const before = asking.what === "change" ? asking.license : null;
  const [startsOn, setStartsOn] = useState(before?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(before?.endsOn ?? "");
  const [note, setNote] = useState(before?.note ?? "");
  const ready = startsOn !== "" && endsOn !== "" && startsOn <= endsOn;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const title = before ? "Change the license" : "Switch a license on";
  return (
    <form
      noValidate
      aria-label={`${title} for ${asking.organization.name}`}
      className={`${STACK} w-full`}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !busy) onSave({ startsOn, endsOn, note });
      }}
    >
      <h2 ref={heading} tabIndex={-1} className={`m-0 text-(length:--mc-text-lg) ${FOCUS_RING}`}>
        {title}
      </h2>
      <p className={`m-0 font-bold ${WRAP}`}>{asking.organization.name}</p>
      <DateField label="First day" value={startsOn} onChange={setStartsOn} />
      <DateField label="Last day" value={endsOn} onChange={setEndsOn} />
      {startsOn && endsOn && startsOn > endsOn ? (
        <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
          The last day is before the first day.
        </p>
      ) : null}
      <NameField label="Note (only you see it)" value={note} maxLength={LICENSE_NOTE_MAX} onChange={setNote} />
      <Problem failure={failure} />
      <div className="flex flex-wrap gap-(--mc-size-gap)">
        <Button type="submit" variant="primary" aria-disabled={!ready || busy}>
          Save
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
