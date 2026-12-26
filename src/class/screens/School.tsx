/** A school's members (for its admin), and invitations: the only way to get an account. */
import { useState, type FormEvent } from "react";
import { INVITATION_DAYS, type MeBody } from "../../../shared/auth";
import { Button } from "../../ui/base";
import { api } from "../logic/endpoints";
import { useAction, useLoad } from "./hooks";
import { LogList } from "./keeping/AccessLog";
import { SchoolLicense } from "./keeping/Licenses";
import { CHECK, CHECKBOX, Confirm, Go, LIST, Problem, ROW, Screen, STACK, WRAP, NameField } from "./ui";
import { focusHeading } from "./focus";
import { dayOf } from "./words";

export function School({ me, organizationId }: { me: MeBody; organizationId: string }) {
  const school = me.organizations.find((o) => o.id === organizationId && o.admin);
  const members = useLoad(organizationId, async () => (school ? api.members(organizationId) : { members: [] }));
  const [removing, setRemoving] = useState<{ userId: string; name: string } | null>(null);
  const [said, setSaid] = useState("");
  const action = useAction();

  if (!school) {
    return (
      <Screen heading="There's nothing here">
        <Go to={{ name: "classes" }}>Go to your classes</Go>
      </Screen>
    );
  }
  return (
    <Screen heading={school.name}>
      <h2 className="text-(length:--mc-text-lg)">People</h2>
      <p role="status" className="font-bold">
        {said}
      </p>
      <Problem failure={members.failure} onRetry={() => void members.reload()} />
      <ul className={LIST} aria-label="People">
        {members.data?.members.map((person) => (
          <li key={person.userId} className={ROW}>
            <span className={WRAP}>
              <b>{person.name}</b>
              <br />
              {person.email}
              {person.admin ? (
                <>
                  <br />
                  Admin
                </>
              ) : null}
            </span>
            {person.userId === me.user.id ? (
              <span className="text-muted">You</span>
            ) : (
              <Button aria-label={`Remove ${person.name}`} aria-haspopup="dialog" onClick={() => setRemoving(person)}>
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Invites organizationId={organizationId} />
      <SchoolLicense organizationId={organizationId} />
      <p className="m-0">
        <Go to={{ name: "about-for-schools" }}>What MathCanvas stores and who can see it, to read or print</Go>
      </p>
      <section aria-labelledby="log-heading" className={STACK}>
        <h2 id="log-heading" className="m-0 text-(length:--mc-text-lg)">
          Access log
        </h2>
        <LogList load={(before) => api.organizationAccessLog(organizationId, before)} />
      </section>
      {removing ? (
        <Confirm
          heading="Remove this person from the school?"
          confirm="Remove"
          keep="Keep them"
          onClose={() => {
            setRemoving(null);
            action.clear();
          }}
          busy={action.busy}
          failure={action.failure}
          onConfirm={() =>
            void action.run(async () => {
              await api.removeMember(organizationId, removing.userId);
              setRemoving(null);
              setSaid(`${removing.name} is no longer in ${school.name}.`);
              await members.reload();
              focusHeading();
            })
          }
        >
          <p>
            {removing.name} loses every class and student of {school.name}. Their classes there need another teacher
            first. Their account stays.
          </p>
        </Confirm>
      ) : null}
    </Screen>
  );
}

export function Invitations({ me }: { me: MeBody }) {
  if (!me.user.owner) {
    return (
      <Screen heading="There's nothing here">
        <Go to={{ name: "classes" }}>Go to your classes</Go>
      </Screen>
    );
  }
  return (
    <Screen heading="Invitations">
      <p>Invite a teacher to a space of their own.</p>
      <Invites organizationId={null} />
    </Screen>
  );
}

function Invites({ organizationId }: { organizationId: string | null }) {
  const { data, failure, reload } = useLoad(organizationId ?? "", () => api.invitations(organizationId));
  const [email, setEmail] = useState("");
  const [admin, setAdmin] = useState(false);
  const [said, setSaid] = useState("");
  const action = useAction();

  const invite = async (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    setSaid("");
    await action.run(async () => {
      const made = await api.invite({ email: email.trim().toLowerCase(), organizationId, admin });
      setEmail("");
      setAdmin(false);
      setSaid(
        `Invited ${made.email}. MathCanvas sends no email: tell them to sign in with that address within ${INVITATION_DAYS} days.`,
      );
      await reload();
    });
  };

  return (
    <section aria-labelledby="invite-heading" className={STACK}>
      <h2 id="invite-heading" className="text-(length:--mc-text-lg)">
        Invitations
      </h2>
      <form noValidate className={STACK + " w-full"} onSubmit={(e) => void invite(e)}>
        <NameField label="Email address" inputMode="email" maxLength={320} value={email} onChange={setEmail} />
        {organizationId ? (
          <label className={CHECK}>
            <input type="checkbox" className={CHECKBOX} checked={admin} onChange={(e) => setAdmin(e.target.checked)} />
            <span>They can add and remove teachers</span>
          </label>
        ) : null}
        <Button type="submit" variant="primary" aria-disabled={action.busy || !email.trim()}>
          Invite
        </Button>
      </form>
      <p role="status" className={`m-0 font-bold ${WRAP}`}>
        {said}
      </p>
      {action.failure === "bad_request" ? (
        <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
          That doesn't look like an email address.
        </p>
      ) : (
        <Problem failure={action.failure} />
      )}
      <Problem failure={failure} onRetry={() => void reload()} />
      {data && data.invitations.length === 0 ? <p>Nobody is waiting to sign in.</p> : null}
      <ul className={`${LIST} w-full`} aria-label="Waiting invitations">
        {data?.invitations.map((invitation) => (
          <li key={invitation.id} className={ROW}>
            <span className={WRAP}>
              <b>{invitation.email}</b>
              <br />
              Lasts until {dayOf(invitation.expiresAt)}
              {invitation.admin ? ". Admin" : ""}
            </span>
            <Button
              aria-label={`Withdraw the invitation for ${invitation.email}`}
              aria-disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await api.withdraw(invitation.id);
                  setSaid(`The invitation for ${invitation.email} is withdrawn.`);
                  await reload();
                  focusHeading();
                })
              }
            >
              Withdraw
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
