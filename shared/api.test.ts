import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { API_ERROR_CODES, ApiFormatError, errorBody, parseErrorBody, parseHealthBody } from "./api";

describe("what crosses the network", () => {
  it("reads back its own error bodies and nothing more from them", () => {
    for (const code of API_ERROR_CODES) {
      expect(parseErrorBody({ error: { code, message: "extra" }, more: 1 })).toEqual(errorBody(code));
    }
  });

  it("refuses anything else with its own error, whatever arrives", () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        for (const parse of [parseErrorBody, parseHealthBody]) {
          try {
            parse(value);
          } catch (error) {
            expect(error).toBeInstanceOf(ApiFormatError);
          }
        }
      }),
    );
    expect(() => parseErrorBody({ error: { code: "teapot" } })).toThrow(ApiFormatError);
    expect(() => parseHealthBody({ status: "down" })).toThrow(ApiFormatError);
    expect(() => parseHealthBody(null)).toThrow(ApiFormatError);
  });
});
