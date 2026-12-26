/** The class area: who is signed in, which screen the address names, and the header every screen shares. */
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { LiveRegions } from "../../a11y/LiveRegions";
import { useApplySettings, useResolvedSettings } from "../../settings/settings";
import { Button, Dialog } from "../../ui/base";
import { BigKeyboard } from "../../ui/math/BigKeyboard";
import { DwellKeyboardPanel, ScanPanel } from "../../ui/shell/ScanPanel";
import type { MeBody } from "../../../shared/auth";
import { clearSearch, currentPath, inDemo, parsePath, refusalFrom, subscribe, type Route } from "../logic/router";
import { loadSession, signOut, useSession, type Session } from "../logic/session";
import { useStudent } from "../logic/student";
import { viewingShown } from "../logic/live/rooms";
import { Approval, ApprovalDocument } from "./Approval";
import { AssignmentBoard } from "./assignments/AssignmentBoard";
import { AssignmentList } from "./assignments/AssignmentList";
import { AssignmentScreen } from "./assignments/AssignmentScreen";
import { Form } from "./assignments/Form";
import { Give } from "./assignments/Give";
import { SettingsForm } from "./assignments/SettingsForm";
import { SharedCopy } from "./assignments/SharedCopy";
import { Classes, NewClass } from "./Classes";
import { ClassPage } from "./ClassPage";
import { Display } from "./Display";
import { GoalPage } from "./goals/GoalPage";
import { ReportBuilder } from "./goals/ReportBuilder";
import { GoalScreen } from "./goals/useGoal";
import { Failed, SignIn, Unavailable } from "./Entry";
import { DemoBanner, License, NotInDemo } from "./License";
import { StudentPages } from "./student/StudentPages";
import { ShownBoard } from "./student/ShownBoard";
import { useInRooms, useRooms } from "./student/useRooms";
import { AboutForSchools } from "./AboutForSchools";
import { useAccess } from "./access";
import { namesFor } from "../logic/boards/device";
import { sendAll } from "../logic/boards/library";
import { waitingBoards } from "../logic/boards/outbox";
import { WorkBoard } from "./student/WorkBoard";
import { BoardScreen } from "./boards/BoardScreen";
import { MyBoards } from "./boards/MyBoards";
import { useAction } from "./hooks";
import { LeaveGuard } from "./LeaveGuard";
import { MarkingPage } from "./marking/Marking";
import { ReviewBoard } from "./marking/ReviewBoard";
import { HelpBoard } from "./live/HelpBoard";
import { ReplayBoard } from "./marking/Replay";
import { Invitations, School } from "./School";
import { DeleteAccount } from "./keeping/DeleteAccount";
import { Licenses } from "./keeping/Licenses";
import { Go, LINK, Problem, Screen, WRAP } from "./ui";

export function ClassApp() {
  const path = useSyncExternalStore(subscribe, currentPath);
  const route = parsePath(path);
  // A board is the whole page, with the board's own settings, access and announcements.
  if (route.name === "board")
    return <Signed key={route.boardId}>{(userId) => <BoardScreen userId={userId} boardId={route.boardId} />}</Signed>;
  if (route.name === "assignment")
    return (
      <Signed key={route.assignmentId}>
        {(userId) => <AssignmentBoard userId={userId} assignmentId={route.assignmentId} />}
      </Signed>
    );
  if (route.name === "work-board")
    return (
      <Signed key={route.workId}>
        {(userId) => <ReviewBoard userId={userId} classId={route.classId} workId={route.workId} />}
      </Signed>
    );
  if (route.name === "live-board")
    return (
      <Signed key={route.workId}>
        {(userId) => <HelpBoard userId={userId} classId={route.classId} workId={route.workId} />}
      </Signed>
    );
  if (route.name === "work-replay")
    return (
      <Signed key={route.workId}>
        {(userId) => <ReplayBoard userId={userId} classId={route.classId} workId={route.workId} />}
      </Signed>
    );
  // A student's work is the whole page too, once they are signed in and past the notice.
  if (route.name === "student-work") return <Student key="student" workId={route.workId} />;
  if (route.name === "join") return <Student key="student" />;
  return <Pages />;
}

