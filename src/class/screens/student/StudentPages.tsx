/** Everything at /join: the ways in, waiting, the notice of what teachers can see, and a student's own page. */
import { useEffect, useRef, useState } from "react";
import { Button, SegmentedControl } from "../../../ui/base";
import { FOCUS_RING } from "../../../ui/base/styles";
import type { Card } from "../../logic/cardLink";
import type { StudentMe } from "../../../../shared/replies";
import { onWiped } from "../../../persistence/studentDevice";
import {
  confirmNotice,
  joinWithCard,
  loadStudent,
  refresh,
  signOutStudent,
  staleHere,
  stopWaiting,
  takeCard,
  useStudent,
  watchSignedIn,
  watchWaiting,
  type JoinProblem,
  type Joining,
} from "../../logic/student";
import type { Failure } from "../../logic/api";
import { useAction } from "../hooks";
import { Go, LINK, Problem, Screen, STACK, WRAP } from "../ui";
import { ClassCodeForm, PersonalCodeForm } from "./forms";
import { Scanner } from "./Scanner";
import { WorkList } from "./WorkList";
import { MonitorPlay } from "lucide-react";
import { showingIn, studentRooms } from "../../logic/live/rooms";
import { QuestionSections } from "./QuickQuestion";
import { StuckButtons } from "./StuckButton";
import { useEndedNote, useRooms, useSaidOfLesson } from "./useRooms";
import { joinWords, PAUSED, SEE_SHOWN, SHOWN_WORDS } from "./words";

const SAID: Record<NonNullable<Joining["said"]>, string> = {
  refused: "Your teacher didn't let you in this time. Check with them, then try again.",
  expired: "Your request ran out. Ask to join again.",
  "signed-out": "You're signed out.",
  "unreadable-card": "That card link isn't right. Scan your card again, or type a code.",
};

/** `workId`: the address names a piece of work (/join/work/:id). */
export function StudentPages({ workId }: { workId?: string }) {
  const { state, card, said } = useStudent();
  useEffect(() => {
    void loadStudent();
    // A card's link opened in this same tab.
    window.addEventListener("hashchange", takeCard);
    // Signed out in another tab, or a page brought back from the browser's memory: start again.
    const again = (event: PageTransitionEvent) => event.persisted && window.location.reload();
    window.addEventListener("pageshow", again);
    const stop = onWiped(() => staleHere() && window.location.reload());
    return () => {
      window.removeEventListener("hashchange", takeCard);
      window.removeEventListener("pageshow", again);
      stop();
    };
  }, []);

  const words = said ? SAID[said] : "";
  switch (state.status) {
    case "loading":
      return <Screen heading={null} />;
    case "unavailable":
      return (
        <Screen key="unavailable" heading="Classes aren't available here yet">
          <p>You can still use the board.</p>
          <Board />
        </Screen>
      );
    case "failed":
      return (
        <Screen key="failed" heading="This page couldn't open">
          <Problem failure={state.failure} />
          <Button onClick={() => void refresh()}>Try again</Button>
        </Screen>
      );
    case "out":
      return (
        <Ways
          key="out"
          teacher={state.teacher}
          card={card}
          words={state.ended && !words ? "You've been signed out." : words}
        />
      );
    case "waiting":
      return <Waiting key="waiting" me={state.me} />;
    case "in":
      if (card) return <UseCard key="card" card={card} signedInAs={state.me.student.name} />;
      if (state.me.notice.needed) return <Notice key="notice" />;
      return workId ? <OpeningWork key="work" /> : <Home key="home" me={state.me} words={words} />;
  }
}

const Board = () => (
  <p className="m-0">
    <a href="/" className={LINK}>
      Open my own board
    </a>
  </p>
);

/**
 * A card to sign in with, opened with the device's camera app or just scanned. One for the student's own device asks
 * first whether this is it, with both answers given alike: it works once, and on a shared computer it must not stay.
 */
