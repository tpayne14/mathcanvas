/** What just happened, shown once on the screen it leads to ("Class deleted."). */
import { create } from "zustand";

export const useNotice = create<{ text: string }>(() => ({ text: "" }));
export const setNotice = (text: string) => useNotice.setState({ text });