/**
 * A student's pages, and their class's live room for as long as they are signed in: the class of the work that is
 * open, or each of their classes on their home. What the teacher shows takes the page's place.
 */
function Student({ workId }: { workId?: string }) {
  const { state, card } = useStudent();
  const me = state.status === "in" && !card && !state.me.notice.needed ? state.me : null;
  const [work, setWork] = useState<{ workId: string; classIds: string } | null>(null);
  const all = me ? me.classes.map((c) => c.id).join(" ") : "";
  const viewing = viewingShown(useRooms());
  const onClass = useCallback(
    (classId: string | undefined) => setWork({ workId: workId!, classIds: classId ?? all }),
    [workId, all],
  );
  // A work's class is known once it is open; until then the rooms stay as they were.
  const classIds = workId ? (work?.workId === workId ? work.classIds : null) : all;
  // One shape whether or not they are signed in, so the pages aren't made afresh when that is known.
  return (
    <>
      {me ? <InRooms studentId={me.student.id} classIds={classIds} /> : null}
      {!me ? (
        <Pages />
      ) : workId ? (
        <WorkBoard key={workId} studentId={me.student.id} workId={workId} onClass={onClass} />
      ) : viewing ? (
        <ShownBoard studentId={me.student.id} />
      ) : (
        <Pages />
      )}
    </>
  );
}

function InRooms({ studentId, classIds }: { studentId: string; classIds: string | null }) {
  useInRooms(studentId, classIds);
  return null;
}

/** Who opens it is settled once: the board isn't taken away if the sign-in ends while it is open. */
function Signed({ children }: { children(userId: string): ReactNode }) {
  const session = useSession((s) => s.session);
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => void loadSession(), []);
  if (!userId && session.status === "signed-in") setUserId(session.me.user.id);
  if (userId) return children(userId);
  return session.status === "loading" || session.status === "signed-in" ? null : <Pages />;
}

function Pages() {
  const session = useSession((s) => s.session);
  const testSite = useSession((s) => s.testSite);
  const path = useSyncExternalStore(subscribe, currentPath);
  const route = parsePath(path);
  useApplySettings(useResolvedSettings());
  useAccess();
  const [refusal] = useState(() => refusalFrom(window.location.search));
  // The joining page is a student's: who the teacher is there is its own question.
  const joining = route.name === "join" || route.name === "student-work";
  // The page without a license and the one for schools ask the server nothing, and the demo has its session already
  // (logic/demo).
  const open = route.name === "license" || route.name === "about-for-schools";
  const demo = inDemo();
  useEffect(() => {
    if (joining || open || demo) return;
    clearSearch();
    void loadSession();
  }, [joining, open, demo]);
  useSendWaiting(session.status === "signed-in" && !joining && !open && !demo ? session.me.user.id : null);
  return (
    <div
      data-class-area
      className="flex min-h-dvh flex-col bg-bg font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg"
    >
      <Header session={joining || open ? null : session} route={route} />
      {testSite ? (
        <p data-print="hide" className="m-0 px-2 pt-2 text-(length:--mc-text-sm) text-muted">
          Test site: made-up students only
        </p>
      ) : null}
      {demo ? (
        <DemoBanner
          hint={route.name !== "live" && route.name !== "goals" && route.name !== "goal" && route.name !== "report"}
        />
      ) : null}
      <main className={`mx-auto w-full max-w-3xl p-4 ${WRAP}`} key={path} data-scan-region="page" aria-label="Page">
        {joining ? (
          <StudentPages workId={route.name === "student-work" ? route.workId : undefined} />
        ) : route.name === "license" ? (
          <License />
        ) : route.name === "about-for-schools" ? (
          <AboutForSchools />
        ) : (
          <Content session={session} route={route} refusal={refusal} />
        )}
      </main>
      <LeaveGuard />
      <ScanPanel />
      <DwellKeyboardPanel />
      <BigKeyboard />
      <LiveRegions />
    </div>
  );
}

