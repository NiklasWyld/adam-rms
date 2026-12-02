import { execFileSync } from "child_process";
import path from "path";
import { test, expect } from "@playwright/test";
import { PHP_BINARY } from "../env";

test("TLS cookies and IPv4/IPv6 proxy trust reject spoofed headers and foreign origins", () => {
  expect(execFileSync(PHP_BINARY, [path.join(__dirname, '../setup/session-policy.php')], {encoding: 'utf8'}))
    .toContain('Session cookie and proxy policy passed');
});
