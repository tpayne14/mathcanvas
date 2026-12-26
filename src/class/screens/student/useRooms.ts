/** The class rooms this student is in (logic/live/rooms), for the screens. */
import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { announce } from "../../../a11y/announcer";
import { pausedIn, studentRooms, viewingShown } from "../../logic/live/rooms";
import { PAUSE_OVER, PAUSED, QUESTION_CLOSED, SHOW_STOPPED, STUCK_SAID, UNSTUCK_SAID } from "./words";
import { CLOCK_GOES_ON, CLOCK_PAUSED } from "./workWords";

/** Tells the teacher, or takes it back; returns what to say of it. */
export function sayStuck(classId: string, stuck: boolean): string {
  studentRooms.setStuck(classId, stuck);
  return stuck ? STUCK_SAID : UNSTUCK_SAID;
}

export function useRooms() {
  return useStore(studentRooms.store);
}

/** The page is in these classes' rooms for as long as the caller is there (their ids, joined by a space). */
export function useInRooms(studentId: string, classIds: string | null) {
  useEffect(() => {
    if (classIds !== null) studentRooms.join(studentId, classIds ? classIds.split(" ") : []);
  }, [studentId, classIds]);
  useEffect(() => () => studentRooms.leave(), []);
}

/**
 * Says what changes in a lesson, politely: a pause and its lifting, a show or a question that went. `timed`: a test's
 * clock is running here, and the pause's words say that it stops and goes on.
 */
export function useSaidOfLesson(timed = false) {
  const rooms = useRooms();
  const paused = pausedIn(rooms);
  const words = paused ? paused.words || PAUSED : null;
  const ended = rooms.ended;
  const showing = Boolean(viewingShown(rooms));
  // Read when a pause starts or lifts, not itself a reason to speak.
  const clock = useRef(timed);
  useEffect(() => {
    clock.current = timed;
  }, [timed]);
  useEffect(() => {
    if (words === null) return;
    announce(clock.current ? `${words} ${CLOCK_PAUSED}` : words);
    return () => announce(clock.current ? `${PAUSE_OVER} ${CLOCK_GOES_ON}` : PAUSE_OVER);
  }, [words]);
  useEffect(() => {
    if (ended) announce(ended.what === "show" ? SHOW_STOPPED : QUESTION_CLOSED);
    // Each ending is told once, by its number.
  }, [ended]);
  return { paused, words, ended, showing };
}

/** How long a note of something that went stays on screen (it is also said when it happens). */
const NOTE_FOR = 10_000;

/** The words for the last thing that went, for a short while. */
export function useEndedNote(): string | null {
  const ended = useRooms().ended;
  const [over, setOver] = useState(0);
  useEffect(() => {
    if (!ended) return;
    const timer = setTimeout(() => setOver(ended.n), NOTE_FOR);
    return () => clearTimeout(timer);
  }, [ended]);
  if (!ended || ended.n <= over) return null;
  return ended.what === "show" ? SHOW_STOPPED : QUESTION_CLOSED;
}
