import { expect, test } from "bun:test";

import { feedbackShown, feedbackTarget, feedbackUrl, hostFeedbackLabel, ROTLI_REPO_URL } from "./feedback";

const bodyOf = (url: string) => new URL(url).searchParams.get("body") ?? "";

test("feedback opens a new issue on the public repository", () => {
  const url = feedbackUrl("1.3.0", "mac");
  expect(url.startsWith(`${ROTLI_REPO_URL}/issues/new?`)).toBe(true);
  expect(new URL(url).searchParams.get("labels")).toBe("feedback");
});

test("the prefilled body carries the version and the OS family, and nothing else", () => {
  const body = bodyOf(feedbackUrl("1.3.0", "mac"));
  const visible = body.replace(/<!--[\s\S]*?-->/g, "").trim();
  expect(visible).toBe("---\nRotli 1.3.0 · macOS");
  // a public issue: no path, no home folder, no file, no address
  expect(/[/\\~@]|\.md\b/.test(visible)).toBe(false);
});

test("Rotli Web has no bundle version and says so", () => {
  expect(bodyOf(feedbackUrl(null, "linux"))).toContain("Rotli Web · Linux");
});

test("standalone Rotli's feedback is its prefilled issue; a host's is its own target, verbatim, or none", () => {
  expect(feedbackTarget("1.3.0", "mac", null)).toBe(feedbackUrl("1.3.0", "mac"));
  expect(feedbackTarget("1.3.0", "mac", {})).toBeNull();
  expect(feedbackTarget("1.3.0", "mac", { words: { productName: "Sample App" } })).toBeNull();
  // nothing of Rotli's is added to a host's target: no version, no OS
  for (const feedback of ["https://example.com/feedback", "mailto:feedback@example.com?subject=Hi"])
    expect(feedbackTarget("1.3.0", "mac", { feedback })).toBe(feedback);
});

test("a feedback lane shows where there is somewhere to send it", () => {
  expect(feedbackShown(null)).toBe(true);
  expect(feedbackShown({})).toBe(false);
  expect(feedbackShown({ feedback: "mailto:feedback@example.com" })).toBe(true);
});

test("a host's feedback button says where its target opens", () => {
  expect(hostFeedbackLabel("mailto:feedback@example.com")).toBe("Send feedback — opens your mail app");
  expect(hostFeedbackLabel("https://example.com/feedback")).toBe("Send feedback — opens in your browser");
});
