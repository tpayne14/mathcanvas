import { likeTermGroups } from "./colorTerms";
import { speakLatex } from "./speech";

/**
 * The like terms of a formula said in words (roadmap 2.19, Track J step J2), so color-coded terms are not only a
 * look: "Like terms: 3 x and minus x; 5 and 2." Empty when no two terms are alike.
 */
export function describeLikeTerms(latex: string): string {
  const groups = likeTermGroups(latex);
  if (!groups.length) return "";
  const said = groups.map((g) => g.map((term) => speakLatex(term) || term).join(" and "));
  return `Like terms: ${said.join("; ")}.`;
}