function CardButton({ card, onNo }: { card: Card; onNo(): void }) {
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  const words = useRef<HTMLParagraphElement>(null);
  // A card just scanned takes the place of the camera: the question is read out.
  useEffect(() => words.current?.focus(), []);
  const use = (shared: boolean) => void joinWithCard(card, shared).then(setProblem);
  return (
    <section aria-label="Your card" className={STACK}>
      <p ref={words} tabIndex={-1} className={`m-0 font-bold ${FOCUS_RING}`}>
        {card.own ? "Is this your own device?" : "You opened your card."}
      </p>
      {card.own ? (
        <p className="m-0">Your card works once. On a shared computer you are signed out after 8 hours.</p>
      ) : null}
      {problem ? (
        <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
          {joinWords(problem)}
        </p>
      ) : null}
      <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
        {card.own ? (
          <>
            <Button onClick={() => use(false)}>Yes, it's my own</Button>
            <Button onClick={() => use(true)}>No, it's shared</Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => use(true)}>
            Sign in with this card
          </Button>
        )}
        <Button variant="quiet" onClick={onNo}>
          Not now
        </Button>
      </p>
    </section>
  );
}

const forgetCard = () => useStudent.setState({ card: null });

function UseCard({ card, signedInAs }: { card: Card; signedInAs: string }) {
  return (
    <Screen heading="Use this card?">
      <p className={`m-0 rounded-(--mc-radius) bg-warn-bg p-3 ${WRAP}`}>
        {signedInAs} is signed in here. Using the card signs them out.
      </p>
      <CardButton card={card} onNo={forgetCard} />
    </Screen>
  );
}

function Ways({ teacher, card, words }: { teacher: string | null; card: Card | null; words: string }) {
  const [shared, setShared] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [goOn, setGoOn] = useState(false);
  const [problem, setProblem] = useState<JoinProblem | null>(null);

  // Before anything can replace a teacher's sign-in, say so.
  if (teacher && !goOn) {
    return (
      <Screen heading="Join your class" notice={words}>
        <p className={`m-0 rounded-(--mc-radius) bg-warn-bg p-3 ${WRAP}`}>
          {teacher} (a teacher) is signed in on this computer. If you join here, the teacher is signed out.
        </p>
        <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
          <Button onClick={() => setGoOn(true)}>Go on and join</Button>
          <a href="/class" className={LINK}>
            Go back to the teacher's classes
          </a>
        </p>
      </Screen>
    );
  }
  return (
    <Screen heading="Join your class" notice={words}>
      {card ? <CardButton key={card.secret} card={card} onNo={forgetCard} /> : null}
      <p className="m-0">Pick any one of these. Your teacher gave you a card or a code.</p>
      <SegmentedControl<"shared" | "own">
        label="Whose device is this?"
        className="seg w-full grid-flow-row! grid-cols-[repeat(auto-fit,minmax(min-content,1fr))]!"
        options={[
          { value: "shared", label: "Shared device" },
          { value: "own", label: "My own device" },
        ]}
        value={shared ? "shared" : "own"}
        onValueChange={(value) => setShared(value === "shared")}
      />
      <section aria-labelledby="scan-heading" className={STACK}>
        <h2 id="scan-heading" className="m-0 text-(length:--mc-text-lg)">
          Scan your card
        </h2>
        {problem ? (
          <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
            {joinWords(problem)}
          </p>
        ) : null}
        {scanning ? (
          <Scanner
            onClose={() => setScanning(false)}
            onFound={(found) => {
              setScanning(false);
              // An own-device card asks its question first; a shared one signs in.
              if (found.own) useStudent.setState({ card: found });
              else void joinWithCard(found, true).then(setProblem);
            }}
          />
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              setProblem(null);
              setScanning(true);
            }}
          >
            Scan my card
          </Button>
        )}
      </section>
      <section aria-labelledby="personal-heading" className={STACK}>
        <h2 id="personal-heading" className="m-0 text-(length:--mc-text-lg)">
          Type your own code
        </h2>
        <PersonalCodeForm shared={shared} />
      </section>
      <section aria-labelledby="class-heading" className={STACK}>
        <h2 id="class-heading" className="m-0 text-(length:--mc-text-lg)">
          Type your class code
        </h2>
        <ClassCodeForm shared={shared} asName />
      </section>
      <Board />
    </Screen>
  );
}

