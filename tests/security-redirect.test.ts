import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/site-url";

describe("safeNext (open redirect, audit #2)", () => {
  it.each([
    ["/", "/"],
    ["/pricing", "/pricing"],
    ["/pricing?checkout=success#top", "/pricing?checkout=success#top"],
    ["/a/b?next=%2Fc", "/a/b?next=%2Fc"],
  ])("keeps same-origin path %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    ["protocol-relative", "//evil.com"],
    ["protocol-relative with path", "//evil.com/pricing"],
    ["backslash after slash", "/\\evil.com"],
    ["double backslash", "\\\\evil.com"],
    ["backslash later in path", "/foo\\bar"],
    ["encoded backslash", "/%5Cevil.com"],
    ["encoded backslash lowercase", "/%5cevil.com"],
    ["encoded double slash", "/%2F%2Fevil.com"],
    ["encoded slash after slash", "/%2Fevil.com"],
    ["double-encoded slash", "/%252F%252Fevil.com"],
    ["https scheme", "https://evil.com"],
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,hi"],
    ["tab inside", "/\t/evil.com"],
    ["newline inside", "/\n/evil.com"],
    ["encoded tab", "/%09/evil.com"],
    ["null byte", "/\x00evil"],
    ["DEL char", "/\x7fevil"],
    ["leading space", " /pricing"],
    ["no leading slash", "pricing"],
    ["empty", ""],
    ["bad percent encoding", "/%E0%A4%A"],
    ["too long", "/" + "a".repeat(3000)],
  ])("rejects %s", (_label, input) => {
    expect(safeNext(input)).toBe("/");
  });

  it("rejects null/undefined and uses the given fallback", () => {
    expect(safeNext(null)).toBe("/");
    expect(safeNext(undefined, "/app")).toBe("/app");
    expect(safeNext("//evil.com", "/app")).toBe("/app");
  });
});

describe("safeNext dot-segment bypasses (audit v2 B1)", () => {
  it.each([
    ["dot-dot then double slash", "/..//evil.example/phish"],
    ["encoded dot-dot", "/%2e%2e//evil.example"],
    ["encoded dot-dot uppercase", "/%2E%2E//evil.example"],
    ["mixed dot and encoded dot", "/.%2e//evil.example"],
    ["dot-dot after a segment", "/foo/..//evil.example"],
    ["single dot then double slash", "/.//evil.example"],
    ["encoded single dot", "/%2e//evil.example"],
    ["dot-dot then encoded slash", "/..%2F/evil.example"],
    ["dot-dot then encoded double slash", "/..%2F%2Fevil.example"],
    ["double-encoded dot-dot", "/%252e%252e//evil.example"],
    ["double-encoded dot-dot and slashes", "/%252e%252e%252F%252Fevil.example"],
    ["triple-encoded dot-dot", "/%25252e%25252e//evil.example"],
    ["double-encoded backslash", "/%255Cevil.example"],
    ["double-encoded tab", "/%2509/evil.example"],
    ["encoded null", "/%00evil"],
    ["dot-dot then backslash", "/..\\evil.example"],
    ["deep dot-dot climb", "/a/b/../../..//evil.example"],
  ])("rejects %s", (_label, input) => {
    expect(safeNext(input)).toBe("/");
  });

  it.each([
    ["/a/../pricing", "/pricing"],
    ["/./pricing", "/pricing"],
    ["/pricing/?x=1#h", "/pricing/?x=1#h"],
  ])("normalises harmless dot segments in %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it("returns the parsed URL, which parses back to the same path", () => {
    const out = safeNext("/a/./b/../c?q=1");
    expect(out).toBe("/a/c?q=1");
    expect(new URL(out, "https://listingspark.test").origin).toBe("https://listingspark.test");
  });
});
