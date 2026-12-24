/** Everything at /join: the ways in, waiting, the notice of what teachers can see, and a student's own page. */
import { useEffect, useState } from "react";
import { Button, SegmentedControl } from "../../../ui/base";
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
import { LINK, Problem, Screen, STACK, WRAP } from "../ui";
import { ClassCodeForm, PersonalCodeForm } from "./forms";
import { Scanner } from "./Scanner";
import { joinWords } from "./words";

const SAID: Record<NonNullable<Joining["said"]>, string> = {
  refused: "Your teacher didn't let you in this time. Check with them, then try again.",
  expired: "Your request ran out. Ask to join again.",
  "signed-out": "You're signed out.",
  "unreadable-card": "That card link isn't right. Scan your card again, or type a code.",
};

export function StudentPages() {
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
      return state.me.notice.needed ? <Notice key="notice" /> : <Home key="home" me={state.me} words={words} />;
  }
}

const Board = () => (
  <p className="m-0">
    <a href="/" className={LINK}>
      Open my own board
    </a>
  </p>
);

/** A card opened with the device's camera app: one tap to use it. */
function CardButton({ card, onNo }: { card: string; onNo(): void }) {
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  return (
    <section aria-label="Your card" className={STACK}>
      <p className="m-0">You opened your card.</p>
      {problem ? (
        <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
          {joinWords(problem)}
        </p>
      ) : null}
      <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
        <Button variant="primary" onClick={() => void joinWithCard(card).then(setProblem)}>
          Sign in with this card
        </Button>
        <Button onClick={onNo}>Not now</Button>
      </p>
    </section>
  );
}

const forgetCard = () => useStudent.setState({ card: null });

function UseCard({ card, signedInAs }: { card: string; signedInAs: string }) {
  return (
    <Screen heading="Use this card?">
      <p className={`m-0 rounded-(--mc-radius) bg-warn-bg p-3 ${WRAP}`}>
        {signedInAs} is signed in here. Using the card signs them out.
      </p>
      <CardButton card={card} onNo={forgetCard} />
    </Screen>
  );
}

function Ways({ teacher, card, words }: { teacher: string | null; card: string | null; words: string }) {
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
      {card ? <CardButton card={card} onNo={forgetCard} /> : null}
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
            onFound={(secret) => {
              setScanning(false);
              void joinWithCard(secret).then(setProblem);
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
        <p>You don't have any work yet. When your teacher gives you some, it will be here.</p>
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
      <Board />
    </Screen>
  );
}
