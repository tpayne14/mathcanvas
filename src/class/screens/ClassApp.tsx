/** The class area: who is signed in, which screen the address names, and the header every screen shares. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { LiveRegions } from "../../a11y/LiveRegions";
import { useApplySettings, useResolvedSettings } from "../../settings/settings";
import { Button, Dialog } from "../../ui/base";
import { BigKeyboard } from "../../ui/math/BigKeyboard";
import { DwellKeyboardPanel, ScanPanel } from "../../ui/shell/ScanPanel";
import type { MeBody } from "../../../shared/auth";
import { clearSearch, currentPath, parsePath, refusalFrom, subscribe, type Route } from "../logic/router";
import { loadSession, signOut, useSession, type Session } from "../logic/session";
import { Approval, ApprovalDocument } from "./Approval";
import { Classes, NewClass } from "./Classes";
import { ClassPage } from "./ClassPage";
import { Display } from "./Display";
import { Failed, SignIn, Unavailable } from "./Entry";
import { StudentPages } from "./student/StudentPages";
import { useAccess } from "./access";
import { useAction } from "./hooks";
import { Invitations, School } from "./School";
import { Go, LINK, Problem, Screen, WRAP } from "./ui";

export function ClassApp() {
  const session = useSession((s) => s.session);
  const path = useSyncExternalStore(subscribe, currentPath);
  const route = parsePath(path);
  useApplySettings(useResolvedSettings());
  useAccess();
  const [refusal] = useState(() => refusalFrom(window.location.search));
  // The joining page is a student's: who the teacher is there is its own question.
  const joining = route.name === "join";
  useEffect(() => {
    if (joining) return;
    clearSearch();
    void loadSession();
  }, [joining]);
  return (
    <div
      data-class-area
      className="flex min-h-dvh flex-col bg-bg font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg"
    >
      <Header session={joining ? null : session} route={route} />
      <main className={`mx-auto w-full max-w-3xl p-4 ${WRAP}`} key={path} data-scan-region="page" aria-label="Page">
        {joining ? <StudentPages /> : <Content session={session} route={route} refusal={refusal} />}
      </main>
      <ScanPanel />
      <DwellKeyboardPanel />
      <BigKeyboard />
      <LiveRegions />
    </div>
  );
}

function Content({
  session,
  route,
  refusal,
}: {
  session: Session;
  route: Route;
  refusal: ReturnType<typeof refusalFrom>;
}) {
  if (session.status === "loading") return <Screen heading={null} />;
  if (session.status === "unavailable") return <Unavailable />;
  if (session.status === "failed") return <Failed session={session} />;
  if (session.status === "signed-out") return <SignIn session={session} refusal={refusal} />;
  const { me } = session;
  switch (route.name) {
    case "classes":
      return <Classes me={me} />;
    case "new-class":
      return <NewClass me={me} />;
    case "approval":
      return <Approval me={me} organizationId={route.organizationId} />;
    case "approval-document":
      return <ApprovalDocument />;
    case "students":
    case "add-students":
    case "people":
    case "joining":
    case "class-settings":
      return <ClassPage me={me} page={route.name} classId={route.classId} />;
    case "school":
      return <School me={me} organizationId={route.organizationId} />;
    case "invitations":
      return <Invitations me={me} />;
    default:
      return (
        <Screen heading="There's nothing at this address">
          <Go to={{ name: "classes" }}>Go to your classes</Go>
        </Screen>
      );
  }
}

function Header({ session, route }: { session: Session | null; route: Route }) {
  const me = session?.status === "signed-in" ? session.me : null;
  return (
    <header
      data-print="hide"
      data-scan-region="page"
      aria-label="MathCanvas"
      className="flex flex-wrap items-center justify-between gap-(--mc-size-gap) border-0 border-b border-solid border-line p-2"
    >
      <nav aria-label="MathCanvas" className="flex flex-wrap items-center gap-(--mc-size-gap)">
        <a href="/" className={LINK}>
          Back to the board
        </a>
        {me ? (
          <Go to={{ name: "classes" }} current={route.name === "classes"}>
            Classes
          </Go>
        ) : null}
        {me?.organizations
          .filter((o) => o.admin && o.kind === "school")
          .map((o) => (
            <Go key={o.id} to={{ name: "school", organizationId: o.id }} current={route.name === "school"}>
              {o.name}
            </Go>
          ))}
        {me?.user.owner ? (
          <Go to={{ name: "invitations" }} current={route.name === "invitations"}>
            Invitations
          </Go>
        ) : null}
      </nav>
      <div className="flex flex-wrap items-center gap-(--mc-size-gap)">
        <Display />
        {me ? <Account me={me} /> : null}
      </div>
    </header>
  );
}

function Account({ me }: { me: MeBody }) {
  const [open, setOpen] = useState(false);
  const { busy, failure, run } = useAction();
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Your account
      </Button>
      <Dialog
        open={open}
        title="Your account"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button aria-disabled={busy} onClick={() => void run(() => signOut(true))}>
              Sign out everywhere
            </Button>
            <Button variant="primary" aria-disabled={busy} onClick={() => void run(() => signOut(false))}>
              Sign out
            </Button>
          </>
        }
      >
        <p className={`m-0 ${WRAP}`}>
          <b>{me.user.name}</b>
          <br />
          {me.user.email}
        </p>
        <p>Sign out everywhere also ends this account's sign-in on every other computer.</p>
        <Problem failure={failure} />
      </Dialog>
    </>
  );
}