/** Changes waiting on any of this teacher's boards are sent from whichever screen of the class area they're on. */
function useSendWaiting(userId: string | null) {
  useEffect(() => {
    if (!userId) return;
    const send = () => void sendAll(userId).catch(console.warn);
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [userId]);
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
  if (session.status === "signed-out")
    return (
      <SignIn session={session} refusal={refusal} returnTo={route.name === "shared-copy" ? "/class/copy" : "/class"} />
    );
  const { me } = session;
  switch (route.name) {
    case "not-in-demo":
      return <NotInDemo />;
    case "classes":
      return <Classes me={me} />;
    case "boards":
      return <MyBoards me={me} />;
    case "assignments":
      return <AssignmentList me={me} />;
    case "shared-copy":
      return <SharedCopy me={me} />;
    case "assignment-form":
    case "assignment-settings":
    case "assignment-give":
      return (
        <AssignmentScreen
          key={`${route.name}:${route.assignmentId}`}
          userId={me.user.id}
          assignmentId={route.assignmentId}
          heading={
            route.name === "assignment-form"
              ? "The form"
              : route.name === "assignment-settings"
                ? "Assignment settings"
                : "Give the assignment"
          }
        >
          {(open) =>
            route.name === "assignment-form" ? (
              <Form open={open} />
            ) : route.name === "assignment-settings" ? (
              <SettingsForm userId={me.user.id} assignmentId={route.assignmentId} open={open} />
            ) : (
              <Give me={me} open={open} />
            )
          }
        </AssignmentScreen>
      );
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
    case "work":
    case "live":
    case "goals":
    case "access-log":
      return <ClassPage me={me} page={route.name} classId={route.classId} />;
    case "goal":
    case "report":
      return (
        <GoalScreen
          key={`${route.name}:${route.goalId}`}
          me={me}
          classId={route.classId}
          studentId={route.studentId}
          goalId={route.goalId}
        >
          {(open) => (route.name === "goal" ? <GoalPage open={open} /> : <ReportBuilder open={open} />)}
        </GoalScreen>
      );
    case "marking":
      return <MarkingPage me={me} classId={route.classId} workId={route.workId} />;
    case "school":
      return <School me={me} organizationId={route.organizationId} />;
    case "invitations":
      return <Invitations me={me} />;
    case "licenses":
      return <Licenses me={me} />;
    case "delete-account":
      return <DeleteAccount me={me} />;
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
  // In the demo, what belongs to a signed-in teacher isn't there.
  const own = me && !inDemo();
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
        {own ? (
          <Go to={{ name: "assignments" }} current={route.name === "assignments"}>
            Assignments
          </Go>
        ) : null}
        {own ? (
          <Go to={{ name: "boards" }} current={route.name === "boards"}>
            My boards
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
        {me?.user.owner ? (
          <Go to={{ name: "licenses" }} current={route.name === "licenses"}>
            Licenses
          </Go>
        ) : null}
      </nav>
      <div className="flex flex-wrap items-center gap-(--mc-size-gap)">
        <Display />
        {own ? <Account me={me} /> : null}
      </div>
    </header>
  );
}

function Account({ me }: { me: MeBody }) {
  const [open, setOpen] = useState(false);
  const path = useSyncExternalStore(subscribe, currentPath);
  const [seen, setSeen] = useState(path);
  if (path !== seen) {
    setSeen(path);
    setOpen(false);
  }
  const [unsent, setUnsent] = useState(0);
  const { busy, failure, run } = useAction();
  useEffect(() => {
    if (!open) return;
    void waitingBoards(namesFor(me.user.id)).then((boards) => {
      setUnsent([...boards.values()].reduce((sum, n) => sum + n, 0));
    }, console.warn);
  }, [open, me.user.id]);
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
        <p className="m-0">
          <Go to={{ name: "delete-account" }}>Delete my account…</Go>
        </p>
        {unsent ? (
          <p role="alert" className="rounded-(--mc-radius) bg-warn-bg p-3">
            {unsent === 1 ? "1 change to your boards hasn't" : `${unsent} changes to your boards haven't`} been sent
            yet. If you sign out now, {unsent === 1 ? "it stays" : "they stay"} on this device and{" "}
            {unsent === 1 ? "is" : "are"} sent when you sign in here again.
          </p>
        ) : null}
        <Problem failure={failure} />
      </Dialog>
    </>
  );
}
