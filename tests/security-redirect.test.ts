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
