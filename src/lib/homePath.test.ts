import { expect, test } from "bun:test";

import { homePath } from "./homePath";

test("a folder under the home folder starts with ~", () => {
  expect(homePath("/Users/example/Notes")).toBe("~/Notes");
  expect(homePath("/Users/example/Documents/My vault")).toBe("~/Documents/My vault");
  expect(homePath("/home/example/notes")).toBe("~/notes");
});

test("the home folder itself is ~", () => {
  expect(homePath("/Users/example")).toBe("~");
});

test("a path outside a home folder is shown as given", () => {
  expect(homePath("/Volumes/Drive/Notes")).toBe("/Volumes/Drive/Notes");
  expect(homePath("/Users")).toBe("/Users");
  expect(homePath("/opt/Users/example/x")).toBe("/opt/Users/example/x");
});