function Waiting({ me }: { me: StudentMe | null }) {
  const action = useAction();
  useEffect(() => watchWaiting(), []);
  return (
    <Screen heading="Waiting for your teacher">
      <p className="m-0">Your teacher needs to let you in. Stay on this page.</p>
      {me ? <p className={`m-0 ${WRAP}`}>You're still signed in as {me.student.name}.</p> : null}
      <Problem failure={action.failure} />
      <p className="m-0">
        <Button onClick={() => void action.run(stopWaiting)}>Stop waiting</Button>
      </p>
    </Screen>
  );
}

function useSignOut() {
  const [failure, setFailure] = useState<Failure | null>(null);
  return { failure, signOut: () => void signOutStudent().then(setFailure) };
}

function Notice() {
  const [failure, setFailure] = useState<Failure | null>(null);
  const { failure: outFailure, signOut } = useSignOut();
  useEffect(() => watchSignedIn(), []);
  return (
    <Screen heading="Before you start">
      <p className="m-0">Your teachers can see your class work at any time, even while you're working on it.</p>
      <p className="m-0">Your own boards stay on your device. Your teachers can't see them.</p>
      <Problem failure={failure ?? outFailure} />
      <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
        <Button variant="primary" onClick={() => void confirmNotice().then(setFailure)}>
          I understand
        </Button>
        <Button onClick={signOut}>Sign out</Button>
      </p>
    </Screen>
  );
}

function Home({ me, words }: { me: StudentMe; words: string }) {
  const [joining, setJoining] = useState(false);
  const { failure, signOut } = useSignOut();
  useEffect(() => watchSignedIn(), []);
  return (
    <Screen heading={`Hello, ${me.student.name}`} notice={words}>
      <Problem failure={failure} />
      <Lesson me={me} />
      <p className="m-0">
        <Button onClick={signOut}>Sign out</Button>
      </p>
      <section aria-labelledby="classes-heading">
        <h2 id="classes-heading" className="text-(length:--mc-text-lg)">
          {me.classes.length === 1 ? "Your class" : "Your classes"}
        </h2>
        <ul aria-labelledby="classes-heading" className={WRAP}>
          {me.classes.map((c) => (
            <li key={c.id}>{c.name}</li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="work-heading">
        <h2 id="work-heading" className="text-(length:--mc-text-lg)">
          Your work
        </h2>
        <WorkList studentId={me.student.id} />
      </section>
      {joining ? (
        <section aria-labelledby="another-heading" className={STACK}>
          <h2 id="another-heading" className="m-0 text-(length:--mc-text-lg)">
            Join another class
          </h2>
          <ClassCodeForm shared={me.sharedDevice} asName={false} />
          <Button onClick={() => setJoining(false)}>Cancel</Button>
        </section>
      ) : (
        <p className="m-0">
          <Button onClick={() => setJoining(true)}>Join another class</Button>
        </p>
      )}
      <p className="m-0">
        <a href="/" className={LINK}>
          My own boards
        </a>
      </p>
    </Screen>
  );
}

/** What the class is doing now, on a student's home. */
function Lesson({ me }: { me: StudentMe }) {
  const rooms = useRooms();
  const { paused, words } = useSaidOfLesson();
  const ended = useEndedNote();
  const showing = showingIn(rooms);
  const names = Object.fromEntries(me.classes.map((c) => [c.id, c.name]));
  return (
    <section aria-label="Your lesson" className={STACK}>
      {paused ? (
        <div className={`flex flex-col gap-1 rounded-(--mc-radius) bg-warn-bg p-3 ${WRAP}`}>
          <p className="m-0 font-bold">{words}</p>
          {words === PAUSED ? null : <p className="m-0">{PAUSED}</p>}
        </div>
      ) : null}
      {showing?.kind ? (
        <div className={`flex flex-col items-start gap-(--mc-size-gap) ${WRAP}`}>
          <p className="m-0">{SHOWN_WORDS[showing.kind]}</p>
          <Button icon={<MonitorPlay size={20} />} onClick={() => studentRooms.lookAgain()}>
            {SEE_SHOWN}
          </Button>
        </div>
      ) : null}
      {ended ? <p className="m-0">{ended}</p> : null}
      {paused ? null : <QuestionSections />}
      <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
        <StuckButtons names={names} />
      </p>
    </section>
  );
}

/** Where a piece of work opens, for the moment before its board takes the whole page (`StudentWork`). */
function OpeningWork() {
  useEffect(() => watchSignedIn(), []);
  return (
    <Screen heading="Opening your work…">
      <Go to={{ name: "join" }}>My work</Go>
    </Screen>
  );
}
